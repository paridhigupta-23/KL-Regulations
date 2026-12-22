import type { ChunkRecord, RetrievedChunk } from '../types/rag';
import type { RetrievalMode } from '../types/platform';
import {
  buildBm25Stats,
  cosineSimilarity,
  reciprocalRankFusion,
  scoreBm25,
} from './vectorMath';
import { rerankCandidates } from './reranker';

export interface VectorizedChunk extends ChunkRecord {
  embedding: number[];
}

export interface SingleModeResult {
  mode: RetrievalMode;
  ranked: RetrievedChunk[];
  pages: number[];
  latencyMs: number;
}

/**
 * Pure, deterministic 4-way retrieval comparison running on actual indexed vectors
 * and BM25 stats from data/vector_store.json:
 *   1. Dense vector retrieval (cosine similarity only)
 *   2. BM25 lexical retrieval only
 *   3. Hybrid RRF (Dense + BM25)
 *   4. Hybrid RRF + deterministic second-stage reranker
 */
export function compareRetrievalModes(
  query: string,
  queryEmbedding: number[] | null,
  chunks: VectorizedChunk[],
  topK = 8
): Record<RetrievalMode, SingleModeResult> {
  const plainChunks: ChunkRecord[] = chunks.map(({ embedding: _e, ...rest }) => rest);
  const bm25Stats = buildBm25Stats(plainChunks);

  // 1. Dense only
  const denseStart = Date.now();
  const denseScores = new Map<string, number>();
  if (queryEmbedding && queryEmbedding.length > 0) {
    for (const chunk of chunks) {
      denseScores.set(chunk.id, cosineSimilarity(queryEmbedding, chunk.embedding));
    }
  }
  const denseSorted = [...plainChunks].sort(
    (a, b) => (denseScores.get(b.id) ?? -1) - (denseScores.get(a.id) ?? -1)
  );
  const denseRanked: RetrievedChunk[] = denseSorted.slice(0, topK).map((chunk, idx) => ({
    sourceId: `S${idx + 1}`,
    chunk,
    denseScore: Number((denseScores.get(chunk.id) ?? 0).toFixed(4)),
    bm25Score: 0,
    rrfScore: 0,
    rank: idx + 1,
  }));
  const denseMs = Date.now() - denseStart;

  // 2. BM25 only
  const bm25Start = Date.now();
  const bm25Scores = scoreBm25(query, bm25Stats);
  const bm25Sorted = [...plainChunks]
    .filter((c) => (bm25Scores.get(c.id) ?? 0) > 0)
    .sort((a, b) => (bm25Scores.get(b.id) ?? 0) - (bm25Scores.get(a.id) ?? 0));
  const bm25Ranked: RetrievedChunk[] = bm25Sorted.slice(0, topK).map((chunk, idx) => ({
    sourceId: `S${idx + 1}`,
    chunk,
    denseScore: 0,
    bm25Score: Number((bm25Scores.get(chunk.id) ?? 0).toFixed(4)),
    rrfScore: 0,
    rank: idx + 1,
  }));
  const bm25Ms = Date.now() - bm25Start;

  // 3. Hybrid RRF
  const rrfStart = Date.now();
  const poolK = Math.max(topK + 6, 14);
  const rrfPool = reciprocalRankFusion(plainChunks, denseScores, bm25Scores, poolK, {
    rrfK: 40,
    denseWeight: 1.15,
    bm25Weight: 0.95,
  });
  const rrfRanked = rrfPool.slice(0, topK);
  const rrfMs = Date.now() - rrfStart;

  // 4. Hybrid RRF + deterministic reranker
  const rerankStart = Date.now();
  const reranked = rerankCandidates(query, rrfPool, topK, [query]);
  const rerankMs = rrfMs + (Date.now() - rerankStart);

  return {
    dense: {
      mode: 'dense',
      ranked: denseRanked,
      pages: denseRanked.map((r) => r.chunk.pageNumber),
      latencyMs: denseMs,
    },
    bm25: {
      mode: 'bm25',
      ranked: bm25Ranked,
      pages: bm25Ranked.map((r) => r.chunk.pageNumber),
      latencyMs: bm25Ms,
    },
    hybrid_rrf: {
      mode: 'hybrid_rrf',
      ranked: rrfRanked,
      pages: rrfRanked.map((r) => r.chunk.pageNumber),
      latencyMs: rrfMs,
    },
    hybrid_rrf_rerank: {
      mode: 'hybrid_rrf_rerank',
      ranked: reranked,
      pages: reranked.map((r) => r.chunk.pageNumber),
      latencyMs: rerankMs,
    },
  };
}
