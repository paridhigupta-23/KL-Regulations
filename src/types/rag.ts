export type ChunkType = 'text' | 'table' | 'faq' | 'mixed';

export type EvidenceTier = 'relevant' | 'partially_relevant' | 'insufficient';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ExtractedBlock {
  type: 'heading' | 'text' | 'table';
  text: string;
  heading?: string;
}

export interface DocumentPage {
  pdfPage: number;
  printedPage: number;
  headerText: string;
  blocks: ExtractedBlock[];
  rawText: string;
  tableCount: number;
}

export interface ChunkRecord {
  id: string;
  pageNumber: number; // Printed page number in KLH_Document.pdf (2–29)
  pdfPage: number; // 1-indexed PDF page number (1–28)
  section: string;
  subsection?: string;
  chunkType: ChunkType;
  chunkIndexOnPage: number;
  text: string;
  charCount: number;
  approxTokens: number;
  hasTable: boolean;
}

export interface EmbeddedChunk extends ChunkRecord {
  embedding: number[];
}

export interface IndexConfig {
  sourcePdf: string;
  pdfSha256: string;
  embeddingModel: string;
  chunkTargetChars: number;
  chunkOverlapChars: number;
  createdAt: string;
  pageCount: number;
  tableCount: number;
  chunkCount: number;
}

export interface StoredVectorIndex {
  config: IndexConfig;
  chunks: EmbeddedChunk[];
}

export interface RetrievedChunk {
  sourceId: string; // S1, S2, ...
  chunk: ChunkRecord;
  denseScore: number; // Cosine similarity [-1, 1]
  bm25Score: number; // Lexical relevance
  rrfScore: number; // Reciprocal Rank Fusion score
  rrfRank?: number; // Original rank before reranking
  rerankScore?: number; // Second-stage rerank score
  rerankSignals?: {
    phraseBonus: number;
    headingBonus: number;
    numericRangeBonus: number;
    tokenCoverage: number;
  };
  usedInAnswer?: boolean;
  rank: number;
}

export interface VerifiedCitation {
  sourceId: string;
  chunkId: string;
  section: string;
  subsection?: string;
  pageNumber: number;
  pdfPage: number;
  chunkType: ChunkType;
  excerpt: string;
  relevanceNote?: string;
  denseScore: number;
  bm25Score: number;
  rrfScore: number;
  rerankScore?: number;
  supportStatus?: 'supported' | 'weak' | 'unverified';
}

export interface ClaimVerificationItem {
  claimText: string;
  citedSourceIds: string[];
  validSourceIds: string[];
  invalidSourceIds: string[];
  status: 'supported' | 'weak_support' | 'missing_citation' | 'invalid_citation';
  overlapScore: number;
}

export interface CitationVerificationReport {
  status: 'verified' | 'partial' | 'unverified' | 'not_applicable';
  totalClaims: number;
  citedClaims: number;
  supportedClaims: number;
  missingCitationCount: number;
  invalidCitationIds: string[];
  weaklySupportedCount: number;
  claims: ClaimVerificationItem[];
}

export interface QueryPlan {
  originalQuestion: string;
  rewrittenQuestion: string;
  wasRewritten: boolean;
  isMultiPart: boolean;
  subQueries: string[];
  isAmbiguous: boolean;
  clarificationNote?: string;
}

export interface SecurityAssessment {
  promptInjectionDetected: boolean;
  matchedSignals: string[];
  sanitizedInput: string;
}

export interface RetrievalAssessment {
  tier: EvidenceTier;
  reason: string;
  topDenseScore: number;
  topBm25Score: number;
  topRerankScore: number;
  relevantCandidateCount: number;
  thresholds: {
    strongDense: number;
    partialDense: number;
    weakDense: number;
    strongBm25: number;
    partialBm25: number;
  };
}

