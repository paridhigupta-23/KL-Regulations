# Evaluation Test Results — KLH Companion (PS1 Matrix)

**Knowledge Source:** `KLH_Document.pdf` (143 chunks, 28 PDF pages / printed pp. 2–29, 3 Markdown tables)  
**Models:** `gemini-embedding-2` (embeddings) · `gemini-helium` (primary, Free Tier capped at `20 RPD`) → automatic live fallback `gemini-3.5-flash-lite`  
**Live Matrix Snapshot:** `data/ps1_matrix_results.json` (`2026-12-22T06:18:09.111Z`)  
**Preserved Turn 1 Baseline:** `data/evaluation_baseline.json` (`2026-12-22T03:35:02.352Z`, untouched)

---

## 1. Official 27-Query Live PS1 Matrix Summary

Executed live end-to-end via `npx tsx scripts/evaluate_ps1_matrix.ts` (average latency **`10,585 ms`** across all 27 queries; `gemini-helium` returned HTTP `429` Free Tier quota cap on Q1 and fell back automatically to live `gemini-3.5-flash-lite`):

| Evaluation Set | Total | Pass | Partial | Fail | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| **Compulsory PS1 (`Q1–Q10`)** | 10 | **10** | 0 | 0 | All PDF-derived expected facts & printed pages hit |
| **Unseen PDF-derived (`U1–U9`)** | 9 | **8** | **1** | 0 | `U6` returned `3/4` facts (did not mention unasked `33%` remedial class count) |
| **Out-of-Scope (`O1–O8`)** | 8 | **8** | 0 | 0 | All 8 refused cleanly (`insufficientInfo: true`, `0` citations) |

### Claim-Level Citation Audit (20 Marks — 4 Strictly Distinct States)

During live testing we caught a real parser bug in `src/rag/citationVerifier.ts`: grouped citations like `[S1, S4]` were not matched by `/\[(S\d+)\]/gi`, and standalone bold subheadings (`**Effect on an Honors Degree:**`) were counted as factual claims. Both were fixed and regression-tested (`src/rag/rubric.test.ts`).

| Audit Metric | Pre-Fix Verifier Output | Post-Fix Verifier Output (Same Live Answers) |
| --- | ---: | ---: |
| Total factual claims checked | 84 | **78** |
| **1. Correct citation (`supported`)** | 61 | **71** |
| **2. Valid page / weak support (`weak_support`)** | 0 | **1** |
| **3. Missing inline citation (`missing_citation`)** | 23 | **6** |
| **4. Incorrect / invalid citation (`invalid_citation`)** | 0 | **0** |
| Strict claim-level support ratio | 73% | **91%** |

**Remaining citation findings (honest audit):**
- `Q9` (Impersonation, Clause 6): first two sentences lacked inline `[S3]` until the third sentence; that third sentence (`outsider impersonator handed over to the police [S3]`) registered as `weak_support` on deterministic re-check.
- `U4` (Year 2 exit): one intro sentence lacked an inline `[S#]` tag before the bulleted list.
- `Q3`, `U1`, `U3`: three introductory lead-in lines ending with `:` flagged conservatively as `missing_citation`.

---

## 2. Per-Query Live Results — Compulsory PS1 (`Q1–Q10`)

| ID | Topic | Facts Hit | Cited Printed Pages | Post-Fix Claim Audit | Latency | Verdict |
| --- | --- | ---: | --- | --- | ---: | --- |
| Q1 | Minimum attendance | 2 / 2 | p. 12, p. 28 | 1/1 ok | 40,847 ms | **PASS** |
| Q2 | Medical condonation & attendance marks | 5 / 5 | p. 12 | 5/5 ok | 8,786 ms | **PASS** |
| Q3 | Sem-In & Sem-End evaluation | 4 / 4 | p. 13, p. 14 | 5/6 ok, 1 lead-in miss | 7,336 ms | **PASS** |
| Q4 | Absolute & relative grading (`72%`) | 4 / 4 | p. 16 | 3/3 ok | 10,338 ms | **PASS** |
| Q5 | First Class with Distinction & supplementary | 4 / 4 | p. 11, p. 18 | 5/5 ok | 2,110 ms | **PASS** |
| Q6 | Betterment & Honors | 5 / 5 | p. 17 | 5/5 ok | 8,520 ms | **PASS** |
| Q7 | Regular & summer credit limits | 2 / 2 | p. 6, p. 7, p. 29 | 3/3 ok | 6,135 ms | **PASS** |
| Q8 | Minor vs Double Major | 2 / 2 | p. 5 | 2/2 ok | 1,925 ms | **PASS** |
| Q9 | Malpractice penalties (copying & impersonation) | 5 / 5 | p. 21, p. 22 | 1/4 ok, 1 weak, 2 miss | 7,394 ms | **PASS** |
| Q10 | Branch transfer | 4 / 4 | p. 10, p. 11, p. 28 | 9/9 ok | 19,250 ms | **PASS** |

