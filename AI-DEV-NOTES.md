# AI-DEV-NOTES.md — AI-Assisted Development Record

This document records the observable AI-assisted engineering workflow, tooling, prompt specifications, review controls, and real AI-introduced defects found in the **ViralDocs** repository.

> **Scope & Accuracy Note:** Facts below are derived directly from files and Git history in this repository (`prompt.md`, `CLAUDE.md`, `package.json`, `apps/`, `packages/`, `prisma/`, `.env.example`, and commits `5275402` through `579fac1`). Items that depend on external developer choices not committed to Git (such as which specific AI IDE/coding agent generated the initial `5275402` commit) are explicitly flagged for owner confirmation at the end of this file.

---

## 1. Identifiable AI Tools, Providers & Config in This Repository

### 1.1 Development Instruction & Specification Artifacts
| Artifact | Location | Purpose in AI Workflow |
| :--- | :--- | :--- |
| Master Prompt Specification | [`prompt.md`](prompt.md) | 687-line, 18-phase product, security, database, RAG, ingestion, UI, and testing specification used to drive end-to-end implementation. |
| AI Engineering Rules | [`CLAUDE.md`](CLAUDE.md) | Persistent repository instructions governing TypeScript conventions, tenant isolation (`withTenantDb`), RAG grounding invariants, and verification commands. |
| Cursor Rules | *(Not present)* | Neither `.cursor` nor `.cursorrules` exists in the workspace root; project rules were consolidated into `CLAUDE.md` and `prompt.md`. |
| Technical Docs | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/API.md`](docs/API.md), [`docs/SECURITY.md`](docs/SECURITY.md) | Supporting architecture, API, and threat-model reference documents created alongside the initial scaffold. |

> **[Needs Owner Confirmation]:** Commit `5275402` includes `CLAUDE.md` and `prompt.md`, which points toward Claude Code / Anthropic-style project instructions alongside multi-agent Antigravity debugging/documentation sessions in later iterations. No tool-specific IDE config (e.g., `.cursorrules`, `.github/copilot-instructions.md`) is committed, so confirm the exact coding assistant(s) you used during initial scaffolding if reporting this for an engineering review.

### 1.2 Runtime AI Model Providers Configured in Code
Configured via `EMBEDDING_PROVIDER` and `LLM_PROVIDER` (plus `EMBEDDING_BASE_URL` / `LLM_BASE_URL`, `EMBEDDING_MODEL` / `LLM_MODEL`, and `EMBEDDING_DIMENSIONS`) in `apps/api/src/config/env.ts` and `.env.example`:
- **OpenRouter via `openai-compatible` adapter** (`apps/api/src/modules/ai/embedding.service.ts`, `llm.service.ts`):
  - Configured with `EMBEDDING_BASE_URL=https://openrouter.ai/api/v1` and `LLM_BASE_URL=https://openrouter.ai/api/v1`.
  - Explicitly adapted in commit `17b60c4` for `nvidia/nemotron-3.5-embed-1b:free` and `nvidia/nemotron-3.5-super-vl:free`.
- **OpenAI (`openai`)**: Standard embeddings and chat completions (`text-embedding-3-small`, `gpt-4o-mini` defaults in `env.ts`).
- **Google Gemini (`gemini`)**: `text-embedding-004` (padded/truncated or dimensioned) and `gemini-2.0-flash` defaults in `env.ts`.
- **Anthropic (`anthropic`)**: LLM chat completions (`claude-3-5-sonnet-latest` default in `env.ts`; throws `BAD_REQUEST` if selected as an embedding provider since Anthropic does not expose an embeddings endpoint).
- **Deterministic Offline Mock (`mock`)**: `DeterministicMockEmbeddingProvider` (unit-normalized pseudo-vectors) and `GroundedMockLLMProvider` (extractive evidence synthesis + deterministic abstention) used in `apps/api/src/test/` and offline development.

---

## 2. How AI Was Used During Development

From the Git commit sequence (`git log --stat`), AI-assisted development progressed across distinct phases:

