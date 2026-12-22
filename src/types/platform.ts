import type {
  ChunkRecord,
  CitationVerificationReport,
  ConversationTurn,
  EvidenceTier,
  QueryPlan,
  RagResponse,
  RetrievalAssessment,
  RetrievedChunk,
  SecurityAssessment,
  VerifiedCitation,
} from './rag';

export type UserRole = 'student' | 'faculty';

export type AuthProviderMode = 'demo' | 'oidc_unconfigured';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  authProvider: AuthProviderMode;
  department?: string;
  createdAt: string;
  privacyShareAnonymizedTrace?: boolean;
}

export interface AuthStatusPayload {
  providerMode: AuthProviderMode;
  facultySetupRequired: boolean;
  facultyEnvConfigured: boolean;
  demoStudentEnabled: boolean;
  ssoConfigured: boolean;
  ssoProviderLabel: string;
}

export interface SavedAnswerRecord {
  id: string;
  userId: string;
  question: string;
  answer: string;
  citations: VerifiedCitation[];
  createdAt: string;
  note?: string;
  regulationId?: string;
}

export interface ScenarioLabResponse {
  scenario: string;
  rag: RagResponse;
  structured: {
    relevantRegulation: string;
    conditionsMentioned: string;
    exceptionsIfDocumented: string;
    notEstablishedByDocument: string;
  };
}

export interface RetrievalTraceStep {
  step: number;
  id:
    | 'original_question'
    | 'query_planning'
    | 'dense_retrieval'
    | 'bm25_retrieval'
    | 'rrf_fusion'
    | 'reranking'
    | 'evidence_selection'
    | 'answer_generation'
    | 'citation_validation'
    | 'final_result';
  title: string;
  status: 'completed' | 'skipped' | 'warning' | 'refused' | 'error';
  durationMs?: number;
  summary: string;
  available: boolean;
  details: Record<string, unknown>;
}

export interface RetrievalTraceRecord {
  id: string;
  createdAt: string;
  source: 'student_anonymized' | 'faculty_inspector' | 'evaluation' | 'scenario_lab';
  question: string;
  model: string;
  embeddingModel: string;
  evidenceTier: EvidenceTier;
  insufficientInfo: boolean;
  confidence: 'high' | 'medium' | 'low' | 'none';
  retrievalMs: number;
  generationMs: number;
  totalMs: number;
  queryPlan: QueryPlan;
  security: SecurityAssessment;
  retrievalAssessment: RetrievalAssessment;
  citationVerification: CitationVerificationReport;
  denseTopCandidates: Array<{
    chunkId: string;
    pageNumber: number;
    section: string;
    denseScore: number;
    rank: number;
  }>;
  bm25TopCandidates: Array<{
    chunkId: string;
    pageNumber: number;
    section: string;
    bm25Score: number;
    rank: number;
  }>;
  rrfTopCandidates: Array<{
    chunkId: string;
    pageNumber: number;
    section: string;
    rrfScore: number;
    denseScore: number;
    bm25Score: number;
    rank: number;
  }>;
  finalRetrieved: RetrievedChunk[];
  answer: string;
  citations: VerifiedCitation[];
  steps: RetrievalTraceStep[];
}

export interface CitationReviewNote {
  id: string;
  traceId: string;
  claimIndex: number;
  claimText: string;
  flagStatus: 'verified' | 'needs_review' | 'missing_citation' | 'invalid_citation' | 'insufficient_evidence';
  note: string;
  reviewedBy: string;
  createdAt: string;
}

export type KnowledgeGapStatus = 'open' | 'under_review' | 'resolved';

export interface KnowledgeGapRecord {
  id: string;
  normalizedQuery: string;
  sampleQuestion: string;
  refusalReason: string;
  insufficientEvidence: boolean;
  relatedSections: string[];
  relatedPages: number[];
  frequency: number;
  status: KnowledgeGapStatus;
  reviewNote?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  source: 'runtime' | 'evaluation';
}

export type FeedbackType =
  | 'helpful'
  | 'unclear'
  | 'incorrect_citation'
  | 'did_not_address'
  | 'other';

export interface FeedbackRecord {
  id: string;
  type: FeedbackType;
  comment: string;
  questionSnippet: string;
  citedPages: number[];
  insufficientInfo: boolean;
  traceId?: string;
  status: 'new' | 'reviewed' | 'resolved';
  facultyNote?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  target?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  audience: 'student' | 'faculty' | 'all';
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning';
  createdAt: string;
  readBy: string[];
}