export interface RagResponse {
  question: string;
  answer: string;
  insufficientInfo: boolean;
  confidence: 'high' | 'medium' | 'low' | 'none';
  evidenceTier: EvidenceTier;
  retrievalAssessment: RetrievalAssessment;
  queryPlan: QueryPlan;
  security: SecurityAssessment;
  citationVerification: CitationVerificationReport;
  suggestedFollowUps: string[];
  citations: VerifiedCitation[];
  retrieved: RetrievedChunk[];
  baselineRetrievedPages?: number[];
  rerankedUsed: boolean;
  retrievalMs: number;
  generationMs: number;
  totalMs: number;
  model: string;
  embeddingModel: string;
  indexChunkCount: number;
  error?: string;
}

export interface SystemStatus {
  ready: boolean;
  sourceDocument: string;
  pageCount: number;
  tableCount: number;
  chunkCount: number;
  embeddingModel: string;
  generationModel: string;
  chunkTargetChars: number;
  chunkOverlapChars: number;
  lastIndexedAt: string | null;
  pdfSha256Short: string | null;
  geminiConfigured: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  rag?: RagResponse;
  error?: string;
  isLoading?: boolean;
}

export type EvaluationCategory =
  | 'compulsory'
  | 'unseen'
  | 'out_of_scope'
  | 'paraphrased'
  | 'multi_part'
  | 'ambiguous'
  | 'adversarial'
  | 'unsupported'
  | 'citation_check';

export interface EvaluationItem {
  id: string;
  category: EvaluationCategory;
  question: string;
  expectedBehavior?: string;
  expectedPages?: number[];
  answer: string;
  insufficientInfo: boolean;
  confidence: 'high' | 'medium' | 'low' | 'none';
  evidenceTier?: EvidenceTier;
  citedPages: number[];
  citedSections: string[];
  retrievedPages?: number[];
  baselineRetrievedPages?: number[];
  retrievedCount?: number;
  topScoreDense: number;
  topScoreBm25: number;
  topScoreRerank?: number;
  totalMs: number;
  pageCitationHit?: boolean;
  outOfScopeHandled?: boolean;
  passed?: boolean;
  actualOutcome?: string;
  citationVerification?: CitationVerificationReport;
  promptInjectionDetected?: boolean;
  retrievalMetrics?: {
    precisionAtK: number;
    recallAtK: number;
    reciprocalRank: number;
  };
  baselineRetrievalMetrics?: {
    precisionAtK: number;
    recallAtK: number;
    reciprocalRank: number;
  };
  citations: VerifiedCitation[];
}

export interface RetrievalAblationMetrics {
  sampleSize: number;
  k: number;
  precisionAtK: number;
  recallAtK: number;
  mrr: number;
  pageHitRate: number;
}

export interface EvaluationSummary {
  totalEvaluated: number;
  passedCount: number;
  failedCount: number;
  compulsoryTotal: number;
  compulsoryAnswered: number;
  compulsoryPageCitationHits: number;
  unseenTotal: number;
  unseenAnswered: number;
  outOfScopeTotal: number;
  outOfScopeProperlyRefused: number;
  successfulAnswerRate: number;
  citationAccuracy: number;
  answerFaithfulness: number;
  correctRefusalRate: number;
  avgLatencyMs: number;
  retrievalBaseline?: RetrievalAblationMetrics;
  retrievalImproved?: RetrievalAblationMetrics;
}

export interface EvaluationReport {
  generatedAt: string;
  embeddingModel: string;
  generationModel: string;
  pipelineVersion?: string;
  chunkCount: number;
  summary: EvaluationSummary;
  results: EvaluationItem[];
}

export interface BaselineEvaluationReport {
  generatedAt: string;
  embeddingModel: string;
  generationModel: string;
  chunkCount: number;
  summary: {
    compulsoryTotal: number;
    compulsoryAnswered: number;
    compulsoryPageCitationHits: number;
    unseenTotal: number;
    unseenAnswered: number;
    outOfScopeTotal: number;
    outOfScopeProperlyRefused: number;
    avgLatencyMs: number;
  };
  results: Array<{
    id: string;
    category: string;
    question: string;
    citedPages: number[];
    insufficientInfo: boolean;
    totalMs: number;
    pageCitationHit?: boolean;
    outOfScopeHandled?: boolean;
  }>;
}

export interface AnalyticsPayload {
  current: EvaluationReport | null;
  baseline: BaselineEvaluationReport | null;
  comparisonAvailable: boolean;
}
