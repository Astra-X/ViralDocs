# ViralDocs REST API Reference

Base URL (local): `http://localhost:4000`

All `/api/*` endpoints (except `/api/auth/register`, `/api/auth/login`, `/api/auth/csrf`, and `/health`) require the HttpOnly `viraldocs_token` session cookie.
All state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) on authenticated routes require the `X-CSRF-Token` header matching the `viraldocs_csrf` cookie.

## Health
- `GET /health` — Verifies database connectivity and reports active storage, embedding, and LLM providers.

## Authentication (`/api/auth`)
- `GET /api/auth/csrf` — Issues/returns CSRF token cookie and JSON `{ csrfToken }`.
- `POST /api/auth/register` — `{ email, name, password }` → `201 { user, csrfToken }`.
- `POST /api/auth/login` — `{ email, password }` → `200 { user, csrfToken }`.
- `POST /api/auth/logout` — Clears auth and CSRF cookies → `200 { ok: true }`.
- `GET /api/auth/me` — Returns current authenticated user + `{ csrfToken }`.
- `PATCH /api/auth/password` — `{ currentPassword, newPassword }` → `200 { ok: true }`.
- `DELETE /api/auth/account` — `{ password }` → Permanently deletes user, files, and DB records.

## Documents (`/api/documents`)
- `GET /api/documents/stats` — Dashboard metrics (`totalDocuments`, `readyDocuments`, `processingDocuments`, `failedDocuments`, `totalChunks`, `totalConversations`, `totalMessages`).
- `GET /api/documents?page=1&pageSize=20&search=...&status=...` — Paginated document list.
- `POST /api/documents` — `multipart/form-data` (`file`, optional `title`) → `201 { document }`.
- `GET /api/documents/:id` — Full document metadata and version history (`DocumentDetailDTO`).
- `PATCH /api/documents/:id` — `{ title }` → Renames document.
- `POST /api/documents/:id/replace` — `multipart/form-data` (`file`) → Uploads a new inactive version and queues ingestion.
- `POST /api/documents/:id/versions/:versionId/retry` — Re-queues a `FAILED` version.
- `GET /api/documents/:id/file?versionId=...&download=true|false` — Streams original PDF/DOCX privately with `X-Content-Type-Options: nosniff`.
- `GET /api/documents/:id/pages?versionId=...` — Returns extracted page chunks and table blocks for viewer inspection.
- `DELETE /api/documents/all` — Permanently deletes all documents for the authenticated user.
- `DELETE /api/documents/:id` — Authorized, idempotent permanent deletion across storage and database.

## Conversations & RAG Chat (`/api/conversations`)
- `GET /api/conversations?page=1&pageSize=30` — Paginated conversation list.
- `POST /api/conversations` — `{ title?, documentIds? }` → Creates a conversation scoped to all active documents or specific owned `documentIds`.
- `GET /api/conversations/:id` — Conversation detail with ordered messages and validated citations.
- `PATCH /api/conversations/:id` — `{ title?, documentIds? }` → Updates conversation title or document scope.
- `DELETE /api/conversations/:id` — Permanently deletes conversation and messages.
- `POST /api/conversations/:id/messages` — `{ content, documentIds? }` → Synchronous grounded RAG response `{ userMessage, assistantMessage, conversationTitle }`.
- `POST /api/conversations/:id/messages/stream` — Server-Sent Events (`status`, `user_message`, `delta`, `done`, `error`) streaming grounded RAG response.
