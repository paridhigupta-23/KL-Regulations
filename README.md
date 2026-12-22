# KLH Companion — Academic Rules Assistant (RAG Portal)

A citation-grounded Retrieval-Augmented Generation (RAG) web portal built for **GENesis AI 1.0 Hackathon — Problem Statement 1**. It answers student questions in plain English using **exclusively** `KLH_Document.pdf` (KL Deemed to be University, Y25 B.Tech. Artificial Intelligence and Data Science regulations), returning exact section names, printed page numbers, direct PDF page links, and claim-level citation checks.

## Key Features

- **100% Genuine RAG**: Zero hardcoded answers, zero query-specific answer templates, and zero external web search. Every question passes live through embedding, hybrid retrieval, reranking, evidence tiering, Gemini generation, and claim-level citation verification.
- **Student Portal (Primary Evaluator Experience)**:
  - **Overview** — Calm welcome hub with quick Ask launcher, handbook snapshot (`28` PDF pages / `143` chunks), recent private conversations, saved answers, and regulation topic cards.
  - **Ask KLH AI** — Plain-English chat with clickable inline `[S#]` citations, follow-up trace, suggested follow-ups, safeguard notices, and a collapsible **Source Evidence** drawer showing the 4-state claim verification breakdown (`Correct`, `Weak`, `Missing`, `Invalid`), `Dense`/`BM25` scores, and **Open PDF p.N** links (`/api/source-pdf#page=<pdfPage>`).
  - **Regulations Library & Academic Journey** — Read official extracted sections and Markdown tables hydrated straight from `KLH_Document.pdf`.
  - **Saved Answers & My Activity** — Private per-user server-persisted threads and bookmarked answers.
  - **Evaluation Demo (Official 100-Mark PS1 Hub)** — Includes an **8-step Guided Faculty Evaluation Demo**, **Compulsory (10)** official PS1 questions, **Unseen (9)** PDF-derived questions (expected facts remain hidden until revealed after the live answer completes), **Out-of-Scope (8)** refusal checks, a **4-bucket Citation Audit**, and an honest **100-Mark Evaluation Summary Matrix** that separates retrieval evidence from generation and citation correctness without auto-awarding manual marks.
- **Faculty Portal (Secondary Technical Inspection)**: Protected by role-based access control (`scrypt` + HMAC session tokens, `FACULTY_PASSCODE` environment check) with Command Centre, Knowledge Base inspector, Retrieval Inspector, Answer Audit, Evaluation Lab, Knowledge Gaps, and System Activity.
- **Resilient Live Generation**: Primary generation uses `gemini-helium` (`store: false`), with automatic live fallback to `gemini-3.5-flash-lite` whenever the primary model hits rate limits or daily Free Tier caps (`20 RPD`). `gemini-3.5-flash-lite` also handles optional query planning strictly for follow-ups (`history.length > 0`) or multi-question prompts.
- **Table-Aware PDF Ingestion**: Extracts native PDF text/tables via `pdfjs-dist` and transcribes image-embedded tables on printed pp. 5 and 16 once during ingestion into `data/vector_store.json` (143 chunks, SHA-256 guarded).
- **Two-Stage Hybrid Retrieval + Reranking**: Dense cosine similarity (`gemini-embedding-2`) + academic-tuned BM25 fused via Reciprocal Rank Fusion (`k = 40`) to top 14 candidates, then deterministically reranked to top 8 passages (`[S1..S8]`).
- **Security & API Safeguards**: Direct prompt-injection detection, `<evidence>` delimiter sanitization, Zod validation, request timeouts, sliding-window rate limits, HTTP security headers, and path-confined PDF streaming.

## Project Structure

- `server.ts` — Express + Vite full-stack server with API routes, security headers, and rate limits
- `server/routes/platformRoutes.ts` — Auth/RBAC, student workspace persistence, faculty inspection routes, and read-only `GET /api/evaluation/matrix-latest`
- `server/pdfExtractor.ts` — `pdfjs-dist` parser + one-time multimodal table transcription
- `server/vectorStore.ts` — Persistent local vector store (`data/vector_store.json`) with hybrid search
- `server/geminiClient.ts` — `@google/genai` server utility (`gemini-embedding-2`, `gemini-helium`, `gemini-3.5-flash-lite` fallback & planner)
- `server/ragPipeline.ts` — End-to-end screening → optional planning → hybrid retrieve → rerank → tiering → generate → claim verification pipeline
- `src/data/evaluationMatrix.ts` — Official 100-mark rubric, 10 compulsory PS1 cases, 9 unseen PDF-derived cases, 8 out-of-scope cases, and 8 guided demo steps
- `src/utils/rubricEvaluator.ts` — Pure fact-coverage, OOS refusal, 4-bucket citation audit, and honest summary logic
- `src/rag/` — Pure decoupled RAG logic & unit tests (`chunking.ts`, `vectorMath.ts`, `reranker.ts`, `retrievalQuality.ts`, `citationVerifier.ts`, `security.ts`, `metrics.ts`, `prompts.ts`, `core.test.ts`, `platform.test.ts`, `rubric.test.ts`)
- `src/components/studentPortal/` — Student workspace views including `EvaluationDemoView.tsx` and `SourceEvidencePanel.tsx`
- `src/components/facultyPortal/` — Secondary faculty inspection console
- `scripts/ingest.ts` — One-time PDF ingestion CLI
- `scripts/evaluate.ts` — 28-query retrieval ablation harness
- `scripts/evaluate_ps1_matrix.ts` — Full 27-query live PS1 matrix runner (`data/ps1_matrix_results.json`)
- `ARCHITECTURE.md` — Technical architecture documentation
- `TECHNICAL_NOTE.md` — One-page hackathon submission note
- `TEST_RESULTS.md` — Measured live results across baseline, retrieval ablation, and all 27 PS1 matrix queries

## Setup & Commands

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and set your Gemini API key (never commit `.env` or expose keys client-side):
   ```bash
   cp .env.example .env
   ```
   ```env
   GEMINI_API_KEY="your_gemini_api_key_here"
   ```

3. **Run unit tests** (25 deterministic tests covering RAG core, platform RBAC/helpers, and PS1 rubric logic)
   ```bash
   npm test
   ```

4. **Type-check & build**
   ```bash
   npm run lint
   npm run build
   ```

5. **Ingest the PDF** (skips automatically if unchanged)
   ```bash
   npm run ingest
   ```
   Use `npm run ingest -- --force` to re-extract and re-embed.

6. **Run the full 27-query live PS1 matrix evaluation**
   ```bash
   npx tsx scripts/evaluate_ps1_matrix.ts
   ```
   Results are written to `data/ps1_matrix_results.json` (preserving `data/evaluation_baseline.json`).

7. **Start the web portal**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
