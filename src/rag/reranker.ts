import type { RetrievedChunk } from '../types/rag.ts';
import { tokenizeForBm25 } from './vectorMath.ts';

/**
 * Generic numeric range containment check:
 * If a query asks about a number (e.g. 72%, 85%, 42%, 78%), boost passages
 * that contain a numeric range `A - B` (e.g. `70 - 79`, `40 - 45`) containing that number.
 * Completely general across any academic PDF — zero question-specific rules.
 */
export function computeNumericRangeBonus(query: string, chunkText: string): number {
  const queryNums = Array.from(query.matchAll(/\b(\d{1,3}(?:\.\d+)?)\s*%?/g))
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100);

  if (queryNums.length === 0) return 0;

  const ranges = Array.from(
    chunkText.matchAll(/\b(\d{1,3}(?:\.\d+)?)\s*[-–to]+\s*(\d{1,3}(?:\.\d+)?)\b/gi)
  ).map((m) => ({ low: Number(m[1]), high: Number(m[2]) }))
   .filter((r) => Number.isFinite(r.low) && Number.isFinite(r.high) && r.low < r.high && r.high - r.low <= 50);

  if (ranges.length === 0) return 0;

  let hits = 0;
  for (const num of queryNums) {
    if (ranges.some((r) => num >= r.low && num <= r.high)) {
      hits += 1;
    }
  }
  return Math.min(1, hits / Math.max(1, queryNums.length)) * 0.14;
}

/**
 * Computes contiguous query bigram overlap inside chunk text to reward exact
 * multi-word regulation phrasing (e.g. "first class", "branch transfer", "relative grading").
 */
function computePhraseBonus(queryTokens: string[], chunkLower: string): number {
  if (queryTokens.length < 2) return 0;
  let bigramHits = 0;
  const maxBigrams = Math.min(queryTokens.length - 1, 10);
  for (let i = 0; i < maxBigrams; i++) {
    const phrase = `${queryTokens[i]} ${queryTokens[i + 1]}`;
    if (chunkLower.includes(phrase)) {
      bigramHits += 1;
    }
  }
  return Math.min(1, bigramHits / Math.max(1, maxBigrams)) * 0.16;
}

/**
 * Lightweight, deterministic second-stage reranker operating over hybrid RRF candidates.
 * Preserves original cosine, BM25, and RRF scores while computing an explicit `rerankScore`
 * that rewards token coverage, exact phrase proximity, section heading relevance,
 * and numeric range containment (for grade/percentage/threshold tables).
 */
export function rerankCandidates(
  query: string,
  candidates: RetrievedChunk[],
  finalTopK = 8,
  subQueries: string[] = []
): RetrievedChunk[] {
  if (candidates.length === 0) return [];

  const combinedQuery = subQueries.length > 1 ? `${query} ${subQueries.join(' ')}` : query;
  const queryTokens = Array.from(new Set(tokenizeForBm25(combinedQuery)));
  const maxRrf = Math.max(...candidates.map((c) => c.rrfScore), 1e-6);
  const maxBm25 = Math.max(...candidates.map((c) => c.bm25Score), 1e-6);

  const rescored = candidates.map((item, idx) => {
    const textLower = item.chunk.text.toLowerCase();
    const sectionTokens = new Set(
      tokenizeForBm25(`${item.chunk.section} ${item.chunk.subsection ?? ''}`)
    );
    const bodyTokens = new Set(tokenizeForBm25(item.chunk.text));

    const matchedTokens = queryTokens.filter((t) => bodyTokens.has(t)).length;
    const tokenCoverage = queryTokens.length > 0 ? matchedTokens / queryTokens.length : 0;

    const headingMatches = queryTokens.filter((t) => sectionTokens.has(t)).length;
    const headingBonus = queryTokens.length > 0 ? Math.min(1, headingMatches / Math.min(queryTokens.length, 4)) * 0.14 : 0;

    const phraseBonus = computePhraseBonus(queryTokens, textLower) * 0.375; // max ~0.06
    const numericRangeBonus = computeNumericRangeBonus(combinedQuery, item.chunk.text) * 0.57; // max ~0.08
    const scaledHeadingBonus = headingBonus * 0.43; // max ~0.06

    // Normalized hybrid anchor (keeps RRF + dense dominant, bonuses break ties accurately)
    const normRrf = item.rrfScore / maxRrf;
    const normDense = Math.max(0, Math.min(1, item.denseScore));
    const normBm25 = item.bm25Score > 0 ? item.bm25Score / maxBm25 : 0;

    const baseScore = 0.60 * normRrf + 0.18 * normDense + 0.08 * normBm25 + 0.06 * tokenCoverage;
    const rerankScore = Number(
      (baseScore + phraseBonus + scaledHeadingBonus + numericRangeBonus).toFixed(4)
    );

    return {
      ...item,
      rrfRank: item.rrfRank ?? idx + 1,
      rerankScore,
      rerankSignals: {
        phraseBonus: Number(phraseBonus.toFixed(4)),
        headingBonus: Number(scaledHeadingBonus.toFixed(4)),
        numericRangeBonus: Number(numericRangeBonus.toFixed(4)),
        tokenCoverage: Number(tokenCoverage.toFixed(4)),
      },
    };
  });

  rescored.sort(
    (a, b) =>
      (b.rerankScore ?? 0) - (a.rerankScore ?? 0) ||
      b.rrfScore - a.rrfScore ||
      b.denseScore - a.denseScore
  );

  // Re-index S1..SK cleanly in final reranked order
  return rescored.slice(0, finalTopK).map((item, idx) => ({
    ...item,
    rank: idx + 1,
    sourceId: `S${idx + 1}`,
  }));
}
