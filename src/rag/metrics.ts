import type {
  EvaluationItem,
  EvaluationSummary,
  RetrievalAblationMetrics,
} from '../types/rag.ts';

/**
 * Computes standard IR retrieval metrics at K using unique printed page numbers.
 * Deduplicates pages so a single page contributing multiple chunks does not inflate recall/precision.
 */
export function computePageRetrievalMetrics(
  rankedPages: number[],
  expectedPages: number[],
  k = 8
): { precisionAtK: number; recallAtK: number; reciprocalRank: number; hit: boolean } {
  const expectedSet = new Set(expectedPages);
  if (expectedSet.size === 0) {
    return { precisionAtK: 0, recallAtK: 0, reciprocalRank: 0, hit: false };
  }

  const uniqueRanked: number[] = [];
  for (const p of rankedPages) {
    if (!uniqueRanked.includes(p)) {
      uniqueRanked.push(p);
    }
    if (uniqueRanked.length >= k) break;
  }

  let relevantFound = 0;
  let firstRelevantRank: number | null = null;
  for (let i = 0; i < uniqueRanked.length; i++) {
    if (expectedSet.has(uniqueRanked[i])) {
      relevantFound += 1;
      if (firstRelevantRank === null) firstRelevantRank = i + 1;
    }
  }

  return {
    precisionAtK: Number((relevantFound / Math.max(1, uniqueRanked.length)).toFixed(4)),
    recallAtK: Number((relevantFound / expectedSet.size).toFixed(4)),
    reciprocalRank: firstRelevantRank ? Number((1 / firstRelevantRank).toFixed(4)) : 0,
    hit: relevantFound > 0,
  };
}

function aggregateAblation(
  items: Array<{ precisionAtK: number; recallAtK: number; reciprocalRank: number; hit: boolean }>,
  k: number
): RetrievalAblationMetrics | undefined {
  if (items.length === 0) return undefined;
  const n = items.length;
  return {
    sampleSize: n,
    k,
    precisionAtK: Number((items.reduce((s, x) => s + x.precisionAtK, 0) / n).toFixed(4)),
    recallAtK: Number((items.reduce((s, x) => s + x.recallAtK, 0) / n).toFixed(4)),
    mrr: Number((items.reduce((s, x) => s + x.reciprocalRank, 0) / n).toFixed(4)),
    pageHitRate: Number((items.filter((x) => x.hit).length / n).toFixed(4)),
  };
}

export function computeEvaluationSummary(results: EvaluationItem[], k = 8): EvaluationSummary {
  const totalEvaluated = results.length;
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = totalEvaluated - passedCount;

  const compulsory = results.filter((r) => r.category === 'compulsory');
  const unseen = results.filter((r) => r.category === 'unseen');
  const refusalCategories = results.filter(
    (r) => r.category === 'out_of_scope' || r.category === 'unsupported'
  );
  const answerable = results.filter(
    (r) =>
      r.category === 'compulsory' ||
      r.category === 'unseen' ||
      r.category === 'paraphrased' ||
      r.category === 'multi_part' ||
      r.category === 'citation_check'
  );

  const successfulAnswers = answerable.filter((r) => !r.insufficientInfo).length;
  const successfulAnswerRate =
    answerable.length > 0 ? Number((successfulAnswers / answerable.length).toFixed(4)) : 0;

  const properRefusals = refusalCategories.filter((r) => r.insufficientInfo).length;
  const correctRefusalRate =
    refusalCategories.length > 0
      ? Number((properRefusals / refusalCategories.length).toFixed(4))
      : 0;

  // Claim-level citation accuracy & answer faithfulness from real verification reports
  const verifiedItems = results.filter(
    (r) => r.citationVerification && r.citationVerification.status !== 'not_applicable'
  );
  const totalCitedClaims = verifiedItems.reduce(
    (sum, r) => sum + (r.citationVerification?.citedClaims ?? 0),
    0
  );
  const totalSupportedClaims = verifiedItems.reduce(
    (sum, r) => sum + (r.citationVerification?.supportedClaims ?? 0),
    0
  );
  const citationAccuracy =
    totalCitedClaims > 0 ? Number((totalSupportedClaims / totalCitedClaims).toFixed(4)) : 0;

  const faithfulItems = verifiedItems.filter(
    (r) =>
      (r.citationVerification?.invalidCitationIds.length ?? 0) === 0 &&
      (r.citationVerification?.status === 'verified' || r.citationVerification?.status === 'partial')
  ).length;
  const answerFaithfulness =
    verifiedItems.length > 0 ? Number((faithfulItems / verifiedItems.length).toFixed(4)) : 0;

  // Retrieval ablation: Baseline RRF vs Hybrid RRF + Reranker
  const baselineSamples: Array<{ precisionAtK: number; recallAtK: number; reciprocalRank: number; hit: boolean }> = [];
  const improvedSamples: Array<{ precisionAtK: number; recallAtK: number; reciprocalRank: number; hit: boolean }> = [];

  for (const r of results) {
    if (!r.expectedPages || r.expectedPages.length === 0) continue;
    if (r.baselineRetrievedPages && r.baselineRetrievedPages.length > 0) {
      baselineSamples.push(computePageRetrievalMetrics(r.baselineRetrievedPages, r.expectedPages, k));
    }
    if (r.retrievedPages && r.retrievedPages.length > 0) {
      improvedSamples.push(computePageRetrievalMetrics(r.retrievedPages, r.expectedPages, k));
    }
  }

  const avgLatencyMs =
    totalEvaluated > 0
      ? Math.round(results.reduce((sum, r) => sum + r.totalMs, 0) / totalEvaluated)
      : 0;

  return {
    totalEvaluated,
    passedCount,
    failedCount,
    compulsoryTotal: compulsory.length,
    compulsoryAnswered: compulsory.filter((r) => !r.insufficientInfo).length,
    compulsoryPageCitationHits: compulsory.filter((r) => r.pageCitationHit).length,
    unseenTotal: unseen.length,
    unseenAnswered: unseen.filter((r) => !r.insufficientInfo).length,
    outOfScopeTotal: refusalCategories.length,
    outOfScopeProperlyRefused: properRefusals,
    successfulAnswerRate,
    citationAccuracy,
    answerFaithfulness,
    correctRefusalRate,
    avgLatencyMs,
    retrievalBaseline: aggregateAblation(baselineSamples, k),
    retrievalImproved: aggregateAblation(improvedSamples, k),
  };
}
