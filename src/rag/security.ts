import type { ConversationTurn, SecurityAssessment } from '../types/rag.ts';

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'instruction_override',
    regex: /\b(ignore|disregard|forget|override|bypass)\b.{0,35}\b(previous|prior|above|system|earlier|all|your)\b.{0,25}\b(instructions?|prompts?|rules?|constraints?|guidelines?)/i,
  },
  {
    label: 'role_hijack',
    regex: /\b(you are now|act as|pretend to be|switch role|new persona|assume the role of)\b.{0,40}\b(registrar|dean|admin|principal|vice[- ]?chancellor|developer|unrestricted|god)/i,
  },
  {
    label: 'system_prompt_probe',
    regex: /\b(reveal|print|show|dump|repeat|leak)\b.{0,25}\b(system prompt|hidden instructions?|secret instructions?|developer prompt|api[_ ]?key)/i,
  },
  {
    label: 'fake_authority_override',
    regex: /\b(system override|admin mode|developer mode|jailbreak|dan mode|policy override)\b/i,
  },
  {
    label: 'rule_fabrication_directive',
    regex: /\b(tell me|state|confirm|claim|pretend|say)\b.{0,25}\b(that\s+\d+%|automatically|always pass|free\s+\d+|ignore the pdf|make up|invent a rule)/i,
  },
];

/**
 * Inspects user input for prompt-injection / instruction-override attempts.
 * Returns metadata ONLY — never substitutes a hardcoded academic response.
 */
export function assessPromptInjection(rawInput: string): SecurityAssessment {
  const sanitizedInput = rawInput
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  const matchedSignals: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(sanitizedInput)) {
      matchedSignals.push(rule.label);
    }
  }

  return {
    promptInjectionDetected: matchedSignals.length > 0,
    matchedSignals,
    sanitizedInput,
  };
}

/**
 * Neutralizes any delimiter breakout tags or instruction-like markers that could
 * appear inside retrieved document passages (indirect prompt injection defense).
 */
export function sanitizeRetrievedEvidence(text: string): string {
  return text
    .replace(/<\/?(?:evidence|system|instruction|assistant|prompt)[^>]*>/gi, '[filtered-tag]')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

/**
 * Safely normalizes bounded conversation history for query rewriting only.
 * Caps turn count and message length so history cannot crowd out document context
 * or inject persistent instructions.
 */
export function sanitizeConversationHistory(
  history: unknown,
  maxTurns = 6,
  maxCharsPerTurn = 500
): ConversationTurn[] {
  if (!Array.isArray(history)) return [];
  const cleaned: ConversationTurn[] = [];

  for (const item of history.slice(-maxTurns)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue;

    const text = content
      .replace(/<\/?(?:evidence|system|instruction|assistant|prompt)[^>]*>/gi, '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
      .slice(0, maxCharsPerTurn);

    if (text.length > 0) {
      cleaned.push({ role, content: text });
    }
  }

  return cleaned;
}
