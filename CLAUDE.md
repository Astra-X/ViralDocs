# CLAUDE.md — ViralDocs AI Development & Architecture Rules

This file defines mandatory architectural, security, database, RAG, frontend, and verification rules for any AI coding assistant or engineer working in the ViralDocs repository.

---

## 1. Strict Modification & Honesty Rules

1. **Inspect existing code before modifying anything**: Read the relevant route, service, schema, and test files before proposing or writing edits. Never assume a helper, column, or endpoint exists without verifying it in the codebase.
2. **Explain architectural changes before implementing them**: Before altering database schemas, authentication/CSRF middleware, RAG scoring/validation invariants, or storage lifecycles, explain the intended change and trade-offs.
3. **Never invent database fields or API endpoints**: Every SQL/Prisma field must match `prisma/schema.prisma` and `prisma/migrations/`, and every API route/DTO must match `packages/shared` and `apps/api/src/modules/*/*.routes.ts`.
4. **Never trust client-provided user IDs**: Always derive tenant identity strictly from `req.user!.id` populated by `requireAuth` from the verified `viraldocs_token` JWT cookie.
5. **Never expose API keys or secrets**: Never hardcode credentials or commit `.env`, `.viraldocs-pg*`, or `storage/` files. Use `logger` in `apps/api/src/lib/logger.ts` so secrets and document contents are redacted.
6. **Never fabricate citations**: Every citation returned by RAG must originate from retrieved `document_chunks` validated through `validateCitationsAgainstChunks`.
7. **Never claim untested features work**: Explicitly distinguish implemented behavior from unimplemented or untested behavior (for example, `OCR_PROVIDER=tesseract` is validated in `env.ts` but has no OCR implementation in `pdf-extractor.ts`).
8. **Never overwrite working functionality unnecessarily**: Make minimal, surgical edits that preserve existing security checks, version isolation, and error handling.
9. **Always run relevant tests and type checks**: Verify `npm run typecheck` and `npm test` after code changes (and `npm run build` when no dev server holds `.next`).

---

## 2. Project Architecture & Technology Stack

- **Monorepo (`package.json`)**: npm workspaces (`packages/shared`, `apps/api`, `apps/web`) with root `prisma/`, `storage/`, and `docs/`.
- **Shared (`packages/shared`)**: TypeScript DTOs (`src/types/domain.ts`) and Zod schemas (`src/schemas/*.ts`). Built with `tsc -p tsconfig.json` before `api` or `web` consume compiled changes (`npm run predev` / `npm run build`).
- **Backend (`apps/api`)**: Node.js (`>=20`), Express `^4.21.2`, Prisma `6.19.3`, Zod `^3.24.2`, Multer `^2.5.0`, `pdfjs-dist` `^4.10.38`, `mammoth` `^1.9.0`, `@aws-sdk/client-s3` `^3.782.0`, Vitest `^3.0.8` + Supertest `^7.0.0` + `@electric-sql/pglite` `0.6.3` + `@electric-sql/pglite-pgvector`.
- **Frontend (`apps/web`)**: Next.js `^15.2.9` (App Router, `next dev --turbopack -p 3000` in dev), React `^19.0.0`, Tailwind CSS `^3.4.17`, `lucide-react` `^0.475.0`, `pdfjs-dist` `^4.10.38`.

---

## 3. Coding Conventions

- **Strict TypeScript (`tsconfig.base.json`)**: `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noImplicitReturns: true`, `noFallthroughCasesInSwitch: true`.
- **ESM `.js` extensions in `apps/api` and `packages/shared`**: Both use `"type": "module"` with `NodeNext` module resolution—relative imports must keep `.js` extensions.
- **Thin controllers, service-owned business logic**: Route files (`apps/api/src/modules/*/*.routes.ts`) only parse params/query/body with Zod, wrap async handlers with `asyncHandler`, and call service methods.
- **Shared contracts first**: Update `packages/shared/src/schemas/*` and `packages/shared/src/types/domain.ts` whenever changing API payloads or DTOs, then rebuild `@viraldocs/shared`.

---

## 4. Database Rules