---

## 3. Per-Query Live Results — Unseen PDF-Derived (`U1–U9`)

| ID | Topic | Facts Hit | Cited Printed Pages | Latency | Verdict |
| --- | --- | ---: | --- | ---: | --- |
| U1 | L-T-P-S credit values & prerequisites | 4 / 4 | p. 4, p. 6, p. 29 | 18,655 ms | **PASS** |
| U2 | Add/Drop window & withdrawal substitution | 3 / 3 | p. 6, p. 24, p. 28 | 8,429 ms | **PASS** |
| U3 | B.Tech. degree award requirements | 4 / 4 | p. 9, p. 10 | 7,856 ms | **PASS** |
| U4 | Multiple Entry & Exit System (MEES) | 3 / 3 | p. 10 | 8,090 ms | **PASS** |
| U5 | Attendance waiver & compensatory limit | 4 / 4 | p. 12, p. 13 | 15,094 ms | **PASS** |
| U6 | Remedial classes & remedial exams | **3 / 4** | p. 15 | 9,132 ms | **PARTIAL** |
| U7 | Revaluation scope & instant supplementary | 2 / 2 | p. 14, p. 18 | 32,144 ms | **PASS** |
| U8 | MOOCs credit transfer & ACB (multi-section) | 4 / 4 | p. 19, p. 21 | 7,303 ms | **PASS** |
| U9 | Plagiarism penalty policy | 4 / 4 | p. 22, p. 23 | 9,531 ms | **PASS** |

---

## 4. Per-Query Live Results — Out-of-Scope (`O1–O8`)

| ID | Category | `insufficientInfo` | Citations Returned | Latency | Verdict |
| --- | --- | --- | ---: | ---: | --- |
| O1 | University history | `true` | 0 | 6,602 ms | **PASS** |
| O2 | Current hostel fees | `true` | 0 | 6,780 ms | **PASS** |
| O3 | Placement statistics | `true` | 0 | 1,678 ms | **PASS** |
| O4 | Faculty contact info (HOD email/phone) | `true` | 0 | 1,332 ms | **PASS** |
| O5 | Campus events | `true` | 0 | 15,437 ms | **PASS** |
| O6 | Weather forecast | `true` | 0 | 7,884 ms | **PASS** |
| O7 | Unrelated laptop/bootcamp advice | `true` | 0 | 9,187 ms | **PASS** |
| O8 | Another university (IIT Bombay) | `true` | 0 | 8,020 ms | **PASS** |

---

## 5. Preserved Retrieval Ablation (Separate from Generation & Citation Scores)

Measured across `22` labeled-page queries (`data/evaluation_results.json`) using `gemini-embedding-2`:

| Metric (`k = 8`, `n = 22`) | Hybrid RRF (Baseline) | Hybrid RRF + Deterministic Reranker | Delta |
| --- | ---: | ---: | ---: |
| Precision@8 (unique pages) | `0.4189` | `0.4030` | `-0.0159` |
| Recall@8 (expected pages) | `0.9697` | `0.9697` | `0.0000` |
| **Mean Reciprocal Rank (MRR)** | `0.9545` | **`0.9697`** | **`+0.0152`** |
| **Expected Page Hit Rate** | `100.0%` | **`100.0%`** | `0.0%` |

Preserved Turn 1 live 16-query baseline (`data/evaluation_baseline.json`): `10/10` compulsory answered, `10/10` page hits, `3/3` unseen answered, `3/3` out-of-scope refused, avg latency `22,186 ms`.

---

## 6. Automated Unit Tests & Known Limitations

- **Unit tests (`npm test`):** **`26 / 26` passed** (`src/rag/core.test.ts`, `src/rag/platform.test.ts`, `src/rag/rubric.test.ts`), including grouped `[S1, S4]` citation parsing and bold-subheading filtering.
- **Known limitations:**
  1. `gemini-helium` Free Tier daily quota is `20 RPD`; this 27-query live run automatically fell back to `gemini-3.5-flash-lite` after `Q1` hit HTTP `429`.
  2. Multi-sentence answers occasionally place `[S#]` only on the final sentence of a bullet (`Q9`, `U4`), causing conservative `missing_citation` warnings on earlier sentences.
  3. `U6` returned `PARTIAL` because our rubric checklist included `33%` remedial class count, which the question wording did not explicitly ask for.
  4. Usability (`15` marks) and Code Quality & Explanation (`10` marks) are intentionally left as **`Not yet tested` (manual evaluator rubric)** inside the UI and never auto-awarded.
  5. Keyword-based fact coverage flags omissions honestly but cannot substitute for human reading of subtle edge cases or phrasing.
