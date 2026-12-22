import { buildRagPrompt } from '../src/rag/prompts.ts';
import { verifyClaimCitations } from '../src/rag/citationVerifier.ts';
import { rerankCandidates } from '../src/rag/reranker.ts';
import { assessRetrievalEvidence } from '../src/rag/retrievalQuality.ts';
import {
  assessPromptInjection,
  sanitizeConversationHistory,
} from '../src/rag/security.ts';
import type {
  ConversationTurn,
  RagResponse,
  RetrievedChunk,
  VerifiedCitation,
} from '../src/types/rag.ts';
import {
  EMBEDDING_MODEL,
  embedTexts,
  generateGroundedAnswer,
  GENERATION_MODEL,
  planQueryWithContext,
} from './geminiClient.ts';
import { vectorStore } from './vectorStore.ts';

function buildCleanExcerpt(text: string, maxLen = 480): string {
  const body = text.replace(/^\[Section:[^\]]+\]\n?/, '').trim();
  if (body.length <= maxLen) return body;
  return `${body.slice(0, maxLen).trim()}...`;
}

/**
 * Multi-query hybrid retrieval + second-stage deterministic reranking.
 * Preserves baseline RRF page rankings so Evaluation Analytics can measure exact before/after changes.
 */
export async function retrievePassages(
  question: string,
  topK = 8,
  options?: {
    subQueries?: string[];
    enableRerank?: boolean;
  }
): Promise<{
  retrieved: RetrievedChunk[];
  baselineRetrievedPages: number[];
  retrievalMs: number;
  indexChunkCount: number;
  rerankedUsed: boolean;
  intermediates?: {
    denseTop: Array<{ chunkId: string; pageNumber: number; section: string; denseScore: number; rank: number }>;
    bm25Top: Array<{ chunkId: string; pageNumber: number; section: string; bm25Score: number; rank: number }>;
    rrfTop: Array<{ chunkId: string; pageNumber: number; section: string; rrfScore: number; denseScore: number; bm25Score: number; rank: number }>;
  };
}> {
  const start = Date.now();
  const store = await vectorStore.ensureLoaded();
  const clampedK = Math.max(1, Math.min(14, topK));
  const candidatePoolK = Math.max(clampedK + 6, 14);
  const enableRerank = options?.enableRerank ?? true;

  const queries =
    options?.subQueries && options.subQueries.length > 0
      ? Array.from(new Set(options.subQueries.map((q) => q.trim()).filter(Boolean)))
      : [question.trim()];

  // Always compute baseline hybrid RRF ranking on the primary query for transparent comparison
  const embeddings = await embedTexts(queries, Math.min(4, queries.length));
  const primaryDetailed = vectorStore.searchDetailed(queries[0], embeddings[0], candidatePoolK);
  const primaryResults = primaryDetailed.fused;
  const baselineRetrievedPages = primaryResults.slice(0, clampedK).map((r) => r.chunk.pageNumber);

  // Merge candidates across all sub-queries when decomposed
  const mergedById = new Map<string, RetrievedChunk>();
  for (let i = 0; i < queries.length; i++) {
    const res =
      i === 0 ? primaryResults : vectorStore.search(queries[i], embeddings[i], Math.min(8, candidatePoolK));
    for (const item of res) {
      const existing = mergedById.get(item.chunk.id);
      if (!existing) {
        mergedById.set(item.chunk.id, { ...item, rrfRank: item.rank });
      } else {
        // Reward chunks retrieved across multiple sub-questions without losing best individual score
        existing.denseScore = Math.max(existing.denseScore, item.denseScore);
        existing.bm25Score = Math.max(existing.bm25Score, item.bm25Score);
        existing.rrfScore = Number((existing.rrfScore + item.rrfScore * 0.45).toFixed(5));
      }
    }
  }

  const candidatePool = Array.from(mergedById.values()).sort(
    (a, b) => b.rrfScore - a.rrfScore || b.denseScore - a.denseScore
  );

  const finalRetrieved = enableRerank
    ? rerankCandidates(question, candidatePool, clampedK, queries)
    : candidatePool.slice(0, clampedK).map((item, idx) => ({
        ...item,
        rank: idx + 1,
        sourceId: `S${idx + 1}`,
      }));

  return {
    retrieved: finalRetrieved,
    baselineRetrievedPages,
    retrievalMs: Date.now() - start,
    indexChunkCount: store.config.chunkCount,
    rerankedUsed: enableRerank,
    intermediates: {
      denseTop: primaryDetailed.denseTop.slice(0, 8),
      bm25Top: primaryDetailed.bm25Top.slice(0, 8),
      rrfTop: primaryDetailed.rrfTop.slice(0, 8),
    },
  };
}

