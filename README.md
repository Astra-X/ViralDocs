# ViralDocs

**ViralDocs** is a multi-tenant, evidence-grounded document intelligence platform built with TypeScript, Next.js 15, Express, Prisma, and PostgreSQL (`pgvector`). Users upload private PDF and DOCX documents, index them asynchronously into page- and table-aware vector chunks, and query them through a RAG pipeline that validates every citation against database records before returning an answer.

---

## Table of Contents

1. [Project Purpose & Core Features](#1-project-purpose--core-features)
2. [Implementation Status](#2-implementation-status)
3. [Technology Stack](#3-technology-stack)
4. [Architecture Overview](#4-architecture-overview)
5. [Project Folder Structure](#5-project-folder-structure)
6. [Complete Application Workflow](#6-complete-application-workflow)
7. [Authentication & Authorization Flow](#7-authentication--authorization-flow)
8. [Document Upload & Ingestion Pipeline](#8-document-upload--ingestion-pipeline)
9. [PDF & DOCX Text Extraction](#9-pdf--docx-text-extraction)
10. [Chunking & Embedding Generation](#10-chunking--embedding-generation)
11. [PostgreSQL & pgvector Implementation](#11-postgresql--pgvector-implementation)
12. [RAG Retrieval, Answer Generation & Citations](#12-rag-retrieval-answer-generation--citations)
13. [Database Design](#13-database-design)
14. [API Documentation](#14-api-documentation)
15. [Environment Variables](#15-environment-variables)
16. [Installation & Local Development Setup](#16-installation--local-development-setup)
17. [Database Migrations](#17-database-migrations)
18. [Deployment](#18-deployment)
19. [Engineering Decisions & Trade-offs](#19-engineering-decisions--trade-offs)
20. [Features Intentionally Not Built & Why](#20-features-intentionally-not-built--why)
21. [Biggest Technical & Product Risks](#21-biggest-technical--product-risks)
22. [Security Considerations](#22-security-considerations)
23. [Testing Strategy & Gaps](#23-testing-strategy--gaps)
24. [Known Limitations & Future Improvements](#24-known-limitations--future-improvements)

---

## 1. Project Purpose & Core Features

ViralDocs is designed for users who need natural-language Q&A over private documents with source traceability rather than unverified LLM chat:

- **Private multi-tenant vaults**: Accounts are isolated by user ID in application queries, private storage keys, and PostgreSQL Row-Level Security (RLS) policies.
- **Grounded RAG with citation validation**: Every LLM citation (`chunkId`, `documentId`, `pageNumber`, `excerpt`) is verified against the actual retrieved database chunks; ungrounded non-abstained responses are forced into abstention.
- **Atomic version replacement**: Uploading a new version of an existing document processes it in the background while keeping the current active version serving queries until the replacement succeeds.
- **Live Reference Preview & Source Viewer**: The `/chat` workspace shows an inline **Reference Preview** pane (PDF canvas page preview and extracted chunk text) alongside answers, and `/documents/[id]` provides full-page PDF/DOCX inspection with excerpt highlighting.
- **Storage-first permanent deletion**: Deleting a document or user account removes files from object/disk storage before deleting database rows, aborting with HTTP `503` if storage cleanup fails.

---

## 2. Implementation Status

| Capability | Status | Implementation Evidence |
| --- | --- | --- |
| User registration, login, logout, password change, account deletion | **Implemented** | `apps/api/src/modules/auth/*`, `apps/web/src/app/login`, `register`, `settings` |
| HttpOnly JWT auth + double-submit CSRF + Origin check + rate limiting | **Implemented** | `apps/api/src/middleware/auth.ts`, `apps/web/src/lib/api-client.ts` |
| Multi-tenant `withTenantDb` + `FORCE ROW LEVEL SECURITY` SQL | **Implemented** | `apps/api/src/db/prisma.ts`, `prisma/migrations/0001_init/migration.sql` |
| PDF text/table extraction & repeated header/footer stripping | **Implemented** | `apps/api/src/modules/ingestion/pdf-extractor.ts` (`pdfjs-dist`) |
| DOCX extraction with Markdown tables & virtual sections | **Implemented** | `apps/api/src/modules/ingestion/docx-extractor.ts` (`mammoth`) |
| Asynchronous PostgreSQL job queue (`FOR UPDATE SKIP LOCKED`) | **Implemented** | `apps/api/src/modules/ingestion/ingestion.worker.ts` |
| Atomic document versioning & inactive version retention pruning | **Implemented** | `documents.service.ts`, `ingestion.worker.ts` (`INGESTION_RETENTION_VERSIONS`) |
| Pluggable storage (`local` private disk & `s3` S3/R2/MinIO) | **Implemented** | `apps/api/src/modules/storage/*` |
| Hybrid `pgvector` + `tsvector` retrieval & boundary chunk expansion | **Implemented** | `apps/api/src/modules/rag/retrieval.service.ts` |
| Automatic re-embedding when embedding model/provider changes | **Implemented** | `IngestionWorker.reconcileStaleEmbeddings()` |
| OpenAI, Gemini, Anthropic, OpenAI-compatible/OpenRouter & `mock` AI | **Implemented** | `apps/api/src/modules/ai/embedding.service.ts`, `llm.service.ts` |
| Citation validation + partial-evidence citation preservation | **Implemented** | `apps/api/src/modules/rag/citation-validator.ts` |
| Conversational greeting short-circuiting | **Implemented** | `apps/api/src/modules/rag/rag.service.ts` |
| SSE chat streaming (post-validation chunked delivery) | **Implemented** | `apps/api/src/modules/conversations/conversations.routes.ts` |
| Full web UI (`/`, `/login`, `/register`, `/dashboard`, `/documents`, `/documents/[id]`, `/chat`, `/settings`) | **Implemented** | `apps/web/src/app/**`, `apps/web/src/components/*` |
| Embedded PGlite + pgvector local dev/test database + WAL backup recovery | **Implemented** | `apps/api/src/db/embedded-pg.ts` |
| Scanned-image PDF OCR (`OCR_PROVIDER=tesseract`) | **Partially Implemented (Stubbed)** | `env.ts` accepts `'none' \| 'tesseract'`, but `pdf-extractor.ts` only checks `OCR_PROVIDER === 'none'` for its error message; no Tesseract binary/library is wired |
| Frontend / E2E automated test suite (Playwright/RTL) | **Not Built** | `apps/web/package.json` has `typecheck` and `build`, no test runner |
| Multi-user organizations, RBAC, or document sharing | **Not Built** | Schema and RLS are strictly single-user (`user_id`) |

---

## 3. Technology Stack

Verified directly from root, `packages/shared`, `apps/api`, and `apps/web` `package.json` manifests:

| Layer | Technology & Key Packages |
| --- | --- |
| **Monorepo & Tooling** | npm workspaces, TypeScript `^5.7.3`, `concurrently` `^9.1.2`, `tsx` `^4.19.3` |
| **Frontend (`apps/web`)** | Next.js `^15.2.9` (installed `15.5.29`, Turbopack in dev), React `^19.0.0`, Tailwind CSS `^3.4.17`, `lucide-react` `^0.475.0`, `pdfjs-dist` `^4.10.38` |
| **Backend (`apps/api`)** | Node.js (`>=20.0.0`), Express `^4.21.2`, Zod `^3.24.2`, `helmet` `^8.0.0`, `cors` `^2.8.5`, `cookie-parser` `^1.4.7`, `multer` `^2.5.0`, `express-rate-limit` `^7.5.0` |
| **Auth & Security** | `bcryptjs` `^3.0.2` (12 rounds), `jsonwebtoken` `^9.0.2` (HS256), Node `crypto` (`timingSafeEqual`, SHA-256) |
| **Database & Search** | Prisma `6.19.3` (`@prisma/client`), PostgreSQL 16 + `pgvector` (`vector(1536)` + HNSW), `tsvector` + GIN, PGlite (`@electric-sql/pglite` `0.6.3`, `@electric-sql/pglite-pgvector` `^0.1.3`, `@electric-sql/pglite-socket` `0.3.3`) |
| **Document Parsing** | `pdfjs-dist` `^4.10.38`, `mammoth` `^1.9.0` |
| **Storage** | Local filesystem (`fs/promises`), S3-compatible via `@aws-sdk/client-s3` `^3.782.0` |
| **Testing** | Vitest `^3.0.8`, Supertest `^7.0.0`, `pdf-lib` `^1.17.1`, `jszip` `^3.10.1` |

---

## 4. Architecture Overview

```mermaid
flowchart LR
    Browser["Next.js 15 App Router (apps/web)"] -->|"HttpOnly JWT + X-CSRF-Token + JSON/SSE"| API["Express REST API (apps/api)"]
    Shared["Shared Contracts & Zod Schemas (packages/shared)"] -.->|"Typed DTOs & Validation"| Browser
    Shared -.->|"Typed DTOs & Validation"| API

    API -->|"withTenantDb / withSystemDb"| PG["PostgreSQL 16 + pgvector + RLS (Neon or Embedded PGlite)"]
    API -->|"StorageProvider"| Store["Private Storage (Local Disk ./storage or S3/R2)"]
    API -->|"IngestionWorker (in-process polling)"| PG
    API -->|"EmbeddingProvider"| EmbAPI["OpenAI / Gemini / OpenRouter / Mock"]
    API -->|"LLMProvider"| LLMAPI["OpenAI / Gemini / Anthropic / OpenRouter / Mock"]
```

- **Shared contract boundary (`packages/shared`)**: All request validation schemas (`registerSchema`, `sendMessageSchema`, `structuredLLMResponseSchema`, etc.) and DTO interfaces live in one workspace package consumed by both `apps/api` and `apps/web`.
- **Layered backend (`apps/api/src`)**: Route files (`*.routes.ts`) parse inputs with Zod and delegate to service classes (`AuthService`, `DocumentsService`, `ConversationsService`, `RagService`, `RetrievalService`, `IngestionWorker`).

---

## 5. Project Folder Structure

```text
ViralDocs/
├── apps/
│   ├── api/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vitest.config.ts
│   │   └── src/
│   │       ├── app.ts                       # Express app factory, CORS, Helmet, /health, route mounting
│   │       ├── server.ts                    # Bootstrap, embedded PGlite startup, graceful shutdown
│   │       ├── config/env.ts                # Zod-validated environment config
│   │       ├── db/
│   │       │   ├── embedded-pg.ts           # PGlite + pgvector TCP server, migration runner, WAL recovery
│   │       │   └── prisma.ts                # PrismaClient singleton, withTenantDb (RLS), withSystemDb
│   │       ├── lib/
│   │       │   ├── async-handler.ts         # Express async error forwarding
│   │       │   ├── errors.ts                # AppError subclasses & centralized errorHandler
│   │       │   └── logger.ts                # JSON logger with secret & content redaction
│   │       ├── middleware/auth.ts           # JWT cookies, requireAuth, requireCsrf, rate limiters
│   │       ├── modules/
│   │       │   ├── ai/                      # embedding.service.ts, llm.service.ts, types
│   │       │   ├── auth/                    # auth.routes.ts, auth.service.ts
│   │       │   ├── conversations/           # conversations.routes.ts, conversations.service.ts
│   │       │   ├── documents/               # documents.routes.ts, documents.service.ts, file-validator.ts
│   │       │   ├── ingestion/               # pdf-extractor.ts, docx-extractor.ts, chunker.ts, ingestion.worker.ts
│   │       │   ├── rag/                     # rag.service.ts, retrieval.service.ts, citation-validator.ts
│   │       │   └── storage/                 # local-storage.provider.ts, s3-storage.provider.ts, storage.factory.ts
│   │       └── test/                        # unit-edge-cases.test.ts, viraldocs.integration.test.ts, harness
│   └── web/
│       ├── Dockerfile
│       ├── next.config.ts                   # transpilePackages, turbopack/webpack canvas alias
│       ├── package.json
│       ├── tailwind.config.ts
│       ├── public/
│       │   ├── favicon.ico
│       │   └── pdf.worker.min.mjs           # Local PDF.js worker for client canvas rendering
│       └── src/
│           ├── app/                         # /, /login, /register, /dashboard, /documents, /documents/[id], /chat, /settings
│           ├── components/                  # app-shell.tsx, auth-provider.tsx, pdf-canvas-viewer.tsx
│           └── lib/                         # api-client.ts (CSRF + SSE), empty-canvas.ts
├── packages/shared/
│   └── src/
│       ├── schemas/                         # auth.ts, chat.ts, document.ts
│       └── types/domain.ts                  # Shared DTOs
├── prisma/
│   ├── schema.prisma                        # 8 relational/vector models
│   └── migrations/0001_init/migration.sql   # pgvector, HNSW, tsvector trigger, FORCE RLS
├── docs/                                    # API.md, ARCHITECTURE.md, SECURITY.md
├── storage/                                 # Private local file store (git-ignored)
├── .env.example                             # Environment template (no secrets)
├── docker-compose.yml                       # Local pgvector/pgvector:pg16 container
├── package.json                             # Root workspace scripts
├── tsconfig.base.json                       # Strict TS base config
├── CLAUDE.md                                # AI development rules & invariants
└── AI-DEV-NOTES.md                          # AI workflow, rules & verified mistake log
```

---

## 6. Complete Application Workflow

1. **Account Provisioning (`/register` or `/login`)**: User creates an account or logs in; the API sets an `HttpOnly` JWT cookie (`viraldocs_token`) and a readable CSRF cookie (`viraldocs_csrf`).
2. **Document Upload (`/documents` or `/dashboard`)**: User uploads `.pdf` or `.docx` (up to `MAX_UPLOAD_SIZE_MB`, default `25 MB`). The API validates magic bytes/structure, stores raw bytes in private storage under a UUID key, creates `documents` + inactive `document_versions` (`UPLOADED`) + `ingestion_jobs` (`PENDING`), and wakes `IngestionWorker`.
3. **Background Indexing**: `IngestionWorker` claims the job via `FOR UPDATE SKIP LOCKED`, extracts pages/tables, chunks text, generates embeddings, stores vectors in `document_chunks`, and atomically promotes the version to `READY` and `is_active = true`.
4. **Grounded Q&A (`/chat`)**: User scopes to all active documents or selected `documentIds` and submits a question. The frontend calls `POST /api/conversations/:id/messages/stream` (SSE).
5. **Reference Verification (`/chat` & `/documents/[id]`)**: Clicking `[1]`, `[2]` pills in `/chat` loads the right-hand **Reference Preview** pane (`Page Preview` PDF canvas or `Extracted Text`), or opens `/documents/[id]?versionId=...&page=...&excerpt=...` for full-screen inspection.
6. **Version Replacement & Deletion**: Uploading a replacement version keeps the old version active until the new one succeeds; deleting a document erases stored files first and cascades database cleanup.

---

## 7. Authentication & Authorization Flow

- **Password hashing**: `bcryptjs` with `12` salt rounds (`auth.service.ts`).
- **Session token**: HS256 JWT signed with `env.JWT_SECRET` (`expiresIn: env.JWT_EXPIRES_IN`, default `'7d'`), stored in `viraldocs_token` (`HttpOnly`, `secure: env.IS_COOKIE_SECURE`, `sameSite: env.COOKIE_SAME_SITE`, `maxAge` 7 days).
- **CSRF protection (`requireCsrf`)**: For every `POST`, `PUT`, `PATCH`, `DELETE` request on protected routes:
  1. Checks `Origin` header (when present) against comma-separated `env.CORS_ORIGIN`.
  2. Performs constant-time `crypto.timingSafeEqual` comparison between `viraldocs_csrf` cookie and `X-CSRF-Token` request header (requires length `>= 16`).
- **Rate limiting**: `authRateLimiter` (default 30 req / 15 min in `env.ts`; 20 in `.env.example`) and `apiRateLimiter` (default 200 req / 60 s in `env.ts`; 120 in `.env.example`), skipped automatically when `NODE_ENV=test` unless `ENABLE_RATE_LIMIT_IN_TEST=true`.
- **Cross-tenant protection**: `req.user.id` comes strictly from the verified JWT. Ownership checks in `DocumentsService` and `ConversationsService` return HTTP `404` when a resource belongs to another user so resource existence is never leaked.

---

## 8. Document Upload & Ingestion Pipeline

```mermaid
sequenceDiagram
    participant UI as "Web UI (/documents)"
    participant API as "DocumentsService"
    participant Store as "StorageProvider"
    participant DB as "PostgreSQL + RLS"
    participant Worker as "IngestionWorker"

    UI->>API: "POST /api/documents or /:id/replace"
    API->>API: "validateUploadedFile (size, ext, MIME, magic bytes)"
    API->>Store: "put(users/{userId}/docs/{docId}/{verId}-{uuid}.ext)"
    API->>DB: "TX: create Document/DocumentVersion (UPLOADED) + IngestionJob (PENDING)"
    API-->>UI: "201 DocumentDetailDTO"
    API->>Worker: "notifyNewJob()"
    Worker->>DB: "Claim job (FOR UPDATE SKIP LOCKED -> RUNNING)"
    Worker->>Store: "get(storageKey)"
    Worker->>Worker: "Extract PDF/DOCX -> Chunk -> Embed batches"
    alt "Success"
        Worker->>DB: "TX: insert document_chunks, deactivate prior versions, set READY + is_active=true"
        Worker->>Store: "Prune versions older than INGESTION_RETENTION_VERSIONS"
    else "PermanentExtractionError / non-retryable / maxAttempts"
        Worker->>DB: "Mark version FAILED, job FAILED (prior active version untouched)"
    end
```

- **Retry & failure semantics**: Retryable embedding failures (`429`, `408`, `>= 500`, network errors) re-queue the job as `PENDING` with exponential backoff (`min(60000, 3000 * 2^attempts) ms`) up to `INGESTION_MAX_RETRIES`. `PermanentExtractionError` (empty/corrupt file, zero extractable text) immediately marks the version `FAILED`.
- **Stale embedding reconciliation**: On startup (`tick()`), `IngestionWorker.reconcileStaleEmbeddings()` scans active `READY` versions whose `document_chunks.extraction_metadata` (`embeddingProvider`, `embeddingModel`, `embeddingDimensions`) differs from the active provider and re-embeds their chunks in place.

---

## 9. PDF & DOCX Text Extraction

- **PDF Extraction (`pdf-extractor.ts` via `pdfjs-dist/legacy/build/pdf.mjs`)**:
  - Groups PDF text items by Y-coordinate tolerance (`<= 2.8`) into lines, sorts left-to-right by X-coordinate, and merges adjacent cells (`gap < 12`).
  - **Table detection**: Consecutive lines (`>= 3`) with `>= 2` visual cells are clustered into column X-anchors (`> 28` spacing, capped at `12` columns) and formatted as GitHub-flavored Markdown tables (`isTable: true`).
  - **Repeated header/footer stripping**: On PDFs with `>= 3` pages, top and bottom lines appearing (after digit normalization) on `>= 60%` of pages are stripped before chunking.
  - **Scanned/blank page detection**: Pages with `< 15` extracted characters are recorded in `unsupportedPages`. If any page is unsupported, `ocrStatus` is `UNSUPPORTED_SCANNED_PAGES`; if *all* pages have `< 15` characters, `PermanentExtractionError` fails ingestion cleanly.
- **DOCX Extraction (`docx-extractor.ts` via `mammoth`)**:
  - Converts `.docx` to HTML, parses `<table>`, `<h1>`–`<h6>`, `<p>`, and `<li>` blocks into text and Markdown tables (falling back to `mammoth.extractRawText` if structured parsing finds nothing).
  - Partitions blocks into deterministic ~`3,200`-character virtual pages (`VIRTUAL_PAGE_CHAR_BUDGET`) so citations map to stable section numbers.

---

## 10. Chunking & Embedding Generation

- **Page- and Table-Aware Chunker (`chunker.ts`)**:
  - Estimates tokens with `max(1, ceil((words * 1.3 + chars / 4) / 2))`.
  - **Strict page boundary invariant**: Never merges content across different pages.
  - **Prose chunks**: Splits at sentence/paragraph boundaries (falling back to word windows for long runs) targeting `CHUNK_TARGET_TOKENS` (`700`) with `CHUNK_OVERLAP_TOKENS` (`100`) overlap carried from the previous chunk's tail.
  - **Table chunks**: Keeps tables separate from prose; oversized tables split by rows while repeating the 2-line Markdown header prefix on every chunk.
- **Embedding Providers (`embedding.service.ts`)**:
  - `openai` (`OpenAIStyleEmbeddingProvider` against `https://api.openai.com/v1`)
  - `openai-compatible` (custom `EMBEDDING_BASE_URL`; sends `dimensions` automatically when `openrouter.ai` is in `EMBEDDING_BASE_URL` so models like `nvidia/nemotron-3.5-embed-1b:free` output 1536 dims instead of 2048)
  - `gemini` (`GeminiEmbeddingProvider` via `batchEmbedContents` with `outputDimensionality`)
  - `mock` (`DeterministicMockEmbeddingProvider`, FNV-1a hashed unigram/bigram/trigram projection into normalized 1536-dim vectors)
  - `fitDimensions()` normalizes vectors and zero-pads shorter vectors; vectors larger than `EMBEDDING_DIMENSIONS` throw `EmbeddingProviderError`.
  - `embedTextsWithConcurrency()` processes batches of `16` up to `EMBEDDING_CONCURRENCY` workers with `429`/`408`/`5xx` exponential backoff and `Retry-After` support.

---

## 11. PostgreSQL & pgvector Implementation

- **Schema migration (`prisma/migrations/0001_init/migration.sql`)**:
  - `CREATE EXTENSION IF NOT EXISTS vector;`
  - `document_chunks.embedding` is `vector(1536)` indexed with `USING hnsw ("embedding" vector_cosine_ops)`.
  - `document_chunks.search_vector` is `tsvector` indexed with `USING gin ("search_vector")` and auto-populated by `trg_document_chunks_search_vector` (`BEFORE INSERT OR UPDATE OF content`).
  - `FORCE ROW LEVEL SECURITY` enabled on all 7 tenant-owned tables (`documents`, `document_versions`, `document_chunks`, `ingestion_jobs`, `conversations`, `messages`, `citations`), checking `current_setting('app.bypass_rls', true) = 'on' OR user_id::text = NULLIF(current_setting('app.current_user_id', true), '')`.
- **Embedded Local Fallback (`embedded-pg.ts`)**:
  - When `USE_EMBEDDED_DB=true` (or `DATABASE_URL` is empty in `development`/`test`), `startEmbeddedPostgres()` starts an in-process PGlite + pgvector TCP server on `127.0.0.1` and applies SQL migrations in `prisma/migrations/`.
  - For persistent `.viraldocs-pg`, if `db.waitReady` fails due to a corrupted WAL checkpoint, `embedded-pg.ts` renames the broken directory to `.viraldocs-pg.corrupt-<timestamp>` and reinitializes cleanly.

---

## 12. RAG Retrieval, Answer Generation & Citations

```mermaid
flowchart TD
    Q["User Question"] --> Greet{"Pure greeting or thanks?"}
    Greet -->|"Yes"| GreetReply["Friendly reply (abstained=false, citations=[])"]
    Greet -->|"No"| Embed["Embed Query"]
    Embed --> Ret["RetrievalService SQL (user_id + is_active + READY + current_version_id)"]
    Ret --> DocsCheck{"hasActiveDocuments?"}
    DocsCheck -->|"No"| NoDocs["Abstain: upload and wait for ingestion"]
    DocsCheck -->|"Yes"| Score["Score: lexicalScore > 0 ? max(semantic, hybrid) : semantic"]
    Score --> Filter["Keep chunks >= RAG_MIN_RELEVANCE_SCORE (default 0.15)"]
    Filter --> ZeroCheck{"chunks.length == 0?"}
    ZeroCheck -->|"Yes"| Abstain["Abstain: no sufficiently relevant supporting evidence"]
    ZeroCheck -->|"No"| Expand["Pack <= RAG_TOP_K & budget + expand chunkIndex+1 for top 3 hits"]
    Expand --> LLM["LLMProvider.generateGroundedAnswer (document_evidence XML isolation)"]
    LLM --> Val["validateCitationsAgainstChunks"]
    Val --> Out["Save Message + Validated Citations -> Stream SSE / Return JSON"]
```

- **Lexical query construction (`buildSafeLexicalTsQuery`)**: Strips punctuation, removes stopwords, deduplicates up to 16 tokens, and joins with `|` (`to_tsquery('english', ...)`).
- **Non-penalized pure semantic scoring**: `similarityScore = lexicalScore > 0 ? Math.max(semanticScore, semanticWeight * semanticScore + lexicalWeight * lexicalScore) : semanticScore`, avoiding a 25% penalty when queries use synonyms absent from chunk text.
- **Boundary continuation expansion**: For the top 3 qualifying hits, `RetrievalService` fetches `chunkIndex + 1` from the same active `documentVersionId` within `RAG_MAX_CONTEXT_TOKENS` so lists or sections split across page breaks stay intact.
- **Prompt isolation & structured JSON (`llm.service.ts`)**: Wraps retrieved chunks in `<document_evidence>` / `<chunk>` XML tags (escaping closing tags) and parses strict Zod-validated JSON (`answer`, `abstained`, `citations`). Supports `openai`, `openai-compatible`, `gemini`, `anthropic`, and `mock` (`GroundedMockLLMProvider`).
- **Citation validation (`citation-validator.ts`)**:
  - Drops fabricated `chunkId`s or mismatched `documentId`s.
  - Binds authoritative `documentId`, `documentVersionId`, `versionNumber`, `pageNumber`, and `similarityScore` from the retrieved database chunks, and grounds `excerpt` to verbatim text or highest-overlap chunk sentence.
  - Preserves validated citations on partial-evidence `abstained: true` answers (falling back to distinctive-term overlap only when `>= 2` non-boilerplate terms match), while keeping `citations: []` on pure refusals.
  - Forces `{ abstained: true, citations: [] }` if a non-abstained LLM answer has zero valid citations.

---

## 13. Database Design

```mermaid
erDiagram
    users ||--o{ documents : owns
    users ||--o{ document_versions : owns
    users ||--o{ document_chunks : owns
    users ||--o{ ingestion_jobs : owns
    users ||--o{ conversations : owns
    users ||--o{ messages : owns
    users ||--o{ citations : owns
    documents ||--o{ document_versions : has
    documents ||--o{ document_chunks : has
    documents ||--o{ ingestion_jobs : queues
    documents ||--o{ citations : referenced_by
    document_versions ||--o{ document_chunks : contains
    document_versions ||--o| ingestion_jobs : processed_by
    document_versions ||--o{ citations : cited_from
    document_chunks ||--o{ citations : grounds
    conversations ||--o{ messages : contains
    messages ||--o{ citations : attaches
```

Key table highlights (`prisma/schema.prisma`):
- `users`: `id`, `email` (unique), `name`, `password_hash`, timestamps.
- `documents`: `id`, `user_id`, `title`, `current_version_id` (points to promoted active `DocumentVersion`).
- `document_versions`: `version_number` (`@@unique([document_id, version_number])`), `storage_key`, `mime_type`, `checksum_sha256`, `status` (`UPLOADED | PROCESSING | READY | FAILED`), `page_count`, `chunk_count`, `ocr_status`, `unsupported_pages`, `is_active`.
- `document_chunks`: `page_number`, `chunk_index` (`@@unique([document_version_id, chunk_index])`), `content`, `token_count`, `is_table`, `extraction_metadata` (JSONB storing extractor metadata + embedding provider/model/dimensions), `embedding` (`vector(1536)`), `search_vector` (`tsvector`).
- `ingestion_jobs`: `document_version_id` (unique), `status` (`PENDING | RUNNING | COMPLETED | FAILED`), `attempts`, `max_attempts`, `run_after`, `locked_at`, `locked_by`, `last_error`.
- `conversations`, `messages` (`role`, `content`, `abstained`), `citations` (`citation_index`, `page_number`, `excerpt`, `similarity_score`).

---

## 14. API Documentation

Base URL (local): `http://localhost:4000`. Protected `/api/*` routes require the `viraldocs_token` cookie; state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) also require matching `viraldocs_csrf` cookie + `X-CSRF-Token` header (`requireCsrf`).

| Method & Path | Auth / CSRF | Description |
| --- | --- | --- |
| `GET /health` | Public | Checks DB (`SELECT 1`), reports `storage`, `embeddingProvider`, `llmProvider` |
| `GET /api/auth/csrf` | Public | Issues/returns `csrfToken` cookie and JSON |
| `POST /api/auth/register` | Rate-limited | Registers user (`201 { user, csrfToken }`), sets auth + CSRF cookies |
| `POST /api/auth/login` | Rate-limited | Authenticates user (`200 { user, csrfToken }`), sets cookies |
| `POST /api/auth/logout` | Auth + CSRF | Clears auth and CSRF cookies |
| `GET /api/auth/me` | Auth | Returns current user + refreshes CSRF token |
| `PATCH /api/auth/password` | Auth + CSRF | Verifies current password and updates hash |
| `DELETE /api/auth/account` | Auth + CSRF | Requires password; deletes stored files first, then cascades user deletion |
| `GET /api/documents/stats` | Auth | Returns counts (`totalDocuments`, `readyDocuments`, `processingDocuments`, `failedDocuments`, `totalChunks`, `totalConversations`, `totalMessages`) |
| `GET /api/documents` | Auth | Paginated document list (`page`, `pageSize`, `search`, `status`) |
| `POST /api/documents` | Auth + CSRF | Multipart `file` (+ optional `title`); stores file & queues ingestion (`201`) |
| `GET /api/documents/:id` | Auth | Document metadata and all versions (`DocumentDetailDTO`) |
| `PATCH /api/documents/:id` | Auth + CSRF | Updates `title` |
| `POST /api/documents/:id/replace` | Auth + CSRF | Multipart `file`; creates next inactive version and queues ingestion (`201`) |
| `POST /api/documents/:id/versions/:versionId/retry` | Auth + CSRF | Re-queues a `FAILED` version |
| `GET /api/documents/:id/file` | Auth | Streams original PDF/DOCX (`?versionId=...&download=true\|false`) with `nosniff` & `private, no-store` |
| `GET /api/documents/:id/pages` | Auth | Returns grouped page chunks (`?versionId=...`) |
| `DELETE /api/documents/all` | Auth + CSRF | Deletes all user files then DB documents (`{ ok, deletedCount }`) |
| `DELETE /api/documents/:id` | Auth + CSRF | Storage-first idempotent document deletion (`{ ok, deleted }`) |
| `GET /api/conversations` | Auth | Paginated conversation list (`page`, `pageSize`) |
| `POST /api/conversations` | Auth + CSRF | Creates conversation (`{ title?, documentIds? }`, `201`) |
| `GET /api/conversations/:id` | Auth | Returns conversation with ordered messages and citations |
| `PATCH /api/conversations/:id` | Auth + CSRF | Updates `title` and/or scoped `documentIds` |
| `DELETE /api/conversations/:id` | Auth + CSRF | Deletes conversation and cascaded messages/citations |
| `POST /api/conversations/:id/messages` | Auth + CSRF | Synchronous grounded RAG turn (`201`) |
| `POST /api/conversations/:id/messages/stream` | Auth + CSRF | SSE stream (`event: status \| user_message \| delta \| done \| error`) |

---

## 15. Environment Variables

Validated at startup by `apps/api/src/config/env.ts` (note where `env.ts` defaults differ from `.env.example` template values):

| Variable | `env.ts` Default | `.env.example` Value | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | `development` | `development` | `development \| test \| production` |
| `PORT` | `4000` | `4000` | Express server port |
| `APP_URL` | `http://localhost:3000` | `http://localhost:3000` | Used for OpenRouter `HTTP-Referer` |
| `API_URL` | `http://localhost:4000` | `http://localhost:4000` | API origin metadata |
| `CORS_ORIGIN` | `http://localhost:3000` | `http://localhost:3000` | Comma-separated allowed origins |
| `DATABASE_URL` | `""` | Neon placeholder | Pooled PostgreSQL URL; required in `production` |
| `DIRECT_URL` | `""` | Neon placeholder | Direct non-pooled URL for Prisma migrations |
| `USE_EMBEDDED_DB` | `false` | `false` | Forces `.viraldocs-pg` PGlite in dev; disallowed in `production` |
| `JWT_SECRET` | dev fallback (32+ chars) | placeholder | Production rejects `< 32` chars or `dev-insecure` |
| `JWT_EXPIRES_IN` | `7d` | `7d` | JWT signing expiry |
| `COOKIE_SECURE` | `undefined` (`true` in prod) | `false` | Set `true` over HTTPS |
| `COOKIE_SAME_SITE` | `lax` | `lax` | `lax \| strict \| none` |
| `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX` | `900000` / `30` | `900000` / `20` | Auth endpoint limiter |
| `API_RATE_LIMIT_WINDOW_MS`, `API_RATE_LIMIT_MAX` | `60000` / `200` | `60000` / `120` | Authenticated API limiter |
| `STORAGE_PROVIDER` | `local` | `local` | `local \| s3` |
| `LOCAL_STORAGE_DIR` | `./storage` | `./storage` | Resolved relative to repo root |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | `""` / `us-east-1` / `false` | `""` / `us-east-1` / `false` | Required when `STORAGE_PROVIDER=s3` |
| `MAX_UPLOAD_SIZE_MB` | `25` | `25` | Max `200` MB (`MAX_UPLOAD_SIZE_BYTES` computed) |
| `CHUNK_TARGET_TOKENS`, `CHUNK_OVERLAP_TOKENS` | `700` / `100` | `700` / `100` | Ingestion chunk sizing |
| `INGESTION_POLL_INTERVAL_MS` | `1500` | `2000` | Worker idle poll interval |
| `INGESTION_MAX_RETRIES` | `3` | `3` | Max attempts per job |
| `INGESTION_RETENTION_VERSIONS` | `3` | `3` | Inactive historical versions kept |
| `OCR_PROVIDER` | `none` | `none` | `'none' \| 'tesseract'` (Tesseract OCR not yet implemented) |
| `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` | `mock` / `text-embedding-3-small` / `1536` | `openai` / `text-embedding-3-small` / `1536` | `openai \| gemini \| openai-compatible \| mock` |
| `EMBEDDING_API_KEY`, `EMBEDDING_BASE_URL`, `EMBEDDING_CONCURRENCY`, `EMBEDDING_TIMEOUT_MS` | `""` / `""` / `4` / `30000` | `""` / `""` / `4` / `30000` | `EMBEDDING_BASE_URL` required for `openai-compatible` |
| `LLM_PROVIDER`, `LLM_MODEL` | `mock` / `gpt-4o-mini` | `openai` / `gpt-4o-mini` | `openai \| gemini \| anthropic \| openai-compatible \| mock` |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_TIMEOUT_MS`, `LLM_MAX_OUTPUT_TOKENS`, `LLM_TEMPERATURE` | `""` / `""` / `45000` / `1500` / `0.1` | `""` / `""` / `45000` / `1500` / `0.1` | `LLM_MAX_OUTPUT_TOKENS` `128–8192` |
| `RAG_TOP_K`, `RAG_MIN_RELEVANCE_SCORE`, `RAG_MAX_CONTEXT_TOKENS` | `8` / `0.15` / `4500` | `8` / `0.15` / `4500` | Retrieval thresholds & budget |
| `RAG_HYBRID_SEMANTIC_WEIGHT`, `RAG_HYBRID_LEXICAL_WEIGHT` | `0.75` / `0.25` | `0.75` / `0.25` | Hybrid scoring weights |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` (in `api-client.ts`) | `http://localhost:4000` | Frontend API origin |

---

## 16. Installation & Local Development Setup

Prerequisites:
- **Node.js** `>= 20.0.0` and **npm** `>= 10.0.0`
- Optional: **PostgreSQL 16+ with `pgvector`** (Neon or `docker-compose.yml`); omit `DATABASE_URL` or set `USE_EMBEDDED_DB=true` for zero-setup embedded PGlite.

```bash
npm install
npm run db:generate
cp .env.example .env
```

Run everything with one command (builds `@viraldocs/shared`, starts `apps/api` with `tsx watch` on `:4000`, and starts `apps/web` with `next dev --turbopack` on `:3000`):

```bash
npm run dev
```

Or run workspaces individually:

```bash
npm run dev:api   # Express API + IngestionWorker on http://localhost:4000
npm run dev:web   # Next.js App Router (--turbopack) on http://localhost:3000
```

Other root `package.json` scripts:
- `npm run typecheck` — Typechecks `shared`, `api`, and `web`.
- `npm test` — Runs `vitest run` in `apps/api`.
- `npm run build` — Builds `shared`, `api`, and `web` (stop `npm run dev` first so `next build` does not overwrite `.next` under a running `next dev`).
- `npm start` — Starts built `api` (`node dist/server.js`) and `web` (`next start -p 3000`).

---

## 17. Database Migrations

Using Neon or external PostgreSQL:

```bash
# Set DATABASE_URL (pooled) and DIRECT_URL (direct) in .env, and USE_EMBEDDED_DB=false
npm run db:generate   # npx prisma generate --schema=prisma/schema.prisma
npm run db:migrate    # npx prisma migrate deploy --schema=prisma/schema.prisma
```

Using local Docker (`docker-compose.yml`, `pgvector/pgvector:pg16`):

```bash
docker compose up -d
# DATABASE_URL=postgresql://viraldocs:viraldocs_dev_password@localhost:5432/viraldocs
# DIRECT_URL=postgresql://viraldocs:viraldocs_dev_password@localhost:5432/viraldocs
npm run db:migrate
```

Other Prisma scripts in root `package.json`: `npm run db:migrate:dev`, `npm run db:studio`.

---

## 18. Deployment

Containerized builds are included via [`apps/api/Dockerfile`](apps/api/Dockerfile) and [`apps/web/Dockerfile`](apps/web/Dockerfile):

- **Backend (`apps/api`)**: Requires a long-lived Node.js service (Render, Fly.io, Railway, ECS, etc.) so `IngestionWorker` runs continuously. Set `NODE_ENV=production`, `USE_EMBEDDED_DB=false`, `DATABASE_URL` & `DIRECT_URL` (Neon), strong `JWT_SECRET` (`>= 32` chars), `STORAGE_PROVIDER=s3`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none` (cross-origin) or `lax` (same-site), `CORS_ORIGIN`, and real `EMBEDDING_*` / `LLM_*` keys. Run `npm run db:migrate` before starting new instances and configure health checks on `GET /health`.
- **Frontend (`apps/web`)**: Deployable to Vercel (with `NEXT_PUBLIC_API_URL` pointing to the API origin) or via `apps/web/Dockerfile` (`ARG NEXT_PUBLIC_API_URL`). Note that cross-site cookies require HTTPS (`COOKIE_SECURE=true`) and `COOKIE_SAME_SITE=none`.

---

## 19. Engineering Decisions & Trade-offs

1. **PostgreSQL `ingestion_jobs` (`FOR UPDATE SKIP LOCKED`) vs. Redis/BullMQ**: Eliminates a separate Redis dependency and allows `DocumentVersion` creation and `IngestionJob` creation to commit atomically in one transaction. Trade-off: polling latency (`INGESTION_POLL_INTERVAL_MS`) and shared DB pool usage.
2. **Post-validation SSE streaming vs. raw token streaming**: `conversations.routes.ts` waits for `RagService.answerQuestion()` (structured JSON parse + `validateCitationsAgainstChunks`) before streaming word deltas. Trade-off: higher time-to-first-token in exchange for guaranteeing unverified/fabricated citations never render in the browser.
3. **Single PostgreSQL (`pgvector` + `tsvector`) vs. separate vector/search stores**: Keeps tenant metadata, vectors, and full-text tokens under one transactional boundary with RLS. Trade-off: fixed `vector(1536)` column dimension (`0001_init`) and single-database scaling profile.
4. **Non-penalized pure semantic scoring + `chunkIndex + 1` expansion**: Pure semantic queries without exact keyword overlap (`lexicalScore === 0`) use `semanticScore` directly instead of `0.75 * semanticScore`, and top hits pull their immediate next chunk (`chunkIndex + 1`) to capture sections split across page breaks. Trade-off: slightly higher context token usage when neighbors are appended.
5. **Embedding provenance inside `extraction_metadata` JSONB**: Tracking `embeddingProvider`, `embeddingModel`, and `embeddingDimensions` inside `document_chunks.extraction_metadata` enabled `reconcileStaleEmbeddings()` without requiring a schema migration on existing Neon/PGlite databases.

---

## 20. Features Intentionally Not Built & Why

- **Scanned-image OCR pipeline (`OCR_PROVIDER=tesseract`)**: Not wired in `pdf-extractor.ts` to avoid bundling native Tesseract binaries or heavy vision-model costs in the core runtime; scanned pages are explicitly flagged instead of failing silently.
- **Multi-user organizations, teams, or document sharing**: Excluded to keep every table, storage path, and RLS policy anchored to a single `user_id` without ACL complexity.
- **Unrestricted raw LLM streaming & free-form text output**: Excluded because streaming unparsed tokens prevents schema enforcement and citation verification before display.
- **Distributed rate-limiter store (Redis)**: `express-rate-limit` uses the default in-memory store to keep infrastructure minimal for single-instance/initial deployments.
- **Server-side JWT revocation list**: Sessions rely on stateless `HttpOnly` JWT expiration (`JWT_EXPIRES_IN`) + cookie clearing on logout rather than a token-denylist table.

---

## 21. Biggest Technical & Product Risks

1. **Superuser RLS bypass if DB role is misconfigured**: PostgreSQL `FORCE ROW LEVEL SECURITY` still does not restrict `SUPERUSER` roles (and PGlite tests connect as `postgres`). If production Neon `DATABASE_URL` uses a superuser role, RLS ceases to act as a second defense layer behind explicit `userId` predicates.
2. **Fixed `vector(1536)` ceiling**: `fitDimensions()` throws `EmbeddingProviderError` if an embedding provider returns more than `1536` dimensions without server-side reduction (`dimensions` parameter), preventing drop-in use of higher-dimensional models without a migration.
3. **Stateless JWT persistence after logout & hardcoded 7-day cookie `maxAge`**: `clearAuthCookies` removes browser cookies on logout, but a previously captured JWT remains valid until `JWT_EXPIRES_IN`; additionally, cookie `maxAge` in `middleware/auth.ts` is hardcoded to 7 days even if `JWT_EXPIRES_IN` is changed.
4. **Heuristic PDF table & column extraction**: `pdf-extractor.ts` relies on X/Y coordinate clustering (`abs(y) <= 2.8`, `anchor > 28`), which can misalign complex multi-column layouts or borderless tables.
5. **Upstream free-tier AI latency & rate limits**: Free/shared endpoints (e.g., OpenRouter `:free`) can hit `429` limits or multi-second latency during `reconcileStaleEmbeddings()` or chat requests, and `IngestionWorker` runs inside the web-serving API process.
6. **Zero automated frontend / live-provider tests**: UI regressions (e.g., Next.js dev vs build cache clashes, SSE parsing, PDF.js canvas rendering) and live OpenAI/Gemini/Anthropic/OpenRouter/S3 adapters are not covered by `npm test`.

---

## 22. Security Considerations

Verified controls in code:
- **Cookie & CSRF hardening**: `HttpOnly` JWT cookie, `SameSite` attribute, `Origin` check against `CORS_ORIGIN`, `timingSafeEqual` CSRF token validation (`middleware/auth.ts`).
- **Upload & storage isolation**: Size caps, MIME + binary magic-byte checks (`%PDF-`, OOXML `word/` + `[Content_Types].xml`), sanitized filenames, UUID storage keys, path-traversal checks in `LocalDiskStorageProvider`, private streaming with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
- **Prompt-injection mitigation**: `<document_evidence>` XML wrapping with closing-tag escaping and explicit untrusted-data instructions in `VIRALDOCS_SYSTEM_PROMPT`.
- **Logging redaction**: `logger.ts` recursively redacts keys matching `password`, `jwtsecret`, `apikey`, `token`, `cookie`, `content`, `excerpt`, `rawtext`, and `extractedtext`.
- **Production startup guards**: `env.ts` throws on startup in `NODE_ENV=production` if `JWT_SECRET` contains `'dev-insecure'` or `< 32` chars, if `USE_EMBEDDED_DB=true`, or if `DATABASE_URL` is empty.

---

## 23. Testing Strategy & Gaps

Run the automated backend suite:

```bash
npm test
```

Currently implemented in `apps/api/src/test/` (**25 tests total** across 2 files, executed sequentially via `fileParallelism: false` against in-memory PGlite + pgvector):
- **`unit-edge-cases.test.ts` (7 tests)**: Path traversal blocking in `LocalDiskStorageProvider`, filename sanitization & spoofed MIME/magic-byte rejection, corrupt PDF `PermanentExtractionError`, blank/scanned page `unsupportedPages` reporting, page-boundary isolation & table header repetition in `chunker.ts`, `503` storage-failure rollback on document deletion, password rotation, account deletion, `reconcileStaleEmbeddings()`, and greeting vs mixed-query handling.
- **`viraldocs.integration.test.ts` (18 tests)**: Registration (`409` duplicate), login (`401`), protected routes (`401`), CSRF enforcement (`403`), multi-page PDF & DOCX ingestion, cross-tenant isolation across documents/files/pages/conversations/RAG, scanned PDF `FAILED` status, grounded citations, out-of-domain abstention, atomic version replacement & failed-replacement preservation, prompt-injection resistance, fabricated citation rejection, partial-abstention citation preservation, and idempotent deletion.

**Honest Testing Gaps**:
- No tests for `apps/web` components/pages or Playwright end-to-end browser flows.
- No tests executing against real Neon PostgreSQL with a non-superuser role to independently verify RLS enforcement at the DB layer.
- No integration tests for `POST /api/conversations/:id/messages/stream` (SSE), `S3StorageProvider`, `OpenAIStyle*`, `Gemini*`, `Anthropic*`, or `RetrievalService` `chunkIndex + 1` neighbor expansion.

---

## 24. Known Limitations & Future Improvements

### Known Limitations
- `OCR_PROVIDER=tesseract` is accepted in `env.ts` validation but has no OCR engine wired in `pdf-extractor.ts`.
- `IngestionWorker` runs in-process with the Express API; heavy PDF ingestion shares event-loop CPU with API traffic.
- DOCX pages are synthetic `3,200`-character partitions rather than layout-rendered pages.
- Cookie `maxAge` (7 days) is hardcoded independently of `JWT_EXPIRES_IN`.
- `Embedded PGlite` cannot be opened concurrently by two separate Node processes against `.viraldocs-pg`.

### Future Improvements
- Wire a real OCR worker (`tesseract.js` or vision OCR fallback) behind `OCR_PROVIDER=tesseract` for `unsupportedPages`.
- Extract `IngestionWorker` to a standalone worker entrypoint (`apps/api/src/worker.ts`) for horizontal API scaling.
- Add Playwright E2E tests covering `/register`, `/documents`, `/chat` SSE + Reference Preview, and `/documents/[id]` PDF rendering.
- Align cookie `maxAge` with `JWT_EXPIRES_IN` and add optional session/refresh-token revocation.
- Add automated tests for `S3StorageProvider`, SSE `/messages/stream`, `chunkIndex + 1` boundary expansion, and non-superuser PostgreSQL RLS verification.