1. **Specification-First Full-Stack Generation (`5275402`)**
   - `prompt.md` defined all architectural layers upfront (monorepo workspaces, Prisma + pgvector + RLS schema, dual-token/CSRF auth, `pdfjs-dist` & `mammoth` extractors, hybrid vector + `tsvector` retrieval, grounded citation schema, Next.js App Router UI, and Vitest integration harness).
   - AI generated the initial 86-file implementation cleanly partitioned into `packages/shared`, `apps/api`, `apps/web`, and `prisma/`.
2. **Provider Adaptation & Live Model Integration (`17b60c4`)**
   - Adapted the `openai-compatible` provider to support OpenRouter's `nvidia/nemotron-3.5-embed-1b:free` and `nvidia/nemotron-3.5-super-vl:free` models, fixing embedding dimension alignment and structured JSON output behavior.
3. **Runtime Debugging & Next.js Dev Stabilization (`8ec9dc7`, `6abedc0`)**
   - Diagnosed stale `.next` webpack chunk errors (`Cannot read properties of undefined (reading 'call')` in `use-websocket.js`) and unauthenticated `401` fetches on auth routes, adding `predev` cache clearing and auth-fetch guards.
4. **RAG Accuracy Tuning, Citation UX & Portal Redesign (`d29f725`)**
   - Diagnosed real-world failure modes (partial evidence stripping citations, split tables across PDF page breaks, and invalid Tailwind v3.4 utility classes) and redesigned the multi-page portal + `/chat` split-pane Source Verification drawer.
5. **Documentation Alignment (`579fac1` and current docs pass)**
   - Synced architecture diagrams, engineering rules (`CLAUDE.md`), and factual implementation status against the codebase.

---

## 3. Main Development Prompt & Coding Rules

### 3.1 Main Development Prompt (`prompt.md`)
The core driver in [`prompt.md`](prompt.md) was structured as a phased production build specification emphasizing strict invariants rather than generic "build a RAG app" instructions:
- **System Goal:** Private multi-tenant document intelligence platform supporting PDF/DOCX/TXT/Markdown, versioned re-indexing, strict tenant isolation, hybrid search, and verifiable page-level citations.
- **Explicit Grounding Policy:** Mandatory abstention when supporting evidence is insufficient (`Insufficient evidence — abstained instead of guessing`) and strict prohibition against unverified or hallucinated page numbers/citations.
- **Database Isolation Policy:** PostgreSQL `pgvector` (`vector(1536)`), `tsvector` GIN indexing, and `FORCE ROW LEVEL SECURITY` scoped by `SET LOCAL app.current_user_id`.
- **Execution Discipline:** Explicit acceptance checks (`npm run typecheck`, `npm test`, security negative tests for cross-tenant IDOR, MIME spoofing, and prompt injection).

### 3.2 Coding Instructions & Rules (`CLAUDE.md`)
Key persistent rules enforced via [`CLAUDE.md`](CLAUDE.md):
- NodeNext ESM imports in backend workspaces (`.js` extension on relative TypeScript imports).
- Strict TypeScript across all packages (`strict: true`, `noUncheckedIndexedAccess: true` in `tsconfig.base.json`).
- All tenant-owned queries must run inside `withTenantDb(userId, ...)` — never trust client-supplied `userId` in request payloads or query parameters.
- Delete external storage objects (`StorageProvider.deleteObject`) **before** deleting database metadata so failed storage deletes never orphan files permanently.
- Server-side `citation-validator.ts` must verify every cited `chunkId` and `pageNumber` against the actual retrieved chunk set (`retrievedChunks`) before saving or returning an answer.

---

## 4. AI-Generated Code Review & Human Verification Process

### 4.1 Automated & Code Review Gates
| Gate | Command / Mechanism | What It Catches | What It Misses |
| :--- | :--- | :--- | :--- |
| Static Type Safety | `npm run typecheck` | Contract drift across `@viraldocs/shared`, `apps/api`, and `apps/web` (e.g., Next.js `Metadata` keys, Zod schema mismatches). | Runtime CSS validity, Tailwind class existence, SQL RLS execution under non-superuser roles. |
| API & RAG Integration Tests | `npm test` (Vitest + PGlite + Supertest) | Cross-user isolation via app filters, prompt-injection text handling, citation hallucination filtering, invalid MIME rejection, partial abstention citation preservation. | Live OpenRouter/OpenAI/Gemini/Anthropic network behavior, SSE `/chat/stream` rendering, `S3StorageProvider`, and frontend React UI tests. |
| Code Audit | Manual / AI diff inspection | Tailwind v3 vs v4 utility mismatches, hidden `any` casts, unhandled error paths, missing auth guards. | Visual layout spacing bugs until rendered in a browser. |