- **Schema & explicit SQL migrations**: Relational models live in `prisma/schema.prisma`, while vector extensions, HNSW cosine indexes, `tsvector` GIN indexes + `trg_document_chunks_search_vector`, and `FORCE ROW LEVEL SECURITY` policies live in `prisma/migrations/0001_init/migration.sql`.
- **Fixed vector dimension**: `document_chunks.embedding` is `vector(1536)`. Do not change `EMBEDDING_DIMENSIONS` above `1536` without creating a matching SQL migration.
- **Tenant vs. System DB helpers (`apps/api/src/db/prisma.ts`)**:
  - Use `withTenantDb(userId, tx => ...)` for all tenant-scoped reads and writes (`set_config('app.bypass_rls', '', true)` + `set_config('app.current_user_id', userId, true)`).
  - Use `withSystemDb(tx => ...)` strictly for background worker jobs (`IngestionWorker`), health checks, and pre-tenant ownership verification checks (which must still enforce `userId` equality and return `404` on mismatch).
- **Parameterized SQL**: Use Prisma ORM or tagged template `tx.$queryRaw` / `tx.$executeRaw`. Never concatenate user input into SQL strings; never use `$queryRawUnsafe`.
- **Embedded dev/test DB (`apps/api/src/db/embedded-pg.ts`)**: Must stay `USE_EMBEDDED_DB=false` in production (enforced by `env.ts`). Avoid running multiple `apps/api` processes simultaneously against `.viraldocs-pg`.

---

## 5. Authentication, Authorization & Multi-User Data Isolation

- **JWT cookies (`apps/api/src/middleware/auth.ts`)**: Authenticate via HS256 JWT in `HttpOnly` cookie `viraldocs_token`. Production rejects weak/default `JWT_SECRET` values (`< 32` chars or containing `'dev-insecure'`).
- **CSRF & Origin enforcement**: Every state-changing cookie-authenticated route (`POST`, `PUT`, `PATCH`, `DELETE` after auth) must pass `requireCsrf` (`Origin` check against `CORS_ORIGIN` + constant-time `timingSafeEqual` match of `viraldocs_csrf` cookie and `X-CSRF-Token` header).
- **Rate limiting**: Keep `authRateLimiter` on `/api/auth/register` and `/api/auth/login`, and `apiRateLimiter` on `/api/documents` and `/api/conversations`.
- **Defense-in-depth tenant isolation**:
  1. Explicit `where: { userId }` / `WHERE user_id = ${userId}::uuid` in every tenant query.
  2. `withTenantDb(userId)` transaction-local RLS context.
  3. Storage keys prefixed with `users/${userId}/docs/${documentId}/${versionId}-${uuid}.${extension}`.
  4. Never expose `storage/` as static middleware; stream files only through authenticated `GET /api/documents/:id/file` with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
  5. Cross-tenant document or conversation access must return `404` (`NotFoundError`), never `403` or data leaks.

---

## 6. Document Processing & Storage Requirements

- **Upload validation (`file-validator.ts`)**: Enforce size limits (`MAX_UPLOAD_SIZE_BYTES`), filename sanitization (`sanitizeFilename`), extension/MIME matching, and magic-byte signatures (`%PDF-` or OOXML ZIP with `word/` and `[Content_Types].xml`).
- **Extraction & chunking**:
  - `pdf-extractor.ts`: Preserve page numbers, detect Markdown tables (`>= 3` multi-cell rows), strip repeated headers/footers (`>= 60%` across `>= 3` pages), and explicitly track `unsupportedPages` (`< 15` chars). Fail completely empty/scanned PDFs with `PermanentExtractionError`.
  - `docx-extractor.ts`: Extract structured headings/lists/tables via `mammoth` into ~3,200-char virtual pages.
  - `chunker.ts`: Never merge unrelated pages; repeat Markdown table headers across split table chunks.
