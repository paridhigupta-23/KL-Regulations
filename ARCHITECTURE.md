# Technical Architecture: KLH Companion

**Project:** KLH Companion — Academic Intelligence Platform (GENesis AI 1.0 — Problem Statement 1)  
**Knowledge Source:** `KLH_Document.pdf` (KL Deemed to be University, Y25 B.Tech. AI & Data Science — 28 PDF pages, printed pp. 2–29)  
**Models:** `gemini-embedding-2` (embeddings) · `gemini-helium` (primary grounded generation, `store: false`) · `gemini-3.5-flash-lite` (automatic rate-limit/quota fallback + optional query planning)

## 1. End-to-End Pipeline

```text
Student Question (+ bounded last 6 chat turns)
        │
        ▼
[1] Auth, Validation & Injection Screening (server.ts, server/auth.ts, src/rag/security.ts)
    • Session bearer token check, Zod schema validation, sliding-window rate limit
    • Direct override / role-hijack detection (adds safeguard notice)
        │
        ▼
[2] Optional Safe Query Planning (server/geminiClient.ts — gemini-3.5-flash-lite)
    • Runs ONLY for conversational follow-ups (history > 0) or >= 2 '?'
    • Resolves references & splits sub-questions; history is NEVER factual authority
        │
        ▼
[3] Two-Stage Hybrid Retrieval (server/vectorStore.ts, src/rag/reranker.ts)
    • Dense Cosine Similarity (gemini-embedding-2) + BM25 (k1=1.5, b=0.75)
    • Reciprocal Rank Fusion (RRF, k=40, denseWeight=1.15, bm25Weight=0.95)
    • Candidate Pool: Top 14 chunks (preserves baseline RRF rankings for ablation)
    • Deterministic Reranker → Final Top 8 chunks [S1..S8]
        │
        ▼
[4] Heuristic Evidence Tiering (src/rag/retrievalQuality.ts)
    • Classifies: relevant / partially_relevant / insufficient
    • Hard refusal before generation if dense < 0.52 AND BM25 < 3.375
        │
        ▼
[5] Delimited Grounded Generation (server/geminiClient.ts, src/rag/prompts.ts)
    • Primary: gemini-helium (store: false, thinking_level: low)
    • Automatic live fallback on 429/quota exhaustion: gemini-3.5-flash-lite (thinking_level: minimal)
    • Strips nested delimiter breakout tags from retrieved text
    • Strict JSON schema: answer, insufficientInfo, confidence, citations, suggestedFollowUps
        │
        ▼
[6] Claim-Level Citation Verification (src/rag/citationVerifier.ts)
    • Separates claims strictly into 4 states:
        1) supported          → Correct citation
        2) weak_support       → Valid page/ID, weak claim support
        3) missing_citation   → Missing citation
        4) invalid_citation   → Incorrect / non-existent source ID
    • Invalid citation IDs trigger one automated regeneration retry
```

## 2. Document Ingestion & Chunking (`src/rag/chunking.ts`, `server/pdfExtractor.ts`)

- **Offset page numbering:** Physical PDF page `n` maps to printed header page `n + 1` (printed pp. `2–29`). Both `pdfPage` and `pageNumber` are persisted so UI citations match printed pages while `/api/source-pdf#page=<pdfPage>` jumps directly to the exact PDF page.
- **Native + image-embedded tables:** The College of Engineering assessment table (p. 13) is extracted natively. Image-embedded tables on **p. 5** (Degree Matrix) and **p. 16** (Absolute & Relative Grading tables + `μ`/`σ` definitions) are transcribed once during ingestion into GitHub-Flavored Markdown tables.
- **Structure-aware chunks (143 total, SHA-256 cached in `data/vector_store.json`):**
  - Prose: `~1,100` chars target with `220` chars overlap at paragraph/sentence boundaries.
  - Tables: kept intact up to `1.6x` window size; oversized tables repeat headers when split between rows.
  - FAQs (pp. 28–29): split on `Q:` boundaries.
  - Context prefix: `[Section: <Heading> | Page <PrintedPage>]` prepended before embedding.

## 3. RRF + Deterministic Reranking Formula

After merging Dense Cosine and BM25 rankings via **RRF (`k = 40`)**, the top 14 candidates are reranked into `[S1..S8]`:

```text
rerankScore =
    0.60 * normRRF
  + 0.18 * normDense
  + 0.08 * normBM25
  + 0.06 * tokenCoverage
  + phraseBigramBonus       (max ~0.06)
  + sectionHeadingBonus     (max ~0.06)
  + numericRangeBonus       (max ~0.08 — matches e.g. 72% inside 70–79)
```

On the 22 labeled-page ablation queries (`data/evaluation_results.json`), keeping `normRRF` dominant at `0.60` improved **MRR from `0.9545` to `0.9697`** while preserving **`96.97%` Recall@8** and **`100.0%` Page Hit Rate**.

## 4. Heuristic Confidence Thresholds

Thresholds in `src/rag/retrievalQuality.ts` are **transparent rule-based retrieval heuristics, NOT calibrated probabilities**:

| Constant | Value | Role |
| --- | --- | --- |
| `strongDense` | `0.68` | Strong semantic similarity signal |
| `partialDense` | `0.56` | Moderate semantic relevance |
| `weakDense` | `0.52` | Minimum semantic floor (below with weak BM25 → `insufficient`) |
| `strongBm25` | `12.0` | Strong exact regulation-term overlap |
| `partialBm25` | `4.5` | Moderate lexical overlap (minimum floor `0.75 * 4.5 = 3.375`) |

## 5. Dual-Portal Architecture & Access Control

- **Student Portal (primary experience):** `Overview`, `Ask KLH AI`, `Regulations Library`, `Academic Journey`, `Saved Answers`, `My Activity`, and **Evaluation Demo** (PS1 100-mark evaluation hub with 8-step walkthrough).
- **Faculty Portal (secondary inspection area):** `Command Centre`, `Knowledge Base`, `Retrieval Inspector`, `Answer Audit`, `Evaluation Lab`, `Knowledge Gaps`, and `System Activity`.
- **RBAC (`server/auth.ts`, `server/routes/platformRoutes.ts`):** Passwords use salted `scrypt`; sessions use signed HMAC tokens stored server-side. Student accounts cannot access `/api/faculty/*` endpoints (`403`). Faculty registration requires the server environment variable `FACULTY_PASSCODE`.
- **Read-only matrix snapshot endpoint:** `GET /api/evaluation/matrix-latest` returns `data/ps1_matrix_results.json` (real CLI-executed timestamps & answers) to authenticated users so judges can inspect verified runs immediately or re-run any query live via `/api/ask`.

## 6. Evaluation Matrix & Honest Scoring (`src/data/evaluationMatrix.ts`, `src/utils/rubricEvaluator.ts`)

- Official 100-mark PS1 rubric: **40** (10 compulsory queries) + **20** (source citations) + **15** (unseen & out-of-scope) + **15** (portal usability) + **10** (code quality & explanation).
- Pure unit-tested evaluator (`src/rag/rubric.test.ts`):
  - `assessFactCoverage`: checks PDF-derived expected facts and cited printed pages.
  - `assessOutOfScopeRefusal`: verifies clear refusal, `citations.length === 0`, absence of inline `[S#]` markers, and covered-topic redirection.
  - `classifyCitationAudit`: splits claims strictly into the 4 citation quality states.
  - `buildRubricSummary`: never auto-awards manual marks (`Usability`, `Code Quality`) and never counts untested items as passing.
- `data/evaluation_baseline.json` preserves the untouched Turn 1 16-query live evaluation snapshot.
