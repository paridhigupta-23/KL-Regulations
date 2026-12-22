# KLH Companion — One-Page Technical Note

**Hackathon:** GENesis AI 1.0 — Problem Statement 1 (Academic Rules Assistant)  
**Sole Knowledge Source:** `KLH_Document.pdf` (KL Deemed to be University, Y25 B.Tech. AI & Data Science — 28 PDF pages, printed pp. 2–29)  
**Models:** `gemini-embedding-2` (embeddings) · `gemini-helium` (primary grounded generation, `store: false`) with automatic `gemini-3.5-flash-lite` quota fallback and lightweight query planning.

---

## 1. Document Ingestion & Chunking Strategy

- **Page Offset Alignment:** Physical PDF page `n` maps to printed footer page `n + 1` (printed pp. `2–29`). Every chunk stores both `pageNumber` (printed, displayed to users) and `pdfPage` (1-indexed, used in `/api/source-pdf#page=<pdfPage>` links so clicks open the exact source page).
- **Table & Embedded Image Preservation:** Native PDF text and the College of Engineering assessment table (p. 13) are extracted via `pdfjs-dist`. Image-embedded tables on **p. 5** (Degree Matrix) and **p. 16** (Absolute & Relative Grading tables plus `μ`/`σ` notation) are detected via raster image inspection and transcribed once into GitHub-Flavored Markdown tables during ingestion.
- **Structure-Aware Chunking (143 chunks in `data/vector_store.json`):**
  - *Prose:* `~1,100` character window with `220` character overlap broken cleanly on paragraph and sentence boundaries.
  - *Tables:* Preserved intact up to `1.6x` window size; oversized tables split between rows while repeating Markdown headers.
  - *FAQs (pp. 28–29):* Split explicitly on `Q:` boundaries so question-answer pairs remain coherent.
  - *Context Prefix:* Each chunk prepends `[Section: <Heading> | Page <PrintedPage>]` before L2-normalized embedding generation. A SHA-256 hash of `KLH_Document.pdf` skips redundant re-indexing on restart.

## 2. Two-Stage Hybrid Retrieval & Deterministic Reranking

1. **Hybrid Candidate Pool (`Top 14`):**
   - *Dense Vector Search:* Cosine similarity over `gemini-embedding-2` vectors captures paraphrased academic phrasing.
   - *Academic-Tuned BM25 (`k1 = 1.5, b = 0.75`):* Preserves exact codes (`L-T-P-S`, `CGPA`, `MEES`, `Clause 3`), percentages (`85%`, `72%`), decimals (`6.75`, `5.25`), and UK/US spelling variants.
   - *Reciprocal Rank Fusion (`k = 40`):* Combines dense (`1.15`) and lexical (`0.95`) ranks without score-scale distortion.
2. **Deterministic Second-Stage Reranker (`Top 8` → `[S1..S8]`):**
   - `0.60 × normRRF + 0.18 × normDense + 0.08 × normBM25 + 0.06 × tokenCoverage + phraseBigramBonus + sectionHeadingBonus + numericRangeBonus`.
   - `numericRangeBonus` generically detects queries like `72%` falling inside table ranges such as `70–79`.
   - On the 22 labeled-page ablation queries, tuning the RRF anchor weight to `0.60` improved **MRR from `0.9545` to `0.9697`** while keeping **`96.97%` Recall@8** and **`100.0%` Page Hit Rate**.
3. **Rule-Based Evidence Tiering (Heuristic, Not Calibrated Probability):**
   - Classifies candidate sets as `relevant`, `partially_relevant`, or `insufficient`.
   - Queries falling below both `weakDense (0.52)` and `BM25 floor (3.375)` refuse deterministically before calling the LLM.

## 3. Prompt Design, Safeguards & Citation Verification

- **Optional Query Planning:** Runs `gemini-3.5-flash-lite` only when prior chat turns exist (`history.length > 0`) or multiple `?` appear—resolving references and decomposing multi-part questions without letting conversation history act as factual authority.
- **Data-Only Delimited Prompting:** Retrieved passages are sanitized against embedded tag breakouts and wrapped inside `<evidence id="S#" section="..." printed_page="..." pdf_page="...">` blocks.
- **Strict Grounded JSON Schema:** Requests `{ answer, insufficientInfo, confidence, citations, suggestedFollowUps }`. System instructions forbid external knowledge, university overviews absent from the PDF, and fabricated citations. Unsupported queries return `insufficientInfo: true`, `citations: []`, and a friendly redirection to covered academic rules.
- **Claim-Level Citation Verifier (`src/rag/citationVerifier.ts`):** Splits each answer into factual sentences/table rows and verifies inline `[S#]` tags into four distinct audit states—**Correct citation**, **Valid page / weak support**, **Missing citation**, and **Incorrect citation (invalid ID or out-of-range page)**—retrying generation once if invalid IDs appear.
- **Security Controls:** Screens direct prompt-injection/override attempts, applies Zod validation, enforces per-route rate limits and timeouts, restricts `/api/source-pdf` to the project document path, and separates student/faculty routes with salted `scrypt` passwords and signed HMAC session tokens.
