import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { normalizeVector } from '../src/rag/vectorMath.ts';
import {
  QUERY_PLANNER_SYSTEM_INSTRUCTION,
  RAG_RESPONSE_JSON_SCHEMA,
  RAG_SYSTEM_INSTRUCTION,
} from '../src/rag/prompts.ts';
import type { ConversationTurn, QueryPlan } from '../src/types/rag.ts';

dotenv.config();

export const EMBEDDING_MODEL = 'gemini-embedding-2';
export const GENERATION_MODEL = 'gemini-helium';
export const PLANNER_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_GENERATION_MODEL = 'gemini-3.5-flash-lite';

const EMBED_TIMEOUT_MS = 20_000;
const GENERATE_TIMEOUT_MS = 45_000;
const REWRITE_TIMEOUT_MS = 10_000;

let cachedAi: GoogleGenAI | null = null;
let heliumQuotaCooldownUntil = 0;

function parseRetryCooldownMs(message: string): number {
  const h = message.match(/(\d+)h/i);
  const m = message.match(/(\d+)m/i);
  const s = message.match(/(\d+)s/i);
  const totalSec =
    (h ? Number(h[1]) * 3600 : 0) +
    (m ? Number(m[1]) * 60 : 0) +
    (s ? Number(s[1]) : 0);
  if (totalSec > 0) {
    return Math.min(totalSec * 1000, 6 * 3600 * 1000);
  }
  return 15 * 60 * 1000;
}

function isDailyQuotaError(message: string): boolean {
  return /per day|daily quota|retry in \d+h|requests per day/i.test(message);
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add it to your environment secrets to run embeddings and answer generation.'
    );
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetry<T>(
  fn: () => Promise<T>,
  label: string,
  timeoutMs: number,
  maxAttempts = 4
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await withTimeout(fn(), timeoutMs, label);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        !isDailyQuotaError(msg) &&
        /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|deadline|timed out|ECONNRESET|fetch failed/i.test(
          msg
        );
      if (!isRetryable || attempt === maxAttempts) {
        break;
      }
      const delayMs = Math.min(8000, 600 * Math.pow(2, attempt - 1));
      console.warn(`[Gemini] ${label} attempt ${attempt} failed (${msg}). Retrying in ${delayMs}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * Generates normalized embedding vectors using gemini-embedding-2.
 * Each text is embedded individually (in parallel batches) because gemini-embedding-2
 * treats an array `contents` argument as a single combined multimodal document.
 */
export async function embedTexts(texts: string[], concurrency = 8): Promise<number[][]> {
  const ai = getGeminiClient();
  const vectors: number[][] = new Array(texts.length);

  for (let i = 0; i < texts.length; i += concurrency) {
    const batch = texts.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      batch.map((text, offset) =>
        withRetry(
          async () => {
            const result = await ai.models.embedContent({
              model: EMBEDDING_MODEL,
              contents: text,
            });
            const vals = result.embeddings?.[0]?.values ?? [];
            if (vals.length === 0) {
              throw new Error(`Received empty embedding vector for item ${i + offset}`);
            }
            return normalizeVector(vals);
          },
          `embedText #${i + offset + 1}`,
          EMBED_TIMEOUT_MS
        )
      )
    );
    for (let j = 0; j < batchResults.length; j++) {
      vectors[i + j] = batchResults[j];
    }
  }

  return vectors;
}

/**
 * Heuristic check deciding whether a question benefits from lightweight Gemini
 * follow-up rewriting or multi-part decomposition (avoids extra latency and
 * preserves API quota on standard single-turn queries).
 */
export function needsQueryPlanning(question: string, history: ConversationTurn[]): boolean {
  if (history.length > 0) return true;
  const qCount = (question.match(/\?/g) ?? []).length;
  if (qCount >= 2) return true;
  return false;
}

/**
 * Safe query rewriter and multi-part decomposer using conversation history purely
 * to resolve references (never as factual authority). Uses fast single-attempt
 * gemini-3.5-flash-lite to avoid timeouts and conserve gemini-helium quota.
 */