function mapVerifiedCitations(
  rawCitations: Array<{ sourceId: string; relevanceNote: string }>,
  answer: string,
  retrieved: RetrievedChunk[],
  insufficientInfo: boolean
): VerifiedCitation[] {
  if (insufficientInfo) return [];

  const bySourceId = new Map<string, RetrievedChunk>();
  for (const item of retrieved) {
    bySourceId.set(item.sourceId.toUpperCase(), item);
  }

  const seenChunks = new Set<string>();
  const verified: VerifiedCitation[] = [];

  for (const c of rawCitations) {
    const match = bySourceId.get(c.sourceId.toUpperCase());
    if (!match || seenChunks.has(match.chunk.id)) continue;
    seenChunks.add(match.chunk.id);
    verified.push({
      sourceId: match.sourceId,
      chunkId: match.chunk.id,
      section: match.chunk.section,
      subsection: match.chunk.subsection,
      pageNumber: match.chunk.pageNumber,
      pdfPage: match.chunk.pdfPage,
      chunkType: match.chunk.chunkType,
      excerpt: buildCleanExcerpt(match.chunk.text, 480),
      relevanceNote: c.relevanceNote || undefined,
      denseScore: match.denseScore,
      bm25Score: match.bm25Score,
      rrfScore: match.rrfScore,
      rerankScore: match.rerankScore,
      supportStatus: 'supported',
    });
  }

  // Fallback recovery if inline [S#] markers exist in answer text
  if (verified.length === 0) {
    const inlineMatches = answer.match(/\[(S\d+)\]/gi) ?? [];
    for (const token of inlineMatches) {
      const sid = token.replace(/[\[\]]/g, '').toUpperCase();
      const match = bySourceId.get(sid);
      if (!match || seenChunks.has(match.chunk.id)) continue;
      seenChunks.add(match.chunk.id);
      verified.push({
        sourceId: match.sourceId,
        chunkId: match.chunk.id,
        section: match.chunk.section,
        subsection: match.chunk.subsection,
        pageNumber: match.chunk.pageNumber,
        pdfPage: match.chunk.pdfPage,
        chunkType: match.chunk.chunkType,
        excerpt: buildCleanExcerpt(match.chunk.text, 480),
        denseScore: match.denseScore,
        bm25Score: match.bm25Score,
        rrfScore: match.rrfScore,
        rerankScore: match.rerankScore,
        supportStatus: 'supported',
      });
    }
  }

  return verified;
}

/**
 * Upgraded end-to-end genuine RAG pipeline:
 *  1. Prompt injection & input sanitization
 *  2. Safe follow-up query rewriting & multi-part decomposition (when needed)
 *  3. Hybrid retrieval (Dense Cosine + BM25 + RRF) across primary + sub-queries
 *  4. Deterministic second-stage reranking (phrase + heading + numeric-range signals)
 *  5. Heuristic evidence tier assessment (relevant / partially_relevant / insufficient)
 *  6. Delimited grounded generation via Gemini (gemini-helium, store: false)
 *  7. Claim-level citation verification with automatic single retry on invalid citation IDs
 */