### 4.2 Human Verification Workflow
1. **Live Stack Boot (`npm run dev`):** Verified PGlite initialization (or Postgres connection), backend API port `:4000`, and Next.js Turbopack UI on port `:3000`.
2. **Browser Console & Network Inspection:** Caught `ERR_CONNECTION_REFUSED`, Webpack `Cannot read properties of undefined (reading 'call')` runtime errors, and unexpected `401` bursts on `/login` and `/register`.
3. **Adversarial & Edge-Case Questioning in `/chat`:**
   - Tested unanswerable queries (`what was the company revenue in 2025`) to verify strict abstention.
   - Tested partial-coverage and table-heavy queries (`what are the payments`) to inspect whether extracted facts matched actual PDF pages and whether the Source Verification panel displayed supporting chunks.

---

## 5. Real AI Mistakes Found in This Codebase & How They Were Caught

All examples below are **verified directly from this repository's Git commits (`5275402`, `17b60c4`, `8ec9dc7`, `d29f725`) and live debugging history**.

### Case Study 1 (Primary): Over-Penalized Vector Search + Stripped Partial Citations (`5275402` → fixed in `d29f725`)

#### What the AI Got Wrong
In the initial RAG pipeline (`5275402`), three interacting mistakes degraded real-world document answers:
1. **Harsh Hybrid Scoring Penalty in `RetrievalService` (`apps/api/src/modules/rag/retrieval.service.ts`):** When a chunk matched semantically via pgvector (`vectorScore`) but had no exact lexical `tsvector` keyword hit (`lexicalScore === 0`), the initial hybrid ranker applied a **0.75x penalty** (a 25% score drop) and required a high combined threshold. Natural-language questions that paraphrased terms in the PDF were suppressed below abstention thresholds.
2. **All-or-Nothing Citation Stripping in `citation-validator.ts` (`apps/api/src/modules/rag/citation-validator.ts`):** Whenever `abstained === true` in the structured LLM response, the validator discarded **all** citations (`citations: []`), even when the model gave a *partial abstention* citing real partial evidence from a chunk (for example: *"The evidence only shows Installment 1 – Pre-Production: ₹ 20,871... Installment 2 details are missing"*).
3. **Missing Cross-Page Continuation in PDF Ingestion (`pdf-extractor.ts` / `ingestion.worker.ts`):** Lists or pricing tables spanning two consecutive PDF pages were chunked strictly per single page without bridging adjacent page context, cutting off "Includes:" bullet lists mid-table.

#### Why It Was Incorrect
- For user queries that legitimately match *half* of an answer in the uploaded PDF (and honestly abstain on the missing half), stripping citations hides the exact page where the user can verify the partial facts.
- A 25% multiplicative penalty on vector-only hits defeats the primary purpose of dense embeddings (semantic recall when exact keywords differ).

#### How It Was Identified
- **Human live testing in `/chat`:** Asking `"what are the payments"` against a scoped PDF returned a helpful partial answer (`Installment 1 – Pre-Production: ₹ 20,871... the remainder of Installment 1's inclusions are missing`), yet the right-hand **SOURCE VERIFICATION** panel rendered empty (`Verified source citations for the selected answer will appear here...`) because `abstained: true` wiped `citations`.
- Inspecting `retrieval.service.ts` and `citation-validator.ts` alongside the test screenshot revealed both the citation-clearing branch and the 25% vector-only penalty.

#### How It Was Corrected (`d29f725`)
- Updated **`citation-validator.ts`** so validated citations (`chunkId` + verified `pageNumber` in `retrievedChunks`) are **preserved on partial abstentions** when the retrieved evidence supports part of the answer, while still clearing citations for full `"no relevant evidence"` abstentions.
- Updated **`retrieval.service.ts`** and chunking/page handling to soften/remove the harsh vector-only penalty and preserve page-boundary context for multi-page blocks.
- Added regression coverage in **`apps/api/src/test/unit-edge-cases.test.ts`** verifying partial abstention preserves valid citations while fabricated citations remain rejected.