export type RetrievalMode = 'dense' | 'bm25' | 'hybrid_rrf' | 'hybrid_rrf_rerank';

export interface RetrievalModeMetrics {
  mode: RetrievalMode;
  label: string;
  k: number;
  sampleSize: number;
  recallAtK: number;
  precisionAtK: number;
  mrr: number;
  pageHitRate: number;
  avgLatencyMs: number;
}

export interface RetrievalComparisonExample {
  id: string;
  question: string;
  expectedPages: number[];
  byMode: Record<
    RetrievalMode,
    {
      pages: number[];
      precisionAtK: number;
      recallAtK: number;
      reciprocalRank: number;
      hit: boolean;
      latencyMs: number;
    }
  >;
}

export interface RetrievalComparisonReport {
  generatedAt: string;
  k: number;
  sampleSize: number;
  source: 'live_vector_store';
  embeddingSource: 'live_api' | 'cached_vectors_or_note';
  modes: RetrievalModeMetrics[];
  examples: RetrievalComparisonExample[];
  note?: string;
}

export interface KnowledgeVersionRecord {
  id: string;
  filename: string;
  label: string;
  status: 'active' | 'staged' | 'archived';
  sha256Short: string;
  pageCount: number;
  tableCount: number;
  chunkCount: number;
  embeddingModel: string;
  uploadedAt: string;
  uploadedBy: string;
  notes?: string;
}

export interface RegulationGraphNode {
  id: string;
  label: string;
  pageLabel: string;
  chunkCount: number;
  sectionCount: number;
  summary: string;
}

export interface RegulationGraphEdge {
  from: string;
  to: string;
  weight: number;
  evidenceTerms: string[];
  samplePage: number;
}

export interface LearningCard {
  id: string;
  regulationId: string;
  regulationTitle: string;
  sectionTitle: string;
  pageNumber: number;
  pdfPage: number;
  explanation: string;
  conditions: string[];
  suggestedQuestion: string;
  hasTable: boolean;
}

export interface StudentWorkspaceConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp: string;
    rag?: RagResponse;
    error?: string;
    isLoading?: boolean;
  }>;
  regulationContext?: {
    id: string;
    title: string;
    pageLabel: string;
    pdfPage: number;
    suggestedQuestion: string;
  };
  history?: ConversationTurn[];
}

export interface FacultyOverviewPayload {
  system: {
    ready: boolean;
    sourceDocument: string;
    pageCount: number;
    tableCount: number;
    chunkCount: number;
    embeddingModel: string;
    generationModel: string;
    lastIndexedAt: string | null;
    pdfSha256Short: string | null;
    geminiConfigured: boolean;
    authProviderMode: AuthProviderMode;
  };
  baseline: {
    generatedAt: string;
    resultCount: number;
    compulsoryAnswered: number;
    compulsoryTotal: number;
    compulsoryPageCitationHits: number;
    unseenAnswered: number;
    unseenTotal: number;
    outOfScopeProperlyRefused: number;
    outOfScopeTotal: number;
    avgLatencyMs: number;
  } | null;
  currentEvaluation: {
    generatedAt: string;
    pipelineVersion: string;
    totalEvaluated: number;
    passedCount: number;
    failedCount: number;
    citationAccuracy?: number;
    answerFaithfulness?: number;
    correctRefusalRate?: number;
    successfulAnswerRate?: number;
    avgLatencyMs: number;
    failedCases: Array<{
      id: string;
      category: string;
      question: string;
      actualOutcome: string;
    }>;
  } | null;
  counts: {
    traceCount: number;
    citationReviewCount: number;
    flaggedCitationCount: number;
    openKnowledgeGaps: number;
    totalKnowledgeGaps: number;
    feedbackCount: number;
    unreviewedFeedbackCount: number;
    auditEventCount: number;
  };
  recentAudit: AuditLogEntry[];
  recentTraces: Array<{
    id: string;
    createdAt: string;
    source: RetrievalTraceRecord['source'];
    question: string;
    evidenceTier: EvidenceTier;
    insufficientInfo: boolean;
    totalMs: number;
    citationStatus: CitationVerificationReport['status'];
  }>;
  recentKnowledgeGaps: KnowledgeGapRecord[];
}