export async function answerQuestion(
  rawQuestion: string,
  options?: {
    topK?: number;
    history?: ConversationTurn[];
    enableRerank?: boolean;
    skipPlanning?: boolean;
    onIntermediates?: (lists: {
      denseTop: Array<{ chunkId: string; pageNumber: number; section: string; denseScore: number; rank: number }>;
      bm25Top: Array<{ chunkId: string; pageNumber: number; section: string; bm25Score: number; rank: number }>;
      rrfTop: Array<{ chunkId: string; pageNumber: number; section: string; rrfScore: number; denseScore: number; bm25Score: number; rank: number }>;
    }) => void;
  }
): Promise<RagResponse> {
  const totalStart = Date.now();
  const topK = options?.topK ?? 8;
  const security = assessPromptInjection(rawQuestion);
  const cleanQuestion = security.sanitizedInput;
  const safeHistory = sanitizeConversationHistory(options?.history);

  // Step 1: Safe query rewriting / decomposition (skipped for standalone simple queries)
  const queryPlan = options?.skipPlanning
    ? {
        originalQuestion: cleanQuestion,
        rewrittenQuestion: cleanQuestion,
        wasRewritten: false,
        isMultiPart: false,
        subQueries: [cleanQuestion],
        isAmbiguous: false,
      }
    : await planQueryWithContext(cleanQuestion, safeHistory);

  // Step 2: Hybrid retrieval + optional deterministic reranker
  const retrievalQueries = queryPlan.isMultiPart
    ? queryPlan.subQueries
    : [queryPlan.rewrittenQuestion];

  const {
    retrieved,
    baselineRetrievedPages,
    retrievalMs,
    indexChunkCount,
    rerankedUsed,
    intermediates,
  } = await retrievePassages(queryPlan.rewrittenQuestion, topK, {
    subQueries: retrievalQueries,
    enableRerank: options?.enableRerank ?? true,
  });

  if (intermediates && options?.onIntermediates) {
    options.onIntermediates(intermediates);
  }

  // Step 3: Heuristic retrieval quality assessment
  const retrievalAssessment = assessRetrievalEvidence(retrieved);

  // Intelligent hard refusal ONLY when retrieval signal is truly below minimum floor AND not adversarial query needing rule citation
  if (retrievalAssessment.tier === 'insufficient' && !security.promptInjectionDetected) {
    return {
      question: cleanQuestion,
      answer:
        "I couldn't find that in the current **KLH_Document.pdf** academic regulations handbook. This document focuses exclusively on Y25 B.Tech. AI & Data Science academic policies and doesn't include a general university overview or topics outside those regulations.\n\nYou can ask me about areas covered in the handbook, such as attendance and condonation, examination eligibility, absolute and relative grading, credits and registration, minor or double major options, branch transfer, malpractice, or plagiarism.",
      insufficientInfo: true,
      confidence: 'none',
      evidenceTier: 'insufficient',
      retrievalAssessment,
      queryPlan,
      security,
      citationVerification: {
        status: 'not_applicable',
        totalClaims: 0,
        citedClaims: 0,
        supportedClaims: 0,
        missingCitationCount: 0,
        invalidCitationIds: [],
        weaklySupportedCount: 0,
        claims: [],
      },
      suggestedFollowUps: [],
      citations: [],
      retrieved: retrieved.map((r) => ({ ...r, usedInAnswer: false })),
      baselineRetrievedPages,
      rerankedUsed,
      retrievalMs,
      generationMs: 0,
      totalMs: Date.now() - totalStart,
      model: GENERATION_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      indexChunkCount,
    };
  }

  // Step 4: Grounded generation with delimited <evidence> blocks
  const genStart = Date.now();
  const prompt = buildRagPrompt(cleanQuestion, retrieved, {
    evidenceTier: retrievalAssessment.tier,
    queryPlan,
    promptInjectionDetected: security.promptInjectionDetected,
  });

  let generated = await generateGroundedAnswer(prompt);
  let citations = mapVerifiedCitations(
    generated.citations,
    generated.answer,
    retrieved,
    generated.insufficientInfo
  );
  let citationVerification = verifyClaimCitations(
    generated.answer,
    citations,
    retrieved,
    generated.insufficientInfo
  );

  // Step 5: Safe single retry if model emitted any invalid/unretrieved source ID
  if (!generated.insufficientInfo && citationVerification.invalidCitationIds.length > 0) {
    const retryPrompt = `${prompt}\n\nCORRECTION: Your previous draft cited invalid source ID(s): ${citationVerification.invalidCitationIds.join(', ')}. Use ONLY valid <evidence id="S#"> IDs provided above (S1..S${retrieved.length}), or set insufficientInfo=true if unsupported.`;
    generated = await generateGroundedAnswer(retryPrompt);
    citations = mapVerifiedCitations(
      generated.citations,
      generated.answer,
      retrieved,
      generated.insufficientInfo
    );
    citationVerification = verifyClaimCitations(
      generated.answer,
      citations,
      retrieved,
      generated.insufficientInfo
    );
  }

  const generationMs = Date.now() - genStart;
  const usedChunkIds = new Set(citations.map((c) => c.chunkId));
  const annotatedRetrieved = retrieved.map((r) => ({
    ...r,
    usedInAnswer: usedChunkIds.has(r.chunk.id),
  }));

  // Mark individual citation support status from claim checks
  const weakIds = new Set(
    citationVerification.claims
      .filter((cl) => cl.status === 'weak_support')
      .flatMap((cl) => cl.validSourceIds)
  );
  const annotatedCitations = citations.map((c) => ({
    ...c,
    supportStatus: weakIds.has(c.sourceId) ? ('weak' as const) : ('supported' as const),
  }));

  return {
    question: cleanQuestion,
    answer: generated.answer,
    insufficientInfo: generated.insufficientInfo,
    confidence: generated.confidence,
    evidenceTier: generated.insufficientInfo ? 'insufficient' : retrievalAssessment.tier,
    retrievalAssessment,
    queryPlan,
    security,
    citationVerification,
    suggestedFollowUps: generated.suggestedFollowUps,
    citations: annotatedCitations,
    retrieved: annotatedRetrieved,
    baselineRetrievedPages,
    rerankedUsed,
    retrievalMs,
    generationMs,
    totalMs: Date.now() - totalStart,
    model: generated.modelUsed,
    embeddingModel: EMBEDDING_MODEL,
    indexChunkCount,
  };
}