export async function planQueryWithContext(
  question: string,
  history: ConversationTurn[]
): Promise<QueryPlan> {
  const defaultPlan: QueryPlan = {
    originalQuestion: question,
    rewrittenQuestion: question,
    wasRewritten: false,
    isMultiPart: false,
    subQueries: [question],
    isAmbiguous: false,
  };

  if (!needsQueryPlanning(question, history)) {
    return defaultPlan;
  }

  try {
    const ai = getGeminiClient();
    const historyBlock =
      history.length > 0
        ? history
            .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.content.slice(0, 260)}`)
            .join('\n')
        : '(none)';

    const interaction = await withTimeout(
      ai.interactions.create({
        model: PLANNER_MODEL,
        store: false,
        system_instruction: QUERY_PLANNER_SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'minimal' },
        input: [
          `CONVERSATION CONTEXT (reference resolution only, not factual authority):\n${historyBlock}`,
          `LATEST USER QUESTION:\n${question}`,
        ].join('\n\n'),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              rewrittenQuestion: { type: 'string' },
              subQueries: {
                type: 'array',
                items: { type: 'string' },
              },
              isAmbiguous: { type: 'boolean' },
              clarificationNote: { type: 'string' },
            },
            required: ['rewrittenQuestion', 'subQueries', 'isAmbiguous'],
          },
        },
      }),
      REWRITE_TIMEOUT_MS,
      'planQueryWithContext'
    );

    const raw = interaction.output_text?.trim();
    if (!raw) return defaultPlan;
    const parsed = JSON.parse(raw) as {
      rewrittenQuestion?: string;
      subQueries?: string[];
      isAmbiguous?: boolean;
      clarificationNote?: string;
    };

    const rewritten =
      typeof parsed.rewrittenQuestion === 'string' && parsed.rewrittenQuestion.trim().length > 2
        ? parsed.rewrittenQuestion.trim().slice(0, 500)
        : question;

    const rawSubs = Array.isArray(parsed.subQueries)
      ? parsed.subQueries
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 2)
          .map((s) => s.trim().slice(0, 300))
          .slice(0, 4)
      : [rewritten];

    const subQueries = rawSubs.length > 0 ? rawSubs : [rewritten];
    return {
      originalQuestion: question,
      rewrittenQuestion: rewritten,
      wasRewritten: rewritten.toLowerCase() !== question.toLowerCase(),
      isMultiPart: subQueries.length > 1,
      subQueries,
      isAmbiguous: Boolean(parsed.isAmbiguous),
      clarificationNote:
        typeof parsed.clarificationNote === 'string' && parsed.clarificationNote.trim()
          ? parsed.clarificationNote.trim()
          : undefined,
    };
  } catch (err) {
    console.warn('[QueryPlanner] Falling back to original question:', err instanceof Error ? err.message : err);
    return defaultPlan;
  }
}

export interface GeneratedRagJson {
  answer: string;
  insufficientInfo: boolean;
  confidence: 'high' | 'medium' | 'low' | 'none';
  citations: Array<{ sourceId: string; relevanceNote: string }>;
  suggestedFollowUps: string[];
  modelUsed: string;
}

/**
 * Generates a strictly grounded JSON response via the Interactions API (store: false).
 * Prefers gemini-helium and falls back cleanly to live gemini-3.5-flash-lite if
 * gemini-helium reaches its Free Tier daily request quota.
 */
export async function generateGroundedAnswer(prompt: string): Promise<GeneratedRagJson> {
  const ai = getGeminiClient();

  const callModel = async (model: string) =>
    withRetry(
      () =>
        ai.interactions.create({
          model,
          input: prompt,
          system_instruction: RAG_SYSTEM_INSTRUCTION,
          store: false,
          generation_config: {
            thinking_level: model === GENERATION_MODEL ? 'low' : 'minimal',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RAG_RESPONSE_JSON_SCHEMA,
          },
        }),
      `generateGroundedAnswer(${model})`,
      GENERATE_TIMEOUT_MS,
      model === GENERATION_MODEL ? 2 : 3
    );

  let modelUsed = GENERATION_MODEL;
  let interaction;

  if (Date.now() < heliumQuotaCooldownUntil) {
    modelUsed = FALLBACK_GENERATION_MODEL;
    interaction = await callModel(FALLBACK_GENERATION_MODEL);
  } else {
    try {
      interaction = await callModel(GENERATION_MODEL);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isDailyQuotaError(msg) || /429|RESOURCE_EXHAUSTED/i.test(msg)) {
        if (isDailyQuotaError(msg)) {
          heliumQuotaCooldownUntil = Date.now() + parseRetryCooldownMs(msg);
        }
        console.warn(
          `[Gemini] ${GENERATION_MODEL} rate-limited (${msg.slice(0, 140)}). Falling back to live ${FALLBACK_GENERATION_MODEL}.`
        );
        modelUsed = FALLBACK_GENERATION_MODEL;
        interaction = await callModel(FALLBACK_GENERATION_MODEL);
      } else {
        throw err;
      }
    }
  }

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed: Partial<GeneratedRagJson>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const stripped = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    parsed = JSON.parse(stripped);
  }

  const answer =
    typeof parsed.answer === 'string' && parsed.answer.trim()
      ? parsed.answer.trim()
      : 'The attached KLH regulations document does not provide sufficient information to answer this question.';

  const insufficientInfo = Boolean(parsed.insufficientInfo);
  const validConfidence =
    parsed.confidence === 'high' ||
    parsed.confidence === 'medium' ||
    parsed.confidence === 'low' ||
    parsed.confidence === 'none'
      ? parsed.confidence
      : insufficientInfo
      ? 'none'
      : 'medium';

  const citations = Array.isArray(parsed.citations)
    ? parsed.citations
        .filter(
          (c): c is { sourceId: string; relevanceNote: string } =>
            Boolean(c) && typeof c.sourceId === 'string'
        )
        .map((c) => ({
          sourceId: c.sourceId.trim(),
          relevanceNote: typeof c.relevanceNote === 'string' ? c.relevanceNote.trim() : '',
        }))
    : [];

  const suggestedFollowUps = Array.isArray(parsed.suggestedFollowUps)
    ? parsed.suggestedFollowUps
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 6)
        .map((q) => q.trim().slice(0, 160))
        .slice(0, 3)
    : [];

  return {
    answer,
    insufficientInfo,
    confidence: validConfidence,
    citations,
    suggestedFollowUps: insufficientInfo ? [] : suggestedFollowUps,
    modelUsed,
  };
}

/**
 * One-time ingestion helper: transcribes visual/image-embedded tables and math symbols
 * from specific PDF pages into faithful Markdown tables using Gemini multimodal understanding.
 */
export async function extractVisualTablesFromPdf(
  pdfBase64: string,
  targetPdfPages: number[]
): Promise<Map<number, string>> {
  const results = new Map<number, string>();
  if (targetPdfPages.length === 0) return results;

  const ai = getGeminiClient();
  const pageList = targetPdfPages.join(', ');

  const interaction = await withRetry(
    () =>
      ai.interactions.create({
        model: GENERATION_MODEL,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        input: [
          {
            type: 'document',
            mime_type: 'application/pdf',
            data: pdfBase64,
          },
          {
            type: 'text',
            text: `Transcribe ALL tables and any embedded formula/symbol text (such as μ, σ, inequalities <=, >=) appearing ONLY on PDF page number(s): ${pageList} (1-indexed PDF pages, NOT printed page numbers in the header).
Output each table verbatim as a clean GitHub-Flavored Markdown table preserving every row, column header, letter grade, number, range, and formula accurately. Do NOT summarize, omit rows, or add outside facts. Include the exact printed heading immediately above each table when visible (e.g., "(i) Absolute Grading", "(ii) Relative Grading").`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              pages: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    pdfPage: { type: 'integer' },
                    markdownTables: { type: 'string' },
                  },
                  required: ['pdfPage', 'markdownTables'],
                },
              },
            },
            required: ['pages'],
          },
        },
      }),
    'extractVisualTablesFromPdf',
    60_000
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) return results;

  const parsed = JSON.parse(rawText) as {
    pages?: Array<{ pdfPage: number; markdownTables: string }>;
  };

  for (const entry of parsed.pages ?? []) {
    if (
      typeof entry.pdfPage === 'number' &&
      typeof entry.markdownTables === 'string' &&
      entry.markdownTables.trim()
    ) {
      results.set(entry.pdfPage, entry.markdownTables.trim());
    }
  }

  return results;
}
