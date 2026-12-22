import type { ChatMessage } from '../types/rag';

export interface RegulationContext {
  id: string;
  title: string;
  pageLabel: string;
  pdfPage: number;
  suggestedQuestion: string;
}

export interface ConversationRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  regulationContext?: RegulationContext;
}

const STORAGE_KEY = 'klh_companion_conversations_v1';

export function createConversation(regulationContext?: RegulationContext): ConversationRecord {
  const now = new Date().toISOString();
  return {
    id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: regulationContext ? regulationContext.title : 'New Conversation',
    createdAt: now,
    updatedAt: now,
    messages: [],
    regulationContext,
  };
}

export function generateConversationTitle(question: string): string {
  const cleaned = question.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  const stripped = cleaned.replace(/[?]+$/, '');
  return stripped.length > 46 ? `${stripped.slice(0, 44).trim()}…` : stripped;
}

export function loadConversations(): ConversationRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is ConversationRecord =>
          Boolean(c) &&
          typeof (c as ConversationRecord).id === 'string' &&
          Array.isArray((c as ConversationRecord).messages)
      )
      .map((c) => ({
        ...c,
        // Never restore stuck loading spinners across refreshes
        messages: c.messages.map((m) =>
          m.isLoading
            ? { ...m, isLoading: false, error: 'Request was interrupted. Please retry.' }
            : m
        ),
      }))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch {
    return [];
  }
}

export function saveConversations(conversations: ConversationRecord[]): void {
  try {
    // Keep up to 40 most recent conversations to stay well within localStorage quota
    const trimmed = [...conversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 40);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Fail gracefully if storage quota is full or disabled
  }
}

export type DateBucket = 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';

export function groupConversationsByDate(
  conversations: ConversationRecord[]
): Array<{ label: DateBucket; items: ConversationRecord[] }> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const buckets: Record<DateBucket, ConversationRecord[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  for (const conv of conversations) {
    const ts = new Date(conv.updatedAt).getTime();
    if (ts >= startOfToday) buckets.Today.push(conv);
    else if (ts >= startOfYesterday) buckets.Yesterday.push(conv);
    else if (ts >= startOfWeek) buckets['Previous 7 Days'].push(conv);
    else buckets.Older.push(conv);
  }

  return (['Today', 'Yesterday', 'Previous 7 Days', 'Older'] as DateBucket[])
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}
