import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AuditLogEntry,
  AuthUser,
  CitationReviewNote,
  FeedbackRecord,
  KnowledgeGapRecord,
  KnowledgeGapStatus,
  KnowledgeVersionRecord,
  NotificationItem,
  RetrievalTraceRecord,
  SavedAnswerRecord,
  StudentWorkspaceConversation,
  UserRole,
} from '../src/types/platform.ts';
import type { RagResponse } from '../src/types/rag.ts';

export const PLATFORM_STORE_PATH = path.resolve('data/platform_store.json');

export interface StoredUserRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  department?: string;
  privacyShareAnonymizedTrace: boolean;
  createdAt: string;
}

interface PlatformStoreSchema {
  version: number;
  users: StoredUserRecord[];
  conversationsByUser: Record<string, StudentWorkspaceConversation[]>;
  savedAnswersByUser: Record<string, SavedAnswerRecord[]>;
  traces: RetrievalTraceRecord[];
  citationReviews: CitationReviewNote[];
  knowledgeGaps: KnowledgeGapRecord[];
  feedback: FeedbackRecord[];
  auditLog: AuditLogEntry[];
  notifications: NotificationItem[];
  knowledgeVersions: KnowledgeVersionRecord[];
}

function defaultStore(): PlatformStoreSchema {
  return {
    version: 1,
    users: [],
    conversationsByUser: {},
    savedAnswersByUser: {},
    traces: [],
    citationReviews: [],
    knowledgeGaps: [],
    feedback: [],
    auditLog: [],
    notifications: [
      {
        id: 'notif_welcome_all',
        audience: 'all',
        title: 'Active Knowledge Source',
        message: 'KLH_Document.pdf (Y25 B.Tech. AI & Data Science, pp. 2–29, 143 chunks) is active and verified.',
        severity: 'info',
        createdAt: new Date().toISOString(),
        readBy: [],
      },
    ],
    knowledgeVersions: [],
  };
}

