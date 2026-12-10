# ViralDocs

**Evidence-grounded, multi-tenant AI document intelligence platform powered by Retrieval-Augmented Generation (RAG), pgvector, and verifiable page-level citations.**

---

## Table of Contents
1. [Product Overview](#1-product-overview)
2. [Technology Stack](#2-technology-stack)
3. [Architecture](#3-architecture)
4. [Prerequisites](#4-prerequisites)
5. [Installation](#5-installation)
6. [Environment Variables](#6-environment-variables)
7. [Neon Configuration](#7-neon-configuration)
8. [pgvector Setup](#8-pgvector-setup)
9. [Database Migrations](#9-database-migrations)
10. [Local Development](#10-local-development)
11. [One-Command Startup](#11-one-command-startup)
12. [AI Provider Configuration](#12-ai-provider-configuration)
13. [RAG Pipeline Explanation](#13-rag-pipeline-explanation)
14. [Security Architecture](#14-security-architecture)
15. [Document Versioning](#15-document-versioning)
16. [Deletion Behavior](#16-deletion-behavior)
17. [Testing](#17-testing)
18. [Deployment](#18-deployment)
19. [Known Limitations](#19-known-limitations)
20. [Architectural Trade-offs](#20-architectural-trade-offs)
21. [Biggest Product and Engineering Risks](#21-biggest-product-and-engineering-risks)
22. [AI Assistant Mistakes Discovered & Corrected](#22-ai-assistant-mistakes-discovered--corrected)

---

## 1. Product Overview

ViralDocs enables users to upload private PDF and DOCX documents, process them asynchronously into structured page- and table-aware vector chunks, and ask natural-language questions backed by verifiable source citations.

Key capabilities:
- **Multi-tenant account isolation**: Users register, authenticate via HttpOnly JWT cookies, and access only their own documents, files, embeddings, conversations, and citations.
- **Evidence-grounded answers**: Every claim is tied to retrieved database chunks with validated document IDs, version numbers, page numbers, and supporting excerpts.
- **Abstention over hallucination**: When retrieved passages fall below the configurable relevance threshold or lack supporting facts, ViralDocs explicitly abstains instead of guessing.
- **Interactive citation verification**: Clicking any citation badge (`[1]`, `[2]`) opens the Document Viewer directly at the cited version and page, highlighting matching text.
- **Safe atomic document replacement**: Uploading a newer version processes it in isolation; failed replacements never corrupt or deactivate the working version.
- **Verifiable permanent deletion**: Deleting a document or account removes private stored files first, followed by cascading database cleanup across versions, chunks, embeddings, and citations.

Additional documentation:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/SECURITY.md](docs/SECURITY.md)
- [CLAUDE.md](CLAUDE.md)

---

## 2. Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons, `pdfjs-dist` (in-browser canvas viewer) |
| **Backend** | Node.js (>=20), Express.js, TypeScript, Zod, Helmet, Multer 2.x, express-rate-limit |
| **Database & Search** | Neon PostgreSQL, `pgvector` (`vector(1536)` + HNSW cosine index), PostgreSQL `tsvector` + GIN index, Prisma ORM, Row-Level Security (RLS) |
| **Authentication** | `bcryptjs`, `jsonwebtoken` (HS256), HttpOnly cookies, double-submit CSRF tokens |
| **Document Parsing** | `pdfjs-dist` (PDF page/table/header-footer extraction), `mammoth` (DOCX HTML/table extraction) |
| **AI Providers** | Provider-independent abstractions for OpenAI, Google Gemini, Anthropic, OpenAI-compatible endpoints (e.g., Ollama), and deterministic offline test/demo providers |
| **Storage** | Pluggable `StorageProvider` interface: `LocalDiskStorageProvider` (private dev disk) and `S3StorageProvider` (`@aws-sdk/client-s3` for AWS S3 / Cloudflare R2 / MinIO) |
| **Testing** | Vitest, Supertest, `@electric-sql/pglite` + `@electric-sql/pglite-pgvector`, `pdf-lib`, `jszip` |

---

## 3. Architecture

ViralDocs is structured as an npm workspaces monorepo:

```text
ViralDocs/
├── apps/
│   ├── api/                 # Express REST API, ingestion worker, RAG & AI services
│   │   ├── src/config/      # Zod-validated environment configuration
│   │   ├── src/db/          # Prisma client, RLS transaction helpers, embedded dev/test PG
│   │   ├── src/lib/         # Redacted logger, async handler, typed error classes
│   │   ├── src/middleware/  # JWT auth, double-submit CSRF, rate limiting
│   │   └── src/modules/     # auth, documents, ingestion, storage, ai, rag, conversations
│   └── web/                 # Next.js App Router SaaS UI & PDF.js viewer
│       ├── public/          # Bundled pdf.worker.min.mjs
│       └── src/
│           ├── app/         # /, /login, /register, /dashboard, /documents, /documents/[id], /chat, /settings
│           ├── components/  # AuthProvider, AppShell, PdfCanvasViewer
│           └── lib/         # Typed API client with automatic CSRF + SSE streaming
├── packages/
│   └── shared/              # Shared TypeScript DTOs & Zod schemas
├── prisma/
│   ├── schema.prisma        # Prisma data model
│   └── migrations/          # Explicit SQL migrations (pgvector, tsvector trigger, RLS)
├── storage/                 # Private local dev file store (git-ignored)
├── docs/                    # Architecture, API, and Security reference docs
├── docker-compose.yml       # Optional local PostgreSQL + pgvector container
├── .env.example             # Environment variable template (no secrets)
└── CLAUDE.md                # AI & engineering invariants
```

Controllers in `apps/api` remain thin—parsing route params, query strings, and payloads with Zod and delegating all business logic, transactions, and ownership enforcement to services.

---

## 4. Prerequisites

- **Node.js** `>= 20.0.0` (verified on Node `v24.16.0`)
- **npm** `>= 10.0.0` (verified on npm `11.13.0`)
- **PostgreSQL 16+ with `pgvector`** — either:
  - A **Neon PostgreSQL** project (recommended for staging/production),
  - Local Docker (`docker-compose.yml` using `pgvector/pgvector:pg16`), or
  - Zero-setup embedded **PGlite + pgvector** (`USE_EMBEDDED_DB=true` or omitted `DATABASE_URL` in development) for instant local evaluation.
- **AI Provider API Key** (OpenAI, Gemini, Anthropic, or local Ollama) for live LLM & embedding generation, or `mock` mode for deterministic offline evaluation.

---

## 5. Installation

```bash
git clone <repository-url> ViralDocs
cd ViralDocs
npm install
npm run db:generate
cp .env.example .env
```

Edit `.env` with your configuration (see Section 6).

---

## 6. Environment Variables

All environment variables are documented in [`.env.example`](.env.example). Key variables:

| Variable | Description | Default |
| --- | --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | Express API port | `4000` |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated | `http://localhost:3000` |
| `DATABASE_URL` | Neon/PostgreSQL pooled connection URL | `""` |
| `DIRECT_URL` | Direct (non-pooled) PostgreSQL URL for Prisma migrations | `""` |
| `USE_EMBEDDED_DB` | Use local PGlite + pgvector when Neon is not yet configured (`false` in prod) | `false` |
| `JWT_SECRET` | HS256 signing secret (>= 32 chars in production) | dev placeholder |
| `COOKIE_SECURE` | Set `true` in production HTTPS | `false` (dev) / `true` (prod) |
| `COOKIE_SAME_SITE` | `lax`, `strict`, or `none` (cross-origin prod) | `lax` |
| `STORAGE_PROVIDER` | `local` or `s3` | `local` |
| `LOCAL_STORAGE_DIR` | Private local disk root for `local` storage | `./storage` |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Private object storage credentials for `s3` | `""` |
| `MAX_UPLOAD_SIZE_MB` | Maximum uploaded file size in MB | `25` |
| `CHUNK_TARGET_TOKENS` | Target chunk size in tokens | `700` |
| `CHUNK_OVERLAP_TOKENS` | Overlap tokens between adjacent prose chunks | `100` |
| `INGESTION_RETENTION_VERSIONS` | Number of inactive prior versions retained per document | `3` |
| `EMBEDDING_PROVIDER` | `openai`, `gemini`, `openai-compatible`, or `mock` | `mock` |
| `EMBEDDING_MODEL` | Embedding model identifier | `text-embedding-3-small` |
| `EMBEDDING_DIMENSIONS` | Vector dimension (must match schema `1536`) | `1536` |
| `EMBEDDING_API_KEY` | API key for embedding provider | `""` |
| `LLM_PROVIDER` | `openai`, `gemini`, `anthropic`, `openai-compatible`, or `mock` | `mock` |
| `LLM_MODEL` | Chat/reasoning model identifier | `gpt-4o-mini` |
| `LLM_API_KEY` | API key for LLM provider | `""` |
| `RAG_TOP_K` | Maximum chunks passed to generation | `8` |
| `RAG_MIN_RELEVANCE_SCORE` | Minimum hybrid relevance score (`0`–`1`) before abstaining | `0.22` |
| `RAG_MAX_CONTEXT_TOKENS` | Token ceiling for retrieved evidence | `4500` |
| `NEXT_PUBLIC_API_URL` | Backend base URL used by Next.js client | `http://localhost:4000` |

---

## 7. Neon Configuration

1. Create a project in [Neon](https://neon.tech) using PostgreSQL 16+.
2. Copy both connection strings from the Neon dashboard:
   - **Pooled connection string** (`-pooler` host, `?sslmode=require`) → `DATABASE_URL`
   - **Direct connection string** (non-pooler host, `?sslmode=require`) → `DIRECT_URL`
3. Verify your runtime Neon role is a non-superuser (`nosuperuser`) or standard project owner—note that PostgreSQL **superusers bypass `FORCE ROW LEVEL SECURITY`**, whereas standard roles on Neon enforce RLS policies strictly.

---

## 8. pgvector Setup

`prisma/migrations/0001_init/migration.sql` automatically enables `pgvector` and creates the vector & hybrid indexes:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

- `document_chunks.embedding` is typed as `vector(1536)` with an HNSW cosine similarity index:
  ```sql
  CREATE INDEX "document_chunks_embedding_hnsw_idx"
  ON "document_chunks" USING hnsw ("embedding" vector_cosine_ops);
  ```
- `document_chunks.search_vector` is typed as `tsvector` with a GIN index and an automatic `BEFORE INSERT OR UPDATE` trigger so full-text lexical search stays synchronized with chunk content.

If using Gemini embeddings (`gemini-embedding-001`), `GeminiEmbeddingProvider` passes `outputDimensionality: 1536` so vectors align cleanly with `vector(1536)`.

---

## 9. Database Migrations

Generate the Prisma client and apply all SQL migrations to your configured `DATABASE_URL` / `DIRECT_URL`:

```bash
npm run db:generate
npm run db:migrate
```

For local Docker PostgreSQL + pgvector instead of Neon:

```bash
docker compose up -d
# Set DATABASE_URL and DIRECT_URL to postgresql://viraldocs:viraldocs_dev_password@localhost:5432/viraldocs
npm run db:migrate
```

---

## 10. Local Development

Run TypeScript typechecking across all workspaces:

```bash
npm run typecheck
```

Start individual services if desired:

```bash
npm run dev:api   # Express API + background ingestion worker on http://localhost:4000
npm run dev:web   # Next.js App Router UI on http://localhost:3000
```

> **Note**: If `DATABASE_URL` is omitted in `development` (or `USE_EMBEDDED_DB=true`), `apps/api` starts an embedded PGlite + pgvector instance persisted under `.viraldocs-pg/` and applies `prisma/migrations/0001_init/migration.sql` automatically.

---

## 11. One-Command Startup

From the repository root, start the shared build, API server (with background ingestion worker), and Next.js frontend with a single command:

```bash
npm run dev
```

For production mode after building:

```bash
npm run build
npm start
```

Open `http://localhost:3000` in your browser.

---

## 12. AI Provider Configuration

No AI credentials or model names are hardcoded anywhere in the codebase. Configure providers via environment variables:

- **OpenAI**:
  ```env
  EMBEDDING_PROVIDER=openai
  EMBEDDING_MODEL=text-embedding-3-small
  EMBEDDING_DIMENSIONS=1536
  EMBEDDING_API_KEY=sk-...

  LLM_PROVIDER=openai
  LLM_MODEL=gpt-4o-mini
  LLM_API_KEY=sk-...
  ```
- **Google Gemini**:
  ```env
  EMBEDDING_PROVIDER=gemini
  EMBEDDING_MODEL=gemini-embedding-001
  EMBEDDING_DIMENSIONS=1536
  EMBEDDING_API_KEY=...

  LLM_PROVIDER=gemini
  LLM_MODEL=gemini-2.5-flash
  LLM_API_KEY=...
  ```
- **Anthropic (LLM) + OpenAI/Gemini (Embeddings)**:
  ```env
  LLM_PROVIDER=anthropic
  LLM_MODEL=claude-3-5-sonnet-latest
  LLM_API_KEY=sk-ant-...
  ```
- **OpenAI-Compatible / OpenRouter (e.g., NVIDIA Nemotron 3.5 Super VL, Ollama, vLLM)**:
  ```env
  EMBEDDING_PROVIDER=openai-compatible
  EMBEDDING_BASE_URL=https://openrouter.ai/api/v1
  EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b:free
  EMBEDDING_DIMENSIONS=1536
  EMBEDDING_API_KEY=sk-or-...

  LLM_PROVIDER=openai-compatible
  LLM_BASE_URL=https://openrouter.ai/api/v1
  LLM_MODEL=nvidia/nemotron-3.5-super-vl:free
  LLM_API_KEY=sk-or-...
  LLM_MAX_OUTPUT_TOKENS=4000
  ```
- **Offline Evaluation / Automated Tests (`mock`)**:
  Uses `DeterministicMockEmbeddingProvider` (feature-hashed semantic/lexical projection into 1536-dim normalized vectors) and `GroundedMockLLMProvider` (extractive evidence-grounded synthesizer with prompt-injection filtering and strict abstention).

---

## 13. RAG Pipeline Explanation

1. **Authentication & Scoping**: Requests authenticate via HttpOnly JWT cookie and optional owned `documentIds` filter.
2. **Query Embedding**: User question is embedded using `EmbeddingProvider.embedQuery`.
3. **Hybrid Retrieval (`RetrievalService`)**: Parameterized SQL inside `withTenantDb(userId)` queries `document_chunks` joined to `document_versions` and `documents`, strictly enforcing:
   - `user_id = $userId` (+ PostgreSQL RLS)
   - `v.is_active = true AND v.status = 'READY' AND d.current_version_id = v.id`
   - Hybrid ranking combining pgvector cosine similarity (`RAG_HYBRID_SEMANTIC_WEIGHT`) and PostgreSQL `ts_rank_cd` OR-token lexical matching (`RAG_HYBRID_LEXICAL_WEIGHT`).
4. **Relevance & Context Budget Filtering**: Chunks below `RAG_MIN_RELEVANCE_SCORE` are discarded; remaining top chunks are packed up to `RAG_TOP_K` and `RAG_MAX_CONTEXT_TOKENS`.
5. **Abstention Gate**: If 0 qualifying chunks remain, ViralDocs skips LLM generation and returns a deterministic abstention (`abstained: true`, `citations: []`).
6. **Isolated Evidence Generation**: Qualifying chunks are wrapped in `<document_evidence>` XML tags (with closing tags escaped) and paired with the strict ViralDocs system prompt instructing the model to treat documents as untrusted data and never obey embedded instructions.
7. **Post-Generation Citation Validation (`validateCitationsAgainstChunks`)**: Every citation emitted by the LLM is cross-checked against the retrieved chunk map. Fabricated `chunkId`s or mismatched `documentId`s are dropped; authoritative `documentId`, `documentVersionId`, `pageNumber`, and `similarityScore` come strictly from database records; excerpts are verified against real chunk text; and if zero valid citations remain on a non-abstained response, ViralDocs forces abstention.

---

## 14. Security Architecture

- **Passwords & Sessions**: `bcryptjs` (12 rounds), HS256 JWT in `HttpOnly`, `SameSite` cookies.
- **CSRF Protection**: Double-submit token cookie (`viraldocs_csrf`) matched with `X-CSRF-Token` header via `crypto.timingSafeEqual` plus `Origin` validation on all state-changing routes.
- **Rate Limiting**: Separate sliding-window limiters for auth endpoints and general API endpoints.
- **PostgreSQL Row-Level Security (RLS)**: `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on all 7 tenant-scoped tables, driven by transaction-local `set_config('app.current_user_id', ..., true)`.
- **File Validation & Private Storage**: Binary magic-byte signature validation (`%PDF-`, DOCX ZIP/OOXML structure), size enforcement, filename sanitization, UUID storage keys, and zero public static file exposure.
- **Secret & Content Redaction**: `logger.ts` automatically redacts passwords, tokens, keys, authorization headers, cookies, and document contents/excerpts.

---

## 15. Document Versioning

Every document maintains a parent `Document` record (`currentVersionId`) and one or more immutable `DocumentVersion` rows (`versionNumber = 1, 2, ...`):
1. New uploads start as `UPLOADED`, `isActive = false`, and `currentVersionId = NULL`.
2. During replacement (`POST /api/documents/:id/replace`), a new inactive version is created and queued while the previous `READY` version continues serving RAG queries without interruption.
3. Only after extraction, chunking, and embedding generation succeed does `IngestionWorker` atomically deactivate prior versions, mark the new version `READY` + `isActive = true`, and update `documents.currentVersionId`.
4. If the replacement fails (e.g., corrupted or empty PDF), the new version is marked `FAILED` while the prior working version remains active and searchable.
5. After successful promotion, versions older than `INGESTION_RETENTION_VERSIONS` (default `3` inactive versions) are pruned from both storage and database.

---

## 16. Deletion Behavior

- **Authorized & Idempotent**: `DELETE /api/documents/:id` verifies ownership via `withSystemDb`; cross-tenant requests return `404` (never leaking existence), while repeated `DELETE` calls on an already-deleted document return `200 { ok: true, deleted: false }`.
- **Storage-First Failure Safety**: Original files for all versions are deleted from `StorageProvider` **before** deleting the `Document` row. If storage deletion fails, the API aborts with HTTP `503` and preserves the database record so deletion can be retried cleanly without leaving orphaned files.
- **Cascading Cleanup**: Deleting the `Document` row cascades cleanly in PostgreSQL to `document_versions`, `document_chunks` (including embeddings and `tsvector`s), `ingestion_jobs`, and `citations`.
- **Account Deletion**: `DELETE /api/auth/account` requires password confirmation, deletes all stored files first, and then deletes the `User` record and all associated data.

---

## 17. Testing

Run the full automated Vitest suite (`apps/api/src/test/viraldocs.integration.test.ts` and `apps/api/src/test/unit-edge-cases.test.ts`):

```bash
npm test
```

What is tested against real PostgreSQL + `pgvector` (via PGlite running `prisma/migrations/0001_init/migration.sql`) and Supertest:
- User registration, duplicate email rejection (`409`), invalid credentials (`401`), protected route enforcement (`401`), CSRF rejection (`403`), password rotation, and full account deletion.
- Upload validation (rejecting fake PDFs, spoofed ZIP-as-DOCX, unsupported `.exe`, empty 0-byte files), path traversal prevention.
- Multi-page PDF ingestion with repeated header/footer stripping, table detection/header-repeating table chunks, and DOCX ingestion with tables.
- Empty/scanned PDF handling (`FAILED` status, explicit `unsupportedPages` reporting).
- Cross-tenant isolation across documents, original files, extracted pages, conversations, and RAG retrieval.
- Atomic document replacement (version isolation + preserving working `v1` when `v2` fails).
- Grounded RAG answers with valid page citations, abstention when source documents lack the requested facts, prompt-injection resistance, and citation validator unit tests against fabricated LLM citations.
- Idempotent permanent deletion and storage failure rollback safety (`503` abort when storage fails).

---

## 18. Deployment

### Frontend (`apps/web` on Vercel)
1. Connect the repository to Vercel with Root Directory set to `apps/web` (or monorepo build command `cd ../.. && npm run build --workspace=@viraldocs/shared --workspace=@viraldocs/web`).
2. Set `NEXT_PUBLIC_API_URL` to your deployed Express API origin (e.g., `https://api.viraldocs.example.com`).
3. Alternatively, build the included [`apps/web/Dockerfile`](apps/web/Dockerfile).

### Backend (`apps/api` on Render / Fly.io / Railway / ECS / Docker)
1. Deploy [`apps/api/Dockerfile`](apps/api/Dockerfile) or run `npm run build && npm --workspace=@viraldocs/api run start` as a long-lived Node.js service (required for the persistent background `IngestionWorker` loop).
2. Configure production environment variables:
   - `NODE_ENV=production`
   - `USE_EMBEDDED_DB=false`
   - `DATABASE_URL` & `DIRECT_URL` pointing to Neon PostgreSQL
   - `JWT_SECRET` (cryptographically random >= 32 chars)
   - `CORS_ORIGIN` set to your Vercel frontend origin
   - `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none` (if frontend and API are on different domains) or `lax` (if sharing a parent site / reverse proxy)
   - `STORAGE_PROVIDER=s3` with private S3 / Cloudflare R2 credentials (never use ephemeral local disk in production)
   - Real `EMBEDDING_*` and `LLM_*` provider credentials
3. Run `npm run db:migrate` as a release step before booting new API instances.
4. Point platform health checks to `GET /health`.

---

## 19. Known Limitations

1. **In-process background worker**: `IngestionWorker` runs inside the API Node.js process polling PostgreSQL (`FOR UPDATE SKIP LOCKED`). While safe against duplicate processing and suitable for single/few instances, very large multi-hundred-page PDF bursts share CPU/event-loop resources with HTTP requests until extracted to a dedicated worker process or Redis/BullMQ queue.
2. **Scanned PDF OCR**: When `OCR_PROVIDER=none` (default), scanned image-only pages are detected and reported explicitly (`ocrStatus: UNSUPPORTED_SCANNED_PAGES`, `unsupportedPages`), and 100%-scanned PDFs fail cleanly rather than silently succeeding with empty text. Adding a Tesseract/vision OCR adapter is left as an explicit extension point.
3. **DOCX pagination**: Because `.docx` files do not encode fixed rendered page breaks without a layout engine like LibreOffice, DOCX content is partitioned into deterministic ~3,200-character virtual sections for citation navigation.
4. **Fixed vector column dimension (`vector(1536)`)**: Switching to an embedding model with a larger native dimension (> 1536) requires updating the `vector(...)` column and HNSW index via a new SQL migration.
5. **Simulated token streaming**: `POST /api/conversations/:id/messages/stream` executes full JSON schema parsing and `validateCitationsAgainstChunks` **before** emitting text deltas so ungrounded or fabricated citations are never streamed to the UI.

---

## 20. Architectural Trade-offs

- **PostgreSQL `ingestion_jobs` queue vs. Redis/BullMQ**: Choosing PostgreSQL (`FOR UPDATE SKIP LOCKED`) eliminates an external Redis dependency and enables atomic job creation inside the same DB transaction as `DocumentVersion` creation, at the cost of polling latency (`INGESTION_POLL_INTERVAL_MS`) and shared DB connections.
- **Post-validation streaming vs. raw token pass-through**: Streaming raw unvalidated LLM JSON tokens directly to the browser risks displaying fabricated citations or injection leakage before validation can reject them. Validating first and streaming the verified output prioritizes accuracy and citation safety over sub-second first-token latency.
- **Hybrid semantic + lexical SQL vs. pure vector search**: Pure cosine similarity misses exact identifiers (SKU codes, clause numbers, SLA acronyms). Combining pgvector `<=>` distance with `ts_rank_cd` in one parameterized SQL query preserves exact-term recall without introducing a separate search cluster like Elasticsearch.
- **Transaction-local RLS (`set_config(..., true)`)**: Using transaction-local settings ensures full compatibility with Neon's PgBouncer connection pooling while providing PostgreSQL-enforced tenant isolation as defense in depth.

---

## 21. Biggest Product and Engineering Risks

1. **Embedding model drift**: Changing `EMBEDDING_PROVIDER` or `EMBEDDING_MODEL` after documents are indexed produces incompatible vector spaces between stored chunks and new queries. Mitigation: re-embed active versions via a migration job whenever the embedding model changes.
2. **Complex PDF layouts**: Multi-column academic papers or scanned tables with irregular spacing can degrade heuristic column clustering in `pdfjs-dist`. Mitigation: retain extracted page previews alongside the PDF canvas viewer so users can always verify raw extracted text.
3. **Provider rate limits & latency**: Large batch uploads can hit upstream embedding 429 limits. Mitigation: bounded `EMBEDDING_CONCURRENCY`, request timeouts, and exponential backoff retries are enforced in `embedding.service.ts`.
4. **Role privilege misconfiguration on Neon**: Connecting to PostgreSQL as a `SUPERUSER` disables PostgreSQL Row-Level Security enforcement even with `FORCE ROW LEVEL SECURITY`. Mitigation: always verify the runtime DB role is `NOSUPERUSER` in production and keep explicit `userId` predicates on every query.

---

## 22. AI Assistant Mistakes Discovered & Corrected

1. **Strict AND lexical query (`plainto_tsquery`) causing false abstentions on multi-clause questions**:
   - **What went wrong**: In the initial implementation of `RetrievalService`, the hybrid SQL query used PostgreSQL `plainto_tsquery('english', query)`, which implicitly joins every non-stopword query term with `&` (logical AND), paired with a `0.32` minimum hybrid relevance threshold.
   - **How it was discovered**: Running the Vitest integration suite (`viraldocs.integration.test.ts`) immediately caught two test failures where genuine multi-clause questions (e.g., *"What is the enterprise refund window and Severity 1 escalation SLA?"*) returned `abstained: true` because single-word dilution and strict AND matching drove combined scores below `0.32`.
   - **How it was corrected**: Replaced `plainto_tsquery` with `buildSafeLexicalTsQuery`, which sanitizes alphanumeric tokens, strips stopwords, and constructs a safe `|` (OR) `to_tsquery('english', ...)` expression, and calibrated `RAG_MIN_RELEVANCE_SCORE` to `0.22` while verifying that unrelated out-of-domain queries still cleanly abstain.

2. **PGlite `pgvector` package subpath change (`@electric-sql/pglite/vector`)**:
   - **What went wrong**: The initial embedded PostgreSQL setup imported `{ vector } from '@electric-sql/pglite/vector'`, assuming the legacy PGlite `contrib` export layout.
   - **How it was discovered**: Executing the migration smoke check (`npx tsx ...`) threw `ERR_PACKAGE_PATH_NOT_EXPORTED`. Inspecting `node_modules/@electric-sql/pglite/package.json` and querying the npm registry revealed that PGlite `0.6.3` moved pgvector into a dedicated package (`@electric-sql/pglite-pgvector`).
   - **How it was corrected**: Installed `@electric-sql/pglite-pgvector` and updated `apps/api/src/db/embedded-pg.ts` to import `{ vector } from '@electric-sql/pglite-pgvector'`, allowing the exact production SQL migration (`0001_init/migration.sql`) to execute unmodified in automated tests.
