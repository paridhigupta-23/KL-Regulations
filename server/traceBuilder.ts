import crypto from 'crypto';
import type { RagResponse } from '../src/types/rag.ts';
import type { RetrievalTraceRecord, RetrievalTraceStep } from '../src/types/platform.ts';

export interface IntermediateTraceLists {
  denseTop: RetrievalTraceRecord['denseTopCandidates'];
  bm25Top: RetrievalTraceRecord['bm25TopCandidates'];
  rrfTop: RetrievalTraceRecord['rrfTopCandidates'];
}

/**
 * Constructs a truthful 10-step AI Retrieval Trace from actual pipeline execution
 * outputs. Never invents intermediate scores; marks unavailable fields explicitly.
 */
export function buildRetrievalTrace(
  rag: RagResponse,
  source: RetrievalTraceRecord['source'],
  intermediates?: IntermediateTraceLists
): RetrievalTraceRecord {
  const denseTop =
    intermediates?.denseTop ??
    rag.retrieved
      .slice()
      .sort((a, b) => b.denseScore - a.denseScore)
      .slice(0, 8)
      .map((r, i) => ({
        chunkId: r.chunk.id,
        pageNumber: r.chunk.pageNumber,
        section: r.chunk.section,
        denseScore: r.denseScore,
        rank: i + 1,
      }));

  const bm25Top =
    intermediates?.bm25Top ??
    rag.retrieved
      .filter((r) => r.bm25Score > 0)
      .sort((a, b) => b.bm25Score - a.bm25Score)
      .slice(0, 8)
      .map((r, i) => ({
        chunkId: r.chunk.id,
        pageNumber: r.chunk.pageNumber,
        section: r.chunk.section,
        bm25Score: r.bm25Score,
        rank: i + 1,
      }));

  const rrfTop =
    intermediates?.rrfTop ??
    rag.retrieved
      .slice()
      .sort((a, b) => b.rrfScore - a.rrfScore)
      .slice(0, 8)
      .map((r, i) => ({
        chunkId: r.chunk.id,
        pageNumber: r.chunk.pageNumber,
        section: r.chunk.section,
        rrfScore: r.rrfScore,
        denseScore: r.denseScore,
        bm25Score: r.bm25Score,
        rank: i + 1,
      }));

  const usedChunks = rag.retrieved.filter((r) => r.usedInAnswer);

  const steps: RetrievalTraceStep[] = [
    {
      step: 1,
      id: 'original_question',
      title: 'Original Question',
      status: rag.security.promptInjectionDetected ? 'warning' : 'completed',
      summary: rag.security.promptInjectionDetected
        ? `Sanitized input with ${rag.security.matchedSignals.length} prompt-injection signal(s) flagged.`
        : 'Received and sanitized student/faculty query.',
      available: true,
      details: {
        question: rag.question,
        promptInjectionDetected: rag.security.promptInjectionDetected,
        matchedSignals: rag.security.matchedSignals,
      },
    },
    {
      step: 2,
      id: 'query_planning',
      title: 'Query Planning',
      status: rag.queryPlan.wasRewritten || rag.queryPlan.isMultiPart ? 'completed' : 'skipped',
      summary: rag.queryPlan.isMultiPart
        ? `Decomposed into ${rag.queryPlan.subQueries.length} sub-queries.`
        : rag.queryPlan.wasRewritten
        ? 'Rewritten using conversation context for reference resolution.'
        : 'Standalone query — planner skipped to preserve latency and quota.',
      available: true,
      details: {
        wasRewritten: rag.queryPlan.wasRewritten,
        rewrittenQuestion: rag.queryPlan.rewrittenQuestion,
        isMultiPart: rag.queryPlan.isMultiPart,
        subQueries: rag.queryPlan.subQueries,
        isAmbiguous: rag.queryPlan.isAmbiguous,
        clarificationNote: rag.queryPlan.clarificationNote ?? null,
      },
    },
    {
      step: 3,
      id: 'dense_retrieval',
      title: 'Dense Vector Retrieval',
      status: denseTop.length > 0 ? 'completed' : 'warning',
      durationMs: rag.retrievalMs,
      summary: `Top cosine similarity: ${denseTop[0]?.denseScore.toFixed(4) ?? '—'} via ${rag.embeddingModel}.`,
      available: denseTop.length > 0,
      details: {
        embeddingModel: rag.embeddingModel,
        topCandidates: denseTop,
        exactPreFusionAvailable: Boolean(intermediates?.denseTop),
      },
    },
    {
      step: 4,
      id: 'bm25_retrieval',
      title: 'BM25 Lexical Retrieval',
      status: bm25Top.length > 0 ? 'completed' : 'warning',
      summary:
        bm25Top.length > 0
          ? `${bm25Top.length} keyword-matched candidates (top BM25: ${bm25Top[0].bm25Score.toFixed(2)}).`
          : 'Zero exact lexical term matches found in index.',
      available: true,
      details: {
        topCandidates: bm25Top,
        exactPreFusionAvailable: Boolean(intermediates?.bm25Top),
      },
    },
    {
      step: 5,
      id: 'rrf_fusion',
      title: 'Reciprocal Rank Fusion (RRF)',
      status: rrfTop.length > 0 ? 'completed' : 'warning',
      summary: `Fused dense + BM25 rankings into ${rrfTop.length} top hybrid candidates (k=40).`,
      available: rrfTop.length > 0,
      details: {
        rrfK: 40,
        denseWeight: 1.15,
        bm25Weight: 0.95,
        topCandidates: rrfTop,
      },
    },
    {
      step: 6,
      id: 'reranking',
      title: 'Deterministic Reranking',
      status: rag.rerankedUsed ? 'completed' : 'skipped',
      summary: rag.rerankedUsed
        ? `Reranked ${rag.retrieved.length} candidates using phrase, heading, coverage, and numeric-range signals.`
        : 'Reranker disabled for this query.',
      available: true,
      details: {
        rerankedUsed: rag.rerankedUsed,
        candidates: rag.retrieved.map((r) => ({
          sourceId: r.sourceId,
          chunkId: r.chunk.id,
          pageNumber: r.chunk.pageNumber,
          rrfRank: r.rrfRank ?? null,
          finalRank: r.rank,
          rerankScore: r.rerankScore ?? null,
          rerankSignals: r.rerankSignals ?? null,
        })),
      },
    },
    {
      step: 7,
      id: 'evidence_selection',
      title: 'Evidence Selection',
      status: rag.retrievalAssessment.tier === 'insufficient' ? 'refused' : 'completed',
      summary: `Tier: ${rag.retrievalAssessment.tier} · ${rag.retrieved.length} passages evaluated · ${usedChunks.length} cited.`,
      available: true,
      details: {
        tier: rag.retrievalAssessment.tier,
        reason: rag.retrievalAssessment.reason,
        thresholds: rag.retrievalAssessment.thresholds,
        selectedChunkIds: rag.retrieved.map((r) => r.chunk.id),
      },
    },
    {
      step: 8,
      id: 'answer_generation',
      title: 'Answer Generation',
      status: rag.generationMs > 0 ? 'completed' : 'skipped',
      durationMs: rag.generationMs,
      summary:
        rag.generationMs > 0
          ? `Generated via ${rag.model} with ${rag.citations.length} mapped citation(s).`
          : 'Skipped because retrieval evidence was below minimum threshold.',
      available: rag.generationMs > 0,
      details: {
        model: rag.model,
        insufficientInfo: rag.insufficientInfo,
        confidence: rag.confidence,
        citationCount: rag.citations.length,
        answerPreview: rag.answer.slice(0, 600),
      },
    },
    {
      step: 9,
      id: 'citation_validation',
      title: 'Citation Validation',
      status:
        rag.citationVerification.status === 'verified'
          ? 'completed'
          : rag.citationVerification.status === 'not_applicable'
          ? 'skipped'
          : 'warning',
      summary:
        rag.citationVerification.status === 'not_applicable'
          ? 'Not applicable (insufficient evidence refusal).'
          : `${rag.citationVerification.supportedClaims}/${rag.citationVerification.citedClaims} cited claims verified · ${rag.citationVerification.missingCitationCount} missing · ${rag.citationVerification.invalidCitationIds.length} invalid IDs.`,
      available: true,
      details: {
        ...rag.citationVerification,
      },
    },
    {
      step: 10,
      id: 'final_result',
      title: 'Final Result',
      status: rag.insufficientInfo ? 'refused' : 'completed',
      durationMs: rag.totalMs,
      summary: rag.insufficientInfo
        ? `Gracefully refused (unsupported by KLH_Document.pdf) in ${rag.totalMs}ms.`
        : `Delivered grounded answer citing ${rag.citations.map((c) => `p.${c.pageNumber}`).join(', ') || 'none'} in ${rag.totalMs}ms.`,
      available: true,
      details: {
        insufficientInfo: rag.insufficientInfo,
        evidenceTier: rag.evidenceTier,
        citedPages: Array.from(new Set(rag.citations.map((c) => c.pageNumber))).sort((a, b) => a - b),
        totalMs: rag.totalMs,
      },
    },
  ];

  return {
    id: `tr_${crypto.randomUUID().slice(0, 10)}`,
    createdAt: new Date().toISOString(),
    source,
    question: rag.question,
    model: rag.model,
    embeddingModel: rag.embeddingModel,
    evidenceTier: rag.evidenceTier,
    insufficientInfo: rag.insufficientInfo,
    confidence: rag.confidence,
    retrievalMs: rag.retrievalMs,
    generationMs: rag.generationMs,
    totalMs: rag.totalMs,
    queryPlan: rag.queryPlan,
    security: rag.security,
    retrievalAssessment: rag.retrievalAssessment,
    citationVerification: rag.citationVerification,
    denseTopCandidates: denseTop,
    bm25TopCandidates: bm25Top,
    rrfTopCandidates: rrfTop,
    finalRetrieved: rag.retrieved,
    answer: rag.answer,
    citations: rag.citations,
    steps,
  };
}