function normalizeQueryKey(query: string): string {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

class PlatformStore {
  private data: PlatformStoreSchema = defaultStore();
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    if (fs.existsSync(PLATFORM_STORE_PATH)) {
      try {
        const raw = fs.readFileSync(PLATFORM_STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PlatformStoreSchema>;
        this.data = {
          ...defaultStore(),
          ...parsed,
        };
      } catch {
        this.data = defaultStore();
      }
    } else {
      this.data = defaultStore();
    }
    this.loaded = true;
  }

  private save(): void {
    fs.mkdirSync(path.dirname(PLATFORM_STORE_PATH), { recursive: true });
    fs.writeFileSync(PLATFORM_STORE_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
  }

  // ---- Users ----
  hasFacultyAccount(): boolean {
    this.ensureLoaded();
    return this.data.users.some((u) => u.role === 'faculty');
  }

  findUserByEmail(email: string): StoredUserRecord | undefined {
    this.ensureLoaded();
    const norm = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === norm);
  }

  findUserById(id: string): StoredUserRecord | undefined {
    this.ensureLoaded();
    return this.data.users.find((u) => u.id === id);
  }

  createUser(input: {
    email: string;
    name: string;
    role: UserRole;
    passwordHash: string;
    department?: string;
  }): StoredUserRecord {
    this.ensureLoaded();
    const normEmail = input.email.trim().toLowerCase();
    const record: StoredUserRecord = {
      id: `usr_${input.role}_${crypto.randomUUID().slice(0, 8)}`,
      email: normEmail,
      name: input.name.trim().slice(0, 80),
      role: input.role,
      passwordHash: input.passwordHash,
      department: input.department?.trim().slice(0, 80),
      privacyShareAnonymizedTrace: true,
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(record);
    this.save();
    return record;
  }

  updateUserPrivacy(userId: string, shareAnonymizedTrace: boolean): AuthUser | null {
    this.ensureLoaded();
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) return null;
    user.privacyShareAnonymizedTrace = shareAnonymizedTrace;
    this.save();
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      authProvider: 'demo',
      department: user.department,
      createdAt: user.createdAt,
      privacyShareAnonymizedTrace: user.privacyShareAnonymizedTrace,
    };
  }

  // ---- Student Private Conversations (NEVER exposed to faculty endpoints) ----
  getUserConversations(userId: string): StudentWorkspaceConversation[] {
    this.ensureLoaded();
    return [...(this.data.conversationsByUser[userId] ?? [])].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  upsertUserConversation(userId: string, conv: StudentWorkspaceConversation): StudentWorkspaceConversation {
    this.ensureLoaded();
    const list = this.data.conversationsByUser[userId] ?? [];
    const idx = list.findIndex((c) => c.id === conv.id);
    if (idx >= 0) {
      list[idx] = conv;
    } else {
      list.unshift(conv);
    }
    // Keep up to 60 conversations per user
    this.data.conversationsByUser[userId] = list
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 60);
    this.save();
    return conv;
  }

  renameUserConversation(userId: string, convId: string, title: string): boolean {
    this.ensureLoaded();
    const list = this.data.conversationsByUser[userId] ?? [];
    const target = list.find((c) => c.id === convId);
    if (!target) return false;
    target.title = title.trim().slice(0, 120);
    target.updatedAt = new Date().toISOString();
    this.save();
    return true;
  }

  deleteUserConversation(userId: string, convId: string): boolean {
    this.ensureLoaded();
    const list = this.data.conversationsByUser[userId] ?? [];
    const next = list.filter((c) => c.id !== convId);
    if (next.length === list.length) return false;
    this.data.conversationsByUser[userId] = next;
    this.save();
    return true;
  }

  // ---- Saved Answers (per-user private) ----
  getSavedAnswers(userId: string): SavedAnswerRecord[] {
    this.ensureLoaded();
    return [...(this.data.savedAnswersByUser[userId] ?? [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  addSavedAnswer(userId: string, item: Omit<SavedAnswerRecord, 'id' | 'userId' | 'createdAt'>): SavedAnswerRecord {
    this.ensureLoaded();
    const record: SavedAnswerRecord = {
      ...item,
      id: `sav_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      createdAt: new Date().toISOString(),
    };
    const list = this.data.savedAnswersByUser[userId] ?? [];
    list.unshift(record);
    this.data.savedAnswersByUser[userId] = list.slice(0, 100);
    this.save();
    return record;
  }

  deleteSavedAnswer(userId: string, savedId: string): boolean {
    this.ensureLoaded();
    const list = this.data.savedAnswersByUser[userId] ?? [];
    const next = list.filter((s) => s.id !== savedId);
    if (next.length === list.length) return false;
    this.data.savedAnswersByUser[userId] = next;
    this.save();
    return true;
  }

  // ---- Retrieval Traces (Anonymized pipeline inspection for Faculty) ----
  getTraces(limit = 50): RetrievalTraceRecord[] {
    this.ensureLoaded();
    return this.data.traces.slice(0, limit);
  }

  getTraceById(id: string): RetrievalTraceRecord | undefined {
    this.ensureLoaded();
    return this.data.traces.find((t) => t.id === id);
  }

  addTrace(trace: RetrievalTraceRecord): RetrievalTraceRecord {
    this.ensureLoaded();
    this.data.traces.unshift(trace);
    this.data.traces = this.data.traces.slice(0, 120);
    this.save();
    return trace;
  }

  // ---- Citation Audit Reviews ----
  getCitationReviews(): CitationReviewNote[] {
    this.ensureLoaded();
    return [...this.data.citationReviews].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  addCitationReview(
    review: Omit<CitationReviewNote, 'id' | 'createdAt'>
  ): CitationReviewNote {
    this.ensureLoaded();
    const entry: CitationReviewNote = {
      ...review,
      id: `rev_${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.data.citationReviews.unshift(entry);
    this.data.citationReviews = this.data.citationReviews.slice(0, 250);
    this.save();
    return entry;
  }

  // ---- Knowledge Gap Tracker ----
  getKnowledgeGaps(): KnowledgeGapRecord[] {
    this.ensureLoaded();
    return [...this.data.knowledgeGaps].sort((a, b) => b.frequency - a.frequency || new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime());
  }

  recordKnowledgeGap(rag: RagResponse, source: 'runtime' | 'evaluation'): KnowledgeGapRecord | null {
    if (!rag.insufficientInfo) return null;
    this.ensureLoaded();
    const norm = normalizeQueryKey(rag.question);
    if (!norm) return null;

    const existing = this.data.knowledgeGaps.find((g) => g.normalizedQuery === norm);
    const now = new Date().toISOString();
    const relatedSections = Array.from(new Set(rag.retrieved.slice(0, 3).map((r) => r.chunk.section)));
    const relatedPages = Array.from(new Set(rag.retrieved.slice(0, 3).map((r) => r.chunk.pageNumber)));

    if (existing) {
      existing.frequency += 1;
      existing.lastSeenAt = now;
      existing.relatedSections = relatedSections.length ? relatedSections : existing.relatedSections;
      existing.relatedPages = relatedPages.length ? relatedPages : existing.relatedPages;
      this.save();
      return existing;
    }

    const record: KnowledgeGapRecord = {
      id: `gap_${crypto.randomUUID().slice(0, 8)}`,
      normalizedQuery: norm,
      sampleQuestion: rag.question.slice(0, 320),
      refusalReason:
        rag.retrievalAssessment.tier === 'insufficient'
          ? rag.retrievalAssessment.reason
          : 'Retrieved passages did not contain sufficient authoritative policy to answer.',
      insufficientEvidence: rag.retrievalAssessment.tier === 'insufficient',
      relatedSections,
      relatedPages,
      frequency: 1,
      status: 'open',
      firstSeenAt: now,
      lastSeenAt: now,
      source,
    };
    this.data.knowledgeGaps.unshift(record);
    this.data.knowledgeGaps = this.data.knowledgeGaps.slice(0, 150);
    this.save();
    return record;
  }

  updateKnowledgeGap(id: string, status: KnowledgeGapStatus, reviewNote?: string): KnowledgeGapRecord | null {
    this.ensureLoaded();
    const target = this.data.knowledgeGaps.find((g) => g.id === id);
    if (!target) return null;
    target.status = status;
    if (reviewNote !== undefined) target.reviewNote = reviewNote.slice(0, 500);
    this.save();
    return target;
  }

  // ---- Student Feedback (Privacy-protected: no student email or private chat ID) ----
  getFeedback(): FeedbackRecord[] {
    this.ensureLoaded();
    return [...this.data.feedback].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  addFeedback(input: Omit<FeedbackRecord, 'id' | 'createdAt' | 'status'>): FeedbackRecord {
    this.ensureLoaded();
    const record: FeedbackRecord = {
      ...input,
      id: `fb_${crypto.randomUUID().slice(0, 8)}`,
      status: 'new',
      createdAt: new Date().toISOString(),
    };
    this.data.feedback.unshift(record);
    this.data.feedback = this.data.feedback.slice(0, 250);
    this.save();
    return record;
  }

  updateFeedbackStatus(id: string, status: FeedbackRecord['status'], facultyNote?: string): FeedbackRecord | null {
    this.ensureLoaded();
    const target = this.data.feedback.find((f) => f.id === id);
    if (!target) return null;
    target.status = status;
    if (facultyNote !== undefined) target.facultyNote = facultyNote.slice(0, 500);
    this.save();
    return target;
  }

  // ---- Audit Log ----
  getAuditLog(limit = 100): AuditLogEntry[] {
    this.ensureLoaded();
    return this.data.auditLog.slice(0, limit);
  }

  addAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
    this.ensureLoaded();
    const record: AuditLogEntry = {
      ...entry,
      id: `aud_${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.data.auditLog.unshift(record);
    this.data.auditLog = this.data.auditLog.slice(0, 300);
    this.save();
    return record;
  }

  // ---- Notifications ----
  getNotifications(role: UserRole): NotificationItem[] {
    this.ensureLoaded();
    return this.data.notifications
      .filter((n) => n.audience === 'all' || n.audience === role)
      .slice(0, 30);
  }

  addNotification(input: Omit<NotificationItem, 'id' | 'createdAt' | 'readBy'>): NotificationItem {
    this.ensureLoaded();
    const item: NotificationItem = {
      ...input,
      id: `notif_${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
      readBy: [],
    };
    this.data.notifications.unshift(item);
    this.data.notifications = this.data.notifications.slice(0, 80);
    this.save();
    return item;
  }

  markNotificationRead(userId: string, notifId: string): void {
    this.ensureLoaded();
    const item = this.data.notifications.find((n) => n.id === notifId);
    if (item && !item.readBy.includes(userId)) {
      item.readBy.push(userId);
      this.save();
    }
  }

  // ---- Knowledge Versions (Controlled Faculty Management) ----
  ensureActiveVersion(active: KnowledgeVersionRecord): KnowledgeVersionRecord[] {
    this.ensureLoaded();
    const existing = this.data.knowledgeVersions.find((v) => v.status === 'active');
    if (!existing) {
      this.data.knowledgeVersions.unshift(active);
      this.save();
    }
    return this.data.knowledgeVersions;
  }

  getKnowledgeVersions(): KnowledgeVersionRecord[] {
    this.ensureLoaded();
    return [...this.data.knowledgeVersions];
  }

  addStagedKnowledgeVersion(record: Omit<KnowledgeVersionRecord, 'id' | 'uploadedAt'>): KnowledgeVersionRecord {
    this.ensureLoaded();
    const entry: KnowledgeVersionRecord = {
      ...record,
      id: `ver_${crypto.randomUUID().slice(0, 8)}`,
      uploadedAt: new Date().toISOString(),
    };
    this.data.knowledgeVersions.push(entry);
    this.save();
    return entry;
  }
}

export const platformStore = new PlatformStore();
