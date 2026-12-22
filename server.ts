import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  EMBEDDING_MODEL,
  GENERATION_MODEL,
  isGeminiConfigured,
} from './server/geminiClient.ts';
import { answerQuestion, retrievePassages } from './server/ragPipeline.ts';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { platformStore } from './server/platformStore.ts';
import { buildRetrievalTrace, type IntermediateTraceLists } from './server/traceBuilder.ts';
import { registerPlatformRoutes } from './server/routes/platformRoutes.ts';
import { DEFAULT_PDF_PATH, vectorStore } from './server/vectorStore.ts';
import {
  DEFAULT_CHUNK_OVERLAP_CHARS,
  DEFAULT_CHUNK_TARGET_CHARS,
} from './src/rag/chunking.ts';
import type {
  AnalyticsPayload,
  BaselineEvaluationReport,
  EvaluationReport,
  SystemStatus,
} from './src/types/rag.ts';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const historyItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(600),
});

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Please enter a valid question.')
    .max(1200, 'Question is too long (max 1,200 characters).'),
  topK: z.number().int().min(3).max(14).optional(),
  history: z.array(historyItemSchema).max(6).optional(),
  enableRerank: z.boolean().optional(),
});

const retrieveSchema = z.object({
  question: z.string().trim().min(2).max(1200),
  topK: z.number().int().min(1).max(14).optional(),
  enableRerank: z.boolean().optional(),
});

// Lightweight in-memory sliding-window rate limiter (zero external dependencies)
function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'local';
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({
        error: `Too many requests. Limit is ${maxRequests} requests per ${Math.round(windowMs / 1000)}s.`,
      });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

function formatApiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/GEMINI_API_KEY/i.test(msg)) {
    return { status: 503, message: 'Server Gemini API key is not configured.' };
  }
  if (/timed out/i.test(msg)) {
    return { status: 504, message: 'The request timed out. Please try again in a moment.' };
  }
  if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
    const isDaily = /per day|daily quota|retry in \d+h|requests per day/i.test(msg);
    return {
      status: 429,
      message: isDaily
        ? 'Daily Free Tier Gemini API quota reached. Please retry after reset or select a billing-enabled API key in Settings > Secrets.'
        : 'API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return { status: 403, message: 'Gemini API key was rejected. Please verify the configured secret.' };
  }
  return { status: 500, message: msg || 'Unexpected server error while processing your question.' };
}

function safeReadJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Clean security headers
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const askLimiter = createRateLimiter(30, 60_000);
  const retrieveLimiter = createRateLimiter(60, 60_000);
  const ingestLimiter = createRateLimiter(4, 60_000);
  const authLimiter = createRateLimiter(25, 60_000);
  const facultyHeavyLimiter = createRateLimiter(8, 60_000);

  // Load persisted vector store on boot (never re-processes PDF if hash matches)
  vectorStore.ensureLoaded().catch((err) => {
    console.error('[Server] Initial vector store load deferred:', err instanceof Error ? err.message : err);
  });

  // Safe read-only endpoint to open the original KLH_Document.pdf at a cited page (#page=N)
  app.get('/api/source-pdf', (_req: Request, res: Response) => {
    const allowedBase = path.resolve('public/assets/aistudio');
    const resolved = path.resolve(DEFAULT_PDF_PATH);
    if (!resolved.startsWith(allowedBase + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Source PDF not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="KLH_Document.pdf"');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(resolved);
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      if (!vectorStore.isLoaded) {
        await vectorStore.ensureLoaded();
      }
    } catch {
      // Return status payload reporting ready: false below
    }
    const cfg = vectorStore.config;
    const status: SystemStatus = {
      ready: vectorStore.isLoaded,
      sourceDocument: cfg?.sourcePdf ?? 'KLH_Document.pdf',
      pageCount: cfg?.pageCount ?? 0,
      tableCount: cfg?.tableCount ?? 0,
      chunkCount: cfg?.chunkCount ?? 0,
      embeddingModel: cfg?.embeddingModel ?? EMBEDDING_MODEL,
      generationModel: GENERATION_MODEL,
      chunkTargetChars: cfg?.chunkTargetChars ?? DEFAULT_CHUNK_TARGET_CHARS,
      chunkOverlapChars: cfg?.chunkOverlapChars ?? DEFAULT_CHUNK_OVERLAP_CHARS,
      lastIndexedAt: cfg?.createdAt ?? null,
      pdfSha256Short: cfg?.pdfSha256 ? cfg.pdfSha256.slice(0, 12) : null,
      geminiConfigured: isGeminiConfigured(),
    };
    res.json(status);
  });

  // Mount Authentication, Student private workspace, Scenario Lab, and Faculty Intelligence routes
  registerPlatformRoutes(app, { authLimiter, askLimiter, facultyHeavyLimiter }, formatApiError);

  app.post('/api/ask', requireAuth, askLimiter, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request body.' });
      return;
    }

    try {
      let intermediates: IntermediateTraceLists | undefined;
      const result = await answerQuestion(parsed.data.question, {
        topK: parsed.data.topK ?? 8,
        history: parsed.data.history,
        enableRerank: parsed.data.enableRerank ?? true,
        onIntermediates: (lists) => {
          intermediates = lists;
        },
      });

      // Privacy-preserving anonymized trace + knowledge-gap capture (no userId or email attached)
      const storedUser = req.user ? platformStore.findUserById(req.user.id) : undefined;
      const allowTrace = req.user?.role === 'faculty' || (storedUser?.privacyShareAnonymizedTrace ?? true);
      if (allowTrace) {
        const trace = buildRetrievalTrace(
          result,
          req.user?.role === 'faculty' ? 'faculty_inspector' : 'student_anonymized',
          intermediates
        );
        platformStore.addTrace(trace);
      }
      if (result.insufficientInfo) {
        platformStore.recordKnowledgeGap(result, 'runtime');
      }

      res.json(result);
    } catch (err) {
      const formatted = formatApiError(err);
      console.error('[/api/ask] Error:', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/retrieve', requireAuth, retrieveLimiter, async (req: Request, res: Response) => {
    const parsed = retrieveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request body.' });
      return;
    }

    try {
      const result = await retrievePassages(parsed.data.question, parsed.data.topK ?? 8, {
        enableRerank: parsed.data.enableRerank ?? true,
      });
      res.json(result);
    } catch (err) {
      const formatted = formatApiError(err);
      console.error('[/api/retrieve] Error:', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get('/api/document/chunks', async (req: Request, res: Response) => {
    try {
      await vectorStore.ensureLoaded();
      const search = String(req.query.q ?? '').trim().toLowerCase().slice(0, 200);
      const pageFilter = req.query.page ? Number(req.query.page) : null;
      const tablesOnly = req.query.tablesOnly === 'true';

      let chunks = vectorStore.chunks;
      if (tablesOnly) {
        chunks = chunks.filter((c) => c.hasTable);
      }
      if (pageFilter && Number.isFinite(pageFilter)) {
        chunks = chunks.filter((c) => c.pageNumber === pageFilter);
      }
      if (search) {
        chunks = chunks.filter(
          (c) =>
            c.text.toLowerCase().includes(search) ||
            c.section.toLowerCase().includes(search) ||
            (c.subsection ?? '').toLowerCase().includes(search)
        );
      }

      const pages = Array.from(new Set(vectorStore.chunks.map((c) => c.pageNumber))).sort((a, b) => a - b);
      res.json({
        config: vectorStore.config,
        availablePages: pages,
        totalMatches: chunks.length,
        chunks,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ingest', requireRole('faculty'), ingestLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const store = await vectorStore.ensureLoaded({ forceReingest: true });
      if (req.user) {
        platformStore.addAuditLog({
          actorId: req.user.id,
          actorEmail: req.user.email,
          actorRole: 'faculty',
          action: 'force_reingest_pdf',
          target: store.config.sourcePdf,
          metadata: { chunkCount: store.config.chunkCount },
        });
      }
      res.json({ ok: true, config: store.config });
    } catch (err) {
      const formatted = formatApiError(err);
      console.error('[/api/ingest] Error:', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get('/api/evaluation', requireRole('faculty'), (_req: Request, res: Response) => {
    const report = safeReadJson<EvaluationReport>(path.resolve('data/evaluation_results.json'));
    if (!report) {
      res.status(404).json({ error: 'Evaluation report has not been generated yet. Run npm run evaluate.' });
      return;
    }
    res.json(report);
  });

  app.get('/api/analytics', requireRole('faculty'), (_req: Request, res: Response) => {
    const current = safeReadJson<EvaluationReport>(path.resolve('data/evaluation_results.json'));
    const baseline = safeReadJson<BaselineEvaluationReport>(path.resolve('data/evaluation_baseline.json'));
    const payload: AnalyticsPayload = {
      current,
      baseline,
      comparisonAvailable: Boolean(current && baseline),
    };
    res.json(payload);
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[KLH RAG Server] Running on http://localhost:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

createApp().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