---

### Case Study 2: OpenRouter `nvidia/nemotron-3.5-embed-1b:free` Dimension Mismatch (`5275402` → fixed in `17b60c4`)

#### What the AI Got Wrong
- `prisma/schema.prisma` hardcodes `DocumentChunk.embedding` as `vector(1536)` (pgvector HNSW limit & OpenAI default).
- In `5275402`, `OpenAICompatibleEmbeddingProvider` in `apps/api/src/modules/ai/embedding.service.ts` sent embedding requests to OpenRouter without handling models whose native dimension exceeds `1536` (such as `nvidia/nemotron-3.5-embed-1b:free`, which produces 2048-d vectors unless configured/normalized to `1536`).

#### How It Was Identified & Fixed
- Caught when configuring `.env` for OpenRouter (`EMBEDDING_PROVIDER=openai-compatible` / `LLM_PROVIDER=openai-compatible`).
- Fixed in commit **`17b60c4`**: updated `embedding.service.ts`, `llm.service.ts`, and `env.ts` (`EMBEDDING_DIMENSIONS` configuration and OpenRouter model dimension handling).

---

### Case Study 3: AI Emitted Tailwind v4 Classes in a Tailwind v3.4 Codebase (`d29f725`)

#### What the AI Got Wrong
- `apps/web/package.json` uses `tailwindcss ^3.4.17`. During the portal UI redesign, AI-generated JSX across `apps/web/src/components/` and `apps/web/src/app/` used Tailwind v4-style spacing/size/shadow utilities that do **not** exist in Tailwind CSS v3.4 default config: `px-4.5`, `h-4.5`, `w-68`, `w-88`, `py-0.2`, and `shadow-xs`.
- Because TypeScript (`npm run typecheck`) does not validate CSS utility strings, the build succeeded cleanly while buttons, panels, and shadows silently rendered with zero styling for those classes.

#### How It Was Identified & Fixed
- Caught by scanning generated JSX class lists against Tailwind v3.4 tokens and inspecting rendered spacing/widths in the browser.
- Fixed in **`d29f725`** by replacing invalid utilities with standard Tailwind v3.4 classes (`px-4`, `h-4`, `w-64`/`w-72`/`w-80`, `py-0.5`, `shadow-sm`).

---

## 6. Key Lessons Learned

1. **Test partial-success states, not only happy paths and hard failures:** Automated unit tests originally tested "full grounded answer has citations" and "complete miss has `[]` citations", missing the middle state (*partial evidence with partial abstention*).
2. **TypeScript cannot catch CSS or external schema drift:** Invalid Tailwind classes (`w-68`, `shadow-xs`) and OpenRouter vector dimensions (`2048` vs `vector(1536)`) passed `tsc` cleanly; both required runtime execution against real providers and a real browser DOM.
3. **Never rely on superuser test DBs alone to prove RLS:** Vitest + PGlite proves application-layer ownership scoping (`withTenantDb` + `WHERE userId = ...`), whereas PostgreSQL `FORCE ROW LEVEL SECURITY` only enforces isolation when the production database role lacks `SUPERUSER` and `BYPASSRLS`.
4. **Clearing build caches prevents false-positive code bugs:** Next.js 15's `.next` webpack cache caused misleading `Cannot read properties of undefined (reading 'call')` errors until cleared via `predev`.

---

## 7. Items Requiring Owner Confirmation

- **Primary AI Coding Tool(s) for Initial Build (`5275402`):** Confirm which exact AI assistant/IDE (e.g., Claude Code, Cursor, Antigravity, etc.) authored commit `5275402` if you need that named explicitly for an evaluation rubric.
- **Original Human Prompt Tweaks:** Confirm whether any verbal/chat prompts outside [`prompt.md`](prompt.md) (aside from the follow-up requests in chat for partial citations, portal UI redesign, and right-hand reference preview) should be summarized here.