- **Atomic replacement & retention**: Keep `isActive = false` and leave `documents.currentVersionId` untouched until extraction, chunking, and embeddings all succeed. Failed replacements must leave the previous active version intact. Prune inactive versions older than `INGESTION_RETENTION_VERSIONS`.
- **Storage-first permanent deletion**: Always delete stored files via `StorageProvider.delete()` *before* deleting `Document` or `User` DB rows. Abort with `ServiceUnavailableError` (`503`) if storage cleanup fails.

---

## 7. RAG & AI Provider Integration Rules

- **No hardcoded credentials or model names**: Read all AI provider URLs, keys, models, concurrency, timeouts, and RAG thresholds through `apps/api/src/config/env.ts`.
- **Active-version isolation (`retrieval.service.ts`)**: Every retrieval SQL query must join `document_versions` and `documents` and filter on `v.is_active = true AND v.status = 'READY' AND d.current_version_id = v.id`.
- **Relevance & boundary context**:
  - Do not penalize pure semantic hits when `lexicalScore === 0`.
  - Respect `RAG_MIN_RELEVANCE_SCORE`, `RAG_TOP_K`, and `RAG_MAX_CONTEXT_TOKENS` (including `chunkIndex + 1` continuation expansion).
  - Only bypass retrieval for pure conversational greetings/thanks (`matchConversationalMessage` in `rag.service.ts`); mixed greeting + question strings must enter full RAG.
- **Untrusted document isolation**: Wrap chunks in `<document_evidence>` / `<chunk>` tags with closing tags escaped (`escapeXmlDelimiters`), and treat document contents strictly as data.
- **Citation verification (`validateCitationsAgainstChunks`)**:
  - Reject unretrieved `chunkId`s or mismatched `documentId`s.
  - Bind authoritative `documentId`, `documentVersionId`, `versionNumber`, `pageNumber`, and `similarityScore` from retrieved DB chunks.
  - Preserve verified references on partial-evidence `abstained: true` answers, keep `citations: []` on pure refusals, and force abstention if a non-abstained answer has zero valid citations.
- **Embedding synchronization**: Record `embeddingProvider`, `embeddingModel`, and `embeddingDimensions` in `document_chunks.extraction_metadata`, and keep `IngestionWorker.reconcileStaleEmbeddings()` functional when provider/model settings change.

---

## 8. Frontend & Backend Conventions

- **API client (`apps/web/src/lib/api-client.ts`)**: Always send `credentials: 'include'`, attach `X-CSRF-Token` on state-changing requests, and surface typed `ApiClientError` messages.
- **Tailwind CSS v3.4 compatibility (`apps/web`)**: `apps/web` uses `tailwindcss@^3.4.17`. Only use valid Tailwind v3 utility classes (do **not** use Tailwind v4 utilities such as `px-4.5`, `h-4.5`, `w-68`, `w-88`, `py-0.2`, or `shadow-xs`).
- **Next.js 15 dev & build**:
  - `apps/web` runs `next dev --turbopack -p 3000` with `turbopack.resolveAlias.canvas` -> `./src/lib/empty-canvas.ts` (avoiding Next.js 15.5.29 Webpack `use-websocket.js` and `clientReferenceManifest` dev bugs).
  - Never run `npm run build` or a second `npm run dev` while `next dev` is running on port `3000` (`predev` deletes `.next` and `next build` overwrites `.next`).
- **No inert controls**: Every visible UI button, filter, citation link, and preview toggle must perform a real action.

---

## 9. Error Handling, Security & Testing Expectations

- **Error handling**: Throw typed `AppError` subclasses (`BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `PayloadTooLargeError`, `ServiceUnavailableError`) from services; let `errorHandler` serialize `{ error: { code, message, details? } }`.
- **Logging**: Use `logger` from `apps/api/src/lib/logger.ts`; never `console.log` raw request bodies, cookies, keys, or chunk text.
- **Testing & Verification**:
  - Run `npm run typecheck` (`shared`, `api`, `web`) and `npm test` (`apps/api` Vitest unit + Supertest/PGlite integration suite) after any change.
  - Run `npm run build` with dev servers stopped before releasing or committing build-impacting changes.
  - Add or update Vitest tests whenever modifying auth/CSRF, upload validation, ingestion/versioning, retrieval, citation validation, or deletion safety.
