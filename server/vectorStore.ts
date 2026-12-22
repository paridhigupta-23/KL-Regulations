import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  buildChunksFromPages,
  DEFAULT_CHUNK_OVERLAP_CHARS,
  DEFAULT_CHUNK_TARGET_CHARS,
} from '../src/rag/chunking.ts';
import {
  buildBm25Stats,
  type Bm25Stats,
  cosineSimilarity,
  reciprocalRankFusion,
  scoreBm25,
} from '../src/rag/vectorMath.ts';
import type {
  ChunkRecord,
  EmbeddedChunk,
  IndexConfig,
  RetrievedChunk,
  StoredVectorIndex,
} from '../src/types/rag.ts';
import { EMBEDDING_MODEL, embedTexts } from './geminiClient.ts';
import { extractPdfDocument } from './pdfExtractor.ts';

export const DEFAULT_PDF_PATH = path.resolve('public/assets/aistudio/Problem_1_KLH_Document_5de2bb56.pdf');
export const VECTOR_STORE_PATH = path.resolve('data/vector_store.json');

function computeFileSha256(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export class PersistentVectorStore {
  private index: StoredVectorIndex | null = null;
  private bm25Stats: Bm25Stats | null = null;
  private initPromise: Promise<StoredVectorIndex> | null = null;

  get isLoaded(): boolean {
    return this.index !== null;
  }

  get config(): IndexConfig | null {
    return this.index?.config ?? null;
  }

  get chunks(): ChunkRecord[] {
    if (!this.index) return [];
    return this.index.chunks.map(({ embedding: _embedding, ...rest }) => rest);
  }

  private loadFromDisk(): StoredVectorIndex | null {
    if (!fs.existsSync(VECTOR_STORE_PATH)) return null;
    try {
      const raw = fs.readFileSync(VECTOR_STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as StoredVectorIndex;
      if (
        !parsed?.config ||
        !Array.isArray(parsed.chunks) ||
        parsed.chunks.length === 0 ||
        !Array.isArray(parsed.chunks[0]?.embedding)
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private saveToDisk(store: StoredVectorIndex): void {
    fs.mkdirSync(path.dirname(VECTOR_STORE_PATH), { recursive: true });
    fs.writeFileSync(VECTOR_STORE_PATH, JSON.stringify(store), 'utf-8');
  }

  private isStoreFresh(existing: StoredVectorIndex, pdfSha256: string): boolean {
    return (
      existing.config.pdfSha256 === pdfSha256 &&
      existing.config.embeddingModel === EMBEDDING_MODEL &&
      existing.config.chunkTargetChars === DEFAULT_CHUNK_TARGET_CHARS &&
      existing.config.chunkOverlapChars === DEFAULT_CHUNK_OVERLAP_CHARS &&
      existing.chunks.length > 0
    );
  }

  async ensureLoaded(options?: { forceReingest?: boolean }): Promise<StoredVectorIndex> {
    if (this.index && !options?.forceReingest) {
      return this.index;
    }
    if (this.initPromise && !options?.forceReingest) {
      return this.initPromise;
    }

    this.initPromise = this._loadOrBuild(Boolean(options?.forceReingest));
    try {
      return await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async _loadOrBuild(forceReingest: boolean): Promise<StoredVectorIndex> {
    if (!fs.existsSync(DEFAULT_PDF_PATH)) {
      throw new Error(`KLH document PDF not found at ${DEFAULT_PDF_PATH}`);
    }

    const pdfSha256 = computeFileSha256(DEFAULT_PDF_PATH);

    if (!forceReingest) {
      const existing = this.loadFromDisk();
      if (existing && this.isStoreFresh(existing, pdfSha256)) {
        this.index = existing;
        this.bm25Stats = buildBm25Stats(existing.chunks);
        console.log(
          `[VectorStore] Loaded cached index: ${existing.chunks.length} chunks, ${existing.config.pageCount} pages, ${existing.config.tableCount} tables.`
        );
        return existing;
      }
    }

    console.log('[VectorStore] Extracting KLH_Document.pdf (text, headings, tables)...');
    const pages = await extractPdfDocument(DEFAULT_PDF_PATH);
    const totalTables = pages.reduce((acc, p) => acc + p.tableCount, 0);
    const chunks = buildChunksFromPages(pages, {
      targetChars: DEFAULT_CHUNK_TARGET_CHARS,
      overlapChars: DEFAULT_CHUNK_OVERLAP_CHARS,
    });

    console.log(
      `[VectorStore] Extracted ${pages.length} pages, ${totalTables} tables, built ${chunks.length} chunks. Generating embeddings via ${EMBEDDING_MODEL}...`
    );

    const textsToEmbed = chunks.map((c) => c.text);
    const embeddings = await embedTexts(textsToEmbed, 16);

    const embeddedChunks: EmbeddedChunk[] = chunks.map((chunk, i) => ({
      ...chunk,
      embedding: embeddings[i],
    }));

    const store: StoredVectorIndex = {
      config: {
        sourcePdf: 'KLH_Document.pdf',
        pdfSha256,
        embeddingModel: EMBEDDING_MODEL,
        chunkTargetChars: DEFAULT_CHUNK_TARGET_CHARS,
        chunkOverlapChars: DEFAULT_CHUNK_OVERLAP_CHARS,
        createdAt: new Date().toISOString(),
        pageCount: pages.length,
        tableCount: totalTables,
        chunkCount: embeddedChunks.length,
      },
      chunks: embeddedChunks,
    };

    this.saveToDisk(store);
    this.index = store;
    this.bm25Stats = buildBm25Stats(embeddedChunks);

    console.log(
      `[VectorStore] Saved persistent vector store to ${VECTOR_STORE_PATH} (${embeddedChunks.length} chunks).`
    );
    return store;
  }

  /**
   * Performs genuine hybrid retrieval:
   *  - Dense cosine similarity against gemini-embedding-2 vectors
   *  - BM25 lexical scoring tuned for exact regulation terms/percentages
   *  - Reciprocal Rank Fusion (RRF)
   */
  search(query: string, queryEmbedding: number[], topK = 8): RetrievedChunk[] {
    if (!this.index || !this.bm25Stats) {
      throw new Error('Vector store is not loaded.');
    }

    const denseScores = new Map<string, number>();
    for (const chunk of this.index.chunks) {
      denseScores.set(chunk.id, cosineSimilarity(queryEmbedding, chunk.embedding));
    }

    const bm25Scores = scoreBm25(query, this.bm25Stats);
    const plainChunks = this.index.chunks.map(({ embedding: _e, ...rest }) => rest);

    return reciprocalRankFusion(plainChunks, denseScores, bm25Scores, topK, {
      rrfK: 40,
      denseWeight: 1.15,
      bm25Weight: 0.95,
    });
  }

  getEmbeddedChunks(): EmbeddedChunk[] {
    if (!this.index) return [];
    return this.index.chunks;
  }

  /**
   * Returns genuine intermediate Dense-only, BM25-only, and fused RRF rankings
   * for the Faculty AI Retrieval Trace inspector.
   */
  searchDetailed(
    query: string,
    queryEmbedding: number[],
    topK = 8
  ): {
    fused: RetrievedChunk[];
    denseTop: Array<{ chunkId: string; pageNumber: number; section: string; denseScore: number; rank: number }>;
    bm25Top: Array<{ chunkId: string; pageNumber: number; section: string; bm25Score: number; rank: number }>;
    rrfTop: Array<{ chunkId: string; pageNumber: number; section: string; rrfScore: number; denseScore: number; bm25Score: number; rank: number }>;
  } {
    if (!this.index || !this.bm25Stats) {
      throw new Error('Vector store is not loaded.');
    }

    const denseScores = new Map<string, number>();
    for (const chunk of this.index.chunks) {
      denseScores.set(chunk.id, cosineSimilarity(queryEmbedding, chunk.embedding));
    }

    const bm25Scores = scoreBm25(query, this.bm25Stats);
    const plainChunks = this.index.chunks.map(({ embedding: _e, ...rest }) => rest);

    const denseTop = [...plainChunks]
      .sort((a, b) => (denseScores.get(b.id) ?? -1) - (denseScores.get(a.id) ?? -1))
      .slice(0, topK)
      .map((chunk, idx) => ({
        chunkId: chunk.id,
        pageNumber: chunk.pageNumber,
        section: chunk.section,
        denseScore: Number((denseScores.get(chunk.id) ?? 0).toFixed(4)),
        rank: idx + 1,
      }));

    const bm25Top = [...plainChunks]
      .filter((c) => (bm25Scores.get(c.id) ?? 0) > 0)
      .sort((a, b) => (bm25Scores.get(b.id) ?? 0) - (bm25Scores.get(a.id) ?? 0))
      .slice(0, topK)
      .map((chunk, idx) => ({
        chunkId: chunk.id,
        pageNumber: chunk.pageNumber,
        section: chunk.section,
        bm25Score: Number((bm25Scores.get(chunk.id) ?? 0).toFixed(4)),
        rank: idx + 1,
      }));

    const fused = reciprocalRankFusion(plainChunks, denseScores, bm25Scores, topK, {
      rrfK: 40,
      denseWeight: 1.15,
      bm25Weight: 0.95,
    });

    const rrfTop = fused.slice(0, topK).map((item, idx) => ({
      chunkId: item.chunk.id,
      pageNumber: item.chunk.pageNumber,
      section: item.chunk.section,
      rrfScore: item.rrfScore,
      denseScore: item.denseScore,
      bm25Score: item.bm25Score,
      rank: idx + 1,
    }));

    return { fused, denseTop, bm25Top, rrfTop };
  }
}

export const vectorStore = new PersistentVectorStore();

