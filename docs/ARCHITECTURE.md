# ViralDocs System Architecture

## Monorepo Layout

```text
ViralDocs/
├── apps/
│   ├── api/                 # Express REST API, ingestion worker, RAG engine
│   └── web/                 # Next.js 15 App Router frontend & PDF.js viewer
├── packages/
│   └── shared/              # Shared TypeScript DTOs & Zod validation schemas
├── prisma/
│   ├── schema.prisma        # Relational + pgvector + tsvector schema
│   └── migrations/          # Explicit SQL migrations (pgvector, triggers, RLS)
├── storage/                 # Private local object storage (development only)
└── docs/                    # Architecture, API, and Security documentation
```

## Request & Data Flows

### 1. Document Upload & Asynchronous Ingestion
```text
Client (Next.js)
  │ POST /api/documents (multipart/form-data + HttpOnly JWT + X-CSRF-Token)
  ▼
Express Router + Multer (25 MB limit)
  │ validateUploadedFile (magic bytes + MIME + size + filename sanitization)
  ▼
StorageProvider.put(key, buffer, mimeType)  ──► Private Local Disk or S3/R2
  │
  ▼
withTenantDb(userId)
  ├─ INSERT documents (current_version_id = NULL)
  ├─ INSERT document_versions (status = 'UPLOADED', is_active = false)
  └─ INSERT ingestion_jobs (status = 'PENDING')
  │
  ▼ (non-blocking trigger)
IngestionWorker (FOR UPDATE SKIP LOCKED)
  ├─ status = 'PROCESSING'
  ├─ extractPdfDocument (pdfjs-dist) OR extractDocxDocument (mammoth)
  ├─ strip repeated headers/footers + detect tables + preserve page boundaries
  ├─ chunkExtractedDocument (~700 tokens, ~100 overlap, dedicated table chunks)
  ├─ embedTextsWithConcurrency (bounded batches + 429/5xx exponential backoff)
  └─ Atomic Transaction:
       ├─ INSERT document_chunks (embedding vector(1536) + search_vector trigger)
       ├─ Deactivate previous document_versions (is_active = false)
       ├─ Activate new version (status = 'READY', is_active = true)
       ├─ Update documents.current_version_id
       └─ Prune expired versions beyond INGESTION_RETENTION_VERSIONS
```

### 2. Grounded RAG & Citation Verification
```text
User Question (POST /api/conversations/:id/messages[/stream])
  │
  ▼
Auth & Ownership Verification (withTenantDb)
  │
  ├──(Pure Greeting / Pleasantry)──► Direct helpful reply (abstained = false, citations = [])
  │
  ▼ (Substantive Query)
EmbeddingProvider.embedQuery(question)
  │  (Startup: IngestionWorker.reconcileStaleEmbeddings() keeps active chunks synced)
  ▼
RetrievalService (Parameterized SQL + RLS)
  ├─ Filter: user_id = $userId AND is_active = true AND status = 'READY'
  ├─ Optional Filter: document_id = ANY($scopedDocIds)
  ├─ Score: lexicalScore > 0 ? max(semanticScore, hybrid) : semanticScore
  ├─ Threshold: drop chunks below RAG_MIN_RELEVANCE_SCORE (0.15 default)
  ├─ Boundary Expansion: attach immediate continuation chunk (chunkIndex + 1) for top hits
  └─ Budget: pack top chunks up to RAG_TOP_K & RAG_MAX_CONTEXT_TOKENS
  │
  ├──(0 chunks)──► Deterministic Abstention (abstained = true, citations = [])
  │
  ▼ (chunks > 0)
LLMProvider.generateGroundedAnswer
  ├─ Strict system prompt (documents treated as untrusted data)
  ├─ XML-escaped <document_evidence> blocks
  └─ Structured JSON output
  │
  ▼
validateCitationsAgainstChunks
  ├─ Drop fabricated/unretrieved chunkIds
  ├─ Re-bind authoritative documentId, versionId, pageNumber from DB chunks
  ├─ Verify excerpt against real chunk content
  ├─ Preserve verified citations on partial-evidence abstentions
  └─ Force abstention if non-abstained response has zero valid citations
  │
  ▼
Persist Assistant Message + Verified Citations -> Stream/Return to Client
```
