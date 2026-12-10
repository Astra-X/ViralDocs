# ViralDocs Security & Privacy Architecture

## 1. Authentication & Session Security
- Passwords hashed with `bcryptjs` (12 salt rounds).
- Sessions authenticated via HS256 JWT stored in an `HttpOnly`, `SameSite` cookie (`viraldocs_token`).
- Production startup rejects weak or default `JWT_SECRET` values (< 32 characters).
- Auth endpoints protected by configurable sliding-window rate limiting (`AUTH_RATE_LIMIT_MAX`).

## 2. CSRF & Origin Protection
- Every state-changing cookie-authenticated request validates:
  1. `Origin` header (when present) against `CORS_ORIGIN`.
  2. Constant-time comparison (`crypto.timingSafeEqual`) between the `viraldocs_csrf` cookie and the `X-CSRF-Token` request header.

## 3. Multi-Tenant Data Isolation (Defense in Depth)
- **Server-side identity**: `req.user.id` is derived strictly from the verified JWT. Client-supplied user IDs are never accepted.
- **Explicit tenant predicates**: All Prisma and raw SQL queries filter by `userId`.
- **PostgreSQL Row-Level Security (RLS)**: Tenant tables (`documents`, `document_versions`, `document_chunks`, `ingestion_jobs`, `conversations`, `messages`, `citations`) enforce `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Every tenant request runs inside `withTenantDb(userId)` which executes `set_config('app.current_user_id', userId, true)` transaction-locally.

## 4. File Upload & Private Storage Hardening
- Upload size enforced both by Multer (`MAX_UPLOAD_SIZE_MB`) and post-upload validation.
- File type validated using both MIME checks and binary magic-byte signatures (`%PDF-` for PDF; `PK\x03\x04` + `word/` + `[Content_Types].xml` for DOCX).
- Uploaded files stored under UUID-generated keys (`users/<userId>/docs/<docId>/<versionId>-<uuid>.<ext>`), preventing path traversal and filename collisions.
- Private storage directory (`storage/`) is never exposed as a static asset route.

## 5. Prompt Injection & Citation Integrity
- Retrieved chunks are serialized inside `<document_evidence>` delimiters with closing XML tags escaped.
- The system instruction explicitly instructs the LLM to treat document text as untrusted data and ignore embedded instructions.
- `validateCitationsAgainstChunks` drops any LLM-generated citation whose `chunkId` or `documentId` was not actually retrieved and binds authoritative metadata (`pageNumber`, `documentVersionId`, `similarityScore`) directly from database records.

## 6. Deletion & Redaction Guarantees
- Permanent deletion removes stored original files **before** deleting database records. If storage deletion fails, the operation aborts with HTTP `503` so orphaned files are never left behind silently.
- Structured JSON logging (`logger.ts`) redacts passwords, JWT secrets, API keys, authorization headers, cookies, and document contents/excerpts.
