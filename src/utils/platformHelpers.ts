import type { EvaluationItem } from '../types/rag';

export type EvalStatusFilter = 'all' | 'passed' | 'failed' | 'pending';

/**
 * Determines pass/fail/pending status truthfully without treating incomplete evaluations as passed.
 */
export function getEvaluationItemStatus(item: EvaluationItem): 'passed' | 'failed' | 'pending' {
  if (!item.answer || item.answer.trim().length === 0) {
    return 'pending';
  }
  if (item.passed !== undefined) {
    return item.passed ? 'passed' : 'failed';
  }
  if (item.category === 'out_of_scope' || item.category === 'unsupported') {
    const handled = item.outOfScopeHandled ?? item.insufficientInfo;
    return handled ? 'passed' : 'failed';
  }
  if (item.insufficientInfo) {
    return 'failed';
  }
  if (item.pageCitationHit === false) {
    return 'failed';
  }
  if (item.pageCitationHit === true) {
    return 'passed';
  }
  return 'pending';
}

export function filterEvaluationItems(
  items: EvaluationItem[],
  statusFilter: EvalStatusFilter,
  categoryFilter: string
): EvaluationItem[] {
  return items.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) {
      return false;
    }
    if (statusFilter !== 'all' && getEvaluationItemStatus(item) !== statusFilter) {
      return false;
    }
    return true;
  });
}

export type GapClassification = 'unclassified' | 'out_of_source' | 'retrieval_weakness';

const OUT_OF_SOURCE_PREFIX = '[Out of Source]';
const RETRIEVAL_WEAKNESS_PREFIX = '[Retrieval Weakness]';

/**
 * Encodes/decodes faculty knowledge-gap classification inside the existing persisted `reviewNote` field
 * so classification works seamlessly across reloads without mutating backend schemas.
 */
export function parseGapClassification(reviewNote?: string): {
  classification: GapClassification;
  noteBody: string;
} {
  const raw = (reviewNote ?? '').trim();
  if (raw.startsWith(OUT_OF_SOURCE_PREFIX)) {
    return {
      classification: 'out_of_source',
      noteBody: raw.slice(OUT_OF_SOURCE_PREFIX.length).trim(),
    };
  }
  if (raw.startsWith(RETRIEVAL_WEAKNESS_PREFIX)) {
    return {
      classification: 'retrieval_weakness',
      noteBody: raw.slice(RETRIEVAL_WEAKNESS_PREFIX.length).trim(),
    };
  }
  return { classification: 'unclassified', noteBody: raw };
}

export function formatGapReviewNote(classification: GapClassification, noteBody: string): string {
  const clean = noteBody.trim();
  if (classification === 'out_of_source') {
    return clean ? `${OUT_OF_SOURCE_PREFIX} ${clean}` : OUT_OF_SOURCE_PREFIX;
  }
  if (classification === 'retrieval_weakness') {
    return clean ? `${RETRIEVAL_WEAKNESS_PREFIX} ${clean}` : RETRIEVAL_WEAKNESS_PREFIX;
  }
  return clean;
}

/**
 * Groups recurring knowledge gaps by their normalized theme keywords (derived from actual query text).
 */
export function deriveGapTopic(question: string): string {
  const lower = question.toLowerCase();
  if (/hostel|mess|dorm|room|accommodat/.test(lower)) return 'Hostel & Campus Living';
  if (/bus|transport|commute|route|parking/.test(lower)) return 'Transport & Commute';
  if (/fee|tuition|scholarship|refund|payment|fine/.test(lower)) return 'Fees & Financial';
  if (/placement|salary|package|company|recruit/.test(lower)) return 'Placements & Careers';
  if (/attendance|condonation|detain|waiver/.test(lower)) return 'Attendance & Waivers';
  if (/exam|grade|cgpa|sgpa|reval|betterment|supply/.test(lower)) return 'Exams & Grading';
  if (/club|fest|event|sports|campus life/.test(lower)) return 'Student Life';
  if (/wifi|portal|erp|email|password|id card/.test(lower)) return 'IT & Campus Systems';
  if (/minor|major|honors|branch|transfer|credit/.test(lower)) return 'Programs & Credits';
  return 'General / Uncategorized';
}
