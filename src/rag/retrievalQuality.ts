import type { EvidenceTier, RetrievalAssessment, RetrievedChunk } from '../types/rag.ts';

/**
 * Configurable heuristic retrieval thresholds.
 * These are NOT calibrated probabilities; they combine embedding cosine similarity
 * and BM25 lexical strength to classify evidence quality transparently.
 */
export const RETRIEVAL_THRESHOLDS = {
  strongDense: 0.68,
  partialDense: 0.56,
  weakDense: 0.52,
  strongBm25: 12.0,
  partialBm25: 4.5,
} as const;

export type ThresholdConfig = typeof RETRIEVAL_THRESHOLDS;

export function assessRetrievalEvidence(
  retrieved: RetrievedChunk[],
  thresholds: ThresholdConfig = RETRIEVAL_THRESHOLDS
): RetrievalAssessment {
  if (retrieved.length === 0) {
    return {
      tier: 'insufficient',
      reason: 'No passages were retrieved from KLH_Document.pdf.',
      topDenseScore: 0,
      topBm25Score: 0,
      topRerankScore: 0,
      relevantCandidateCount: 0,
      thresholds: {
        strongDense: thresholds.strongDense,
        partialDense: thresholds.partialDense,
        weakDense: thresholds.weakDense,
        strongBm25: thresholds.strongBm25,
        partialBm25: thresholds.partialBm25,
      },
    };
  }

  const topDenseScore = Math.max(...retrieved.map((r) => r.denseScore));
  const topBm25Score = Math.max(...retrieved.map((r) => r.bm25Score));
  const topRerankScore = Math.max(...retrieved.map((r) => r.rerankScore ?? r.rrfScore));

  const relevantCandidateCount = retrieved.filter(
    (r) => r.denseScore >= thresholds.partialDense || r.bm25Score >= thresholds.partialBm25
  ).length;

  let tier: EvidenceTier;
  let reason: string;

  const hasStrongDense = topDenseScore >= thresholds.strongDense;
  const hasStrongBm25 = topBm25Score >= thresholds.strongBm25;
  const hasPartialDense = topDenseScore >= thresholds.partialDense;
  const hasPartialBm25 = topBm25Score >= thresholds.partialBm25;

  if ((hasStrongDense && hasPartialBm25) || (hasStrongDense && relevantCandidateCount >= 2) || (hasStrongBm25 && hasPartialDense)) {
    tier = 'relevant';
    reason = `Strong semantic (${topDenseScore.toFixed(3)}) and/or lexical (${topBm25Score.toFixed(2)}) match across ${relevantCandidateCount} passage(s).`;
  } else if (hasPartialDense || hasPartialBm25) {
    tier = 'partially_relevant';
    reason = `Moderate signal (best dense ${topDenseScore.toFixed(3)}, BM25 ${topBm25Score.toFixed(2)}); the answer should strictly cover supported facts and note any gaps.`;
  } else if (topDenseScore < thresholds.weakDense && topBm25Score < thresholds.partialBm25 * 0.75) {
    tier = 'insufficient';
    reason = `No retrieved passage cleared the minimum relevance floor (dense ${topDenseScore.toFixed(3)} < ${thresholds.weakDense}, BM25 ${topBm25Score.toFixed(2)}).`;
  } else {
    tier = 'partially_relevant';
    reason = `Low lexical overlap (best dense ${topDenseScore.toFixed(3)}, BM25 ${topBm25Score.toFixed(2)}); model will verify whether KLH_Document.pdf actually covers the question.`;
  }

  return {
    tier,
    reason,
    topDenseScore: Number(topDenseScore.toFixed(4)),
    topBm25Score: Number(topBm25Score.toFixed(4)),
    topRerankScore: Number(topRerankScore.toFixed(4)),
    relevantCandidateCount,
    thresholds: {
      strongDense: thresholds.strongDense,
      partialDense: thresholds.partialDense,
      weakDense: thresholds.weakDense,
      strongBm25: thresholds.strongBm25,
      partialBm25: thresholds.partialBm25,
    },
  };
}
