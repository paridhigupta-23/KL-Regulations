import type { ChunkRecord, RetrievedChunk } from '../types/rag.ts';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'into',
  'and', 'or', 'but', 'if', 'then', 'than', 'that', 'this', 'these', 'those',
  'it', 'its', 'my', 'your', 'our', 'their', 'his', 'her', 'i', 'me', 'we',
  'you', 'they', 'them', 'do', 'does', 'did', 'can', 'could', 'will', 'would',
  'shall', 'should', 'may', 'might', 'must', 'have', 'has', 'had', 'what',
  'which', 'who', 'whom', 'when', 'where', 'why', 'how', 'about', 'also',
  'not', 'no', 'any', 'all', 'some', 'such', 'get', 'take', 'make', 'affect',
]);

export function normalizeVector(vector: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vector.length; i++) {
    sumSq += vector[i] * vector[i];
  }
  const mag = Math.sqrt(sumSq);
  if (mag === 0) return vector.slice();
  const out = new Array<number>(vector.length);
  for (let i = 0; i < vector.length; i++) {
    out[i] = vector[i] / mag;
  }
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Tokenizer tuned for academic regulation queries:
 * preserves percentages (72%, 85%), decimals (6.75, 7.75), hyphenated codes (l-t-p-s),
 * grade letters, and common spelling variants (unauthorised -> unauthorized).
 */
export function tokenizeForBm25(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/unauthorised/g, 'unauthorized')
    .replace(/authorised/g, 'authorized')
    .replace(/counselling/g, 'counseling')
    .replace(/honours/g, 'honors')
    .replace(/programme/g, 'program')
    .replace(/l-t-p-s/g, 'ltps')
    .replace(/sem-end|semester-end|sem end/g, 'semester end')
    .replace(/sem-in|semester-in|sem in/g, 'semester in')
    .replace(/re-evaluation/g, 'reevaluation')
    .replace(/pre-requisite/g, 'prerequisite')
    .replace(/(\d+(?:\.\d+)?)\s*%/g, '$1pct');

  const rawTokens = normalized.match(/[a-z0-9]+(?:\.[0-9]+)?/g) ?? [];
  return rawTokens.filter((tok) => {
    if (STOP_WORDS.has(tok)) return false;
    if (tok.length === 1 && !/^[0-9ofpb]$/.test(tok)) return false;
    return true;
  });
}

export interface Bm25Stats {
  avgDocLen: number;
  docFreq: Map<string, number>;
  docTokens: Map<string, string[]>;
  docLens: Map<string, number>;
  totalDocs: number;
}

export function buildBm25Stats(chunks: ChunkRecord[]): Bm25Stats {
  const docFreq = new Map<string, number>();
  const docTokens = new Map<string, string[]>();
  const docLens = new Map<string, number>();
  let totalLen = 0;

  for (const chunk of chunks) {
    const tokens = tokenizeForBm25(
      `${chunk.section} ${chunk.subsection ?? ''} ${chunk.text}`
    );
    docTokens.set(chunk.id, tokens);
    docLens.set(chunk.id, tokens.length);
    totalLen += tokens.length;

    const unique = new Set(tokens);
    for (const term of unique) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
  }

  return {
    avgDocLen: chunks.length > 0 ? totalLen / chunks.length : 1,
    docFreq,
    docTokens,
    docLens,
    totalDocs: chunks.length,
  };
}

export function scoreBm25(
  query: string,
  stats: Bm25Stats,
  k1 = 1.5,
  b = 0.75
): Map<string, number> {
  const queryTokens = tokenizeForBm25(query);
  const scores = new Map<string, number>();
  if (queryTokens.length === 0) return scores;

  // Also check explicit numeric percentage tokens (e.g. 72 -> match 70-79 range text? Keep purely statistical!)
  for (const [docId, tokens] of stats.docTokens.entries()) {
    const tf = new Map<string, number>();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + 1);
    }
    const dl = stats.docLens.get(docId) ?? 1;

    let score = 0;
    for (const term of queryTokens) {
      const freq = tf.get(term) ?? 0;
      if (freq === 0) continue;
      const df = stats.docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (stats.totalDocs - df + 0.5) / (df + 0.5));
      const denom = freq + k1 * (1 - b + (b * dl) / stats.avgDocLen);
      score += idf * ((freq * (k1 + 1)) / denom);
    }

    if (score > 0) {
      scores.set(docId, score);
    }
  }

  return scores;
}

/**
 * Fuses dense semantic similarity rankings with BM25 lexical rankings using
 * Reciprocal Rank Fusion (RRF), rewarding chunks that rank strongly under both.
 */
export function reciprocalRankFusion(
  chunks: ChunkRecord[],
  denseScores: Map<string, number>,
  bm25Scores: Map<string, number>,
  topK = 8,
  options?: { rrfK?: number; denseWeight?: number; bm25Weight?: number }
): RetrievedChunk[] {
  const rrfK = options?.rrfK ?? 40;
  const denseWeight = options?.denseWeight ?? 1.15;
  const bm25Weight = options?.bm25Weight ?? 0.95;

  const denseRanked = [...chunks]
    .sort((a, b) => (denseScores.get(b.id) ?? -1) - (denseScores.get(a.id) ?? -1));
  const bm25Ranked = [...chunks]
    .filter((c) => (bm25Scores.get(c.id) ?? 0) > 0)
    .sort((a, b) => (bm25Scores.get(b.id) ?? 0) - (bm25Scores.get(a.id) ?? 0));

  const denseRankMap = new Map<string, number>();
  denseRanked.forEach((c, idx) => denseRankMap.set(c.id, idx + 1));

  const bm25RankMap = new Map<string, number>();
  bm25Ranked.forEach((c, idx) => bm25RankMap.set(c.id, idx + 1));

  const scored = chunks.map((chunk) => {
    const dRank = denseRankMap.get(chunk.id) ?? chunks.length;
    const bRank = bm25RankMap.get(chunk.id);
    const dScore = denseScores.get(chunk.id) ?? 0;
    const bScore = bm25Scores.get(chunk.id) ?? 0;

    let rrf = denseWeight / (rrfK + dRank);
    if (bRank !== undefined) {
      rrf += bm25Weight / (rrfK + bRank);
    }

    return {
      chunk,
      denseScore: dScore,
      bm25Score: bScore,
      rrfScore: rrf,
    };
  });

  scored.sort((a, b) => b.rrfScore - a.rrfScore || b.denseScore - a.denseScore);

  return scored.slice(0, topK).map((item, idx) => ({
    sourceId: `S${idx + 1}`,
    chunk: item.chunk,
    denseScore: Number(item.denseScore.toFixed(4)),
    bm25Score: Number(item.bm25Score.toFixed(4)),
    rrfScore: Number(item.rrfScore.toFixed(5)),
    rank: idx + 1,
  }));
}
