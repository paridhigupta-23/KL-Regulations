import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import {
  getAuthProviderMode,
  hashPassword,
  isFacultyEnvPasscodeConfigured,
  issueSessionToken,
  requireAuth,
  requireRole,
  revokeToken,
  verifyFacultyEnvPasscode,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth.ts';
import { EMBEDDING_MODEL, embedTexts, GENERATION_MODEL, isGeminiConfigured } from '../geminiClient.ts';
import { platformStore } from '../platformStore.ts';
import { answerQuestion } from '../ragPipeline.ts';
import { buildRetrievalTrace, type IntermediateTraceLists } from '../traceBuilder.ts';
import { vectorStore } from '../vectorStore.ts';
import { buildChunksFromPages, DEFAULT_CHUNK_OVERLAP_CHARS, DEFAULT_CHUNK_TARGET_CHARS } from '../../src/rag/chunking.ts';
import { computePageRetrievalMetrics } from '../../src/rag/metrics.ts';
import { buildLearningCards, buildRegulationGraph } from '../../src/rag/regulationGraph.ts';
import { compareRetrievalModes } from '../../src/rag/retrievalComparison.ts';
import type {
  AuthStatusPayload,
  AuthUser,
  FacultyOverviewPayload,
  FeedbackRecord,
  KnowledgeGapStatus,
  RetrievalComparisonExample,
  RetrievalComparisonReport,
  RetrievalMode,
  RetrievalModeMetrics,
  ScenarioLabResponse,
} from '../../src/types/platform.ts';
import type {
  BaselineEvaluationReport,
  EvaluationCategory,
  EvaluationReport,
} from '../../src/types/rag.ts';

const registerStudentSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  department: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  password: z.string().min(1, 'Password is required.').max(128),
});

const facultySetupSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  password: z.string().min(8, 'Faculty password must be at least 8 characters.').max(128),
  department: z.string().trim().max(80).optional(),
});

const facultyLoginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(120).optional(),
  password: z.string().min(1, 'Passcode or password is required.').max(128),
});

const savedAnswerSchema = z.object({
  question: z.string().trim().min(2).max(1200),
  answer: z.string().trim().min(2).max(10000),
  citations: z.array(z.any()).max(20),
  note: z.string().trim().max(400).optional(),
  regulationId: z.string().trim().max(60).optional(),
});

const feedbackSchema = z.object({
  type: z.enum(['helpful', 'unclear', 'incorrect_citation', 'did_not_address', 'other']),
  comment: z.string().trim().max(800).default(''),
  questionSnippet: z.string().trim().min(2).max(300),
  citedPages: z.array(z.number().int().min(1).max(200)).max(20).default([]),
  insufficientInfo: z.boolean().default(false),
  traceId: z.string().trim().max(80).optional(),
});

const citationReviewSchema = z.object({
  traceId: z.string().trim().min(2).max(80),
  claimIndex: z.number().int().min(0).max(100),
  claimText: z.string().trim().min(2).max(1000),
  flagStatus: z.enum([
    'verified',
    'needs_review',
    'missing_citation',
    'invalid_citation',
    'insufficient_evidence',
  ]),
  note: z.string().trim().max(800).default(''),
});

const conversationUpsertSchema = z.object({
  id: z.string().trim().min(3).max(80),
  title: z.string().trim().min(1).max(120),
  createdAt: z.string().trim().min(8).max(50),
  updatedAt: z.string().trim().min(8).max(50),
  messages: z.array(z.any()).max(120),
  regulationContext: z.any().optional(),
});

const LABELED_BENCHMARK_QUERIES: Array<{
  id: string;
  category: EvaluationCategory;
  question: string;
  expectedPages: number[];
}> = [
  {
    id: 'Q1',
    category: 'compulsory',
    question: 'What is the minimum attendance needed for course promotion and to write the semester-end exam?',
    expectedPages: [12, 28],
  },
  {
    id: 'Q2',
    category: 'compulsory',
    question: 'I have 78% attendance because of a medical emergency. Can I write the semester-end exam, what must I do, and will I get attendance marks?',
    expectedPages: [12, 28],
  },
  {
    id: 'Q3',
    category: 'compulsory',
    question: 'In the College of Engineering, how are marks split between Semester-In and Semester-End evaluation, and what is needed to pass?',
    expectedPages: [13, 14],
  },
  {
    id: 'Q4',
    category: 'compulsory',
    question: 'Under absolute grading, what letter grade and grade point does 72% get? When can relative grading be used?',
    expectedPages: [16],
  },
  {
    id: 'Q5',
    category: 'compulsory',
    question: 'What are the conditions for First Class with Distinction, and does taking a supplementary exam affect it?',
    expectedPages: [11, 18],
  },
  {
    id: 'Q6',
    category: 'compulsory',
    question: 'Who is eligible for a betterment exam, and how does it affect an Honors degree?',
    expectedPages: [17],
  },
  {
    id: 'Q7',
    category: 'compulsory',
    question: 'What is the maximum number of credits I can register for in a regular semester and in the summer term?',
    expectedPages: [6, 7, 29],
  },
  {
    id: 'Q8',
    category: 'compulsory',
    question: 'What is the difference between a Minor degree and a Double Major in additional credits required?',
    expectedPages: [5],
  },
  {
    id: 'Q9',
    category: 'compulsory',
    question: 'What are the penalties for copying from unauthorised material and for impersonation in an examination?',
    expectedPages: [21, 22],
  },
  {
    id: 'Q10',
    category: 'compulsory',
    question: 'Can I change my branch? Who is eligible, and from which semester does the change take effect?',
    expectedPages: [10, 11, 28],
  },
  {
    id: 'U1',
    category: 'unseen',
    question: 'What is the minimum CGPA required to graduate with a B.Tech. degree, and what is the maximum time limit?',
    expectedPages: [10],
  },
  {
    id: 'U2',
    category: 'unseen',
    question: 'How many credits is one Lecture hour, one Practical hour, and one Skill-based practice hour under L-T-P-S?',
    expectedPages: [4],
  },
  {
    id: 'U3',
    category: 'unseen',
    question: 'What happens if a student commits a third plagiarism offense?',
    expectedPages: [22, 23],
  },
];

function safeReadJson<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

function buildScenarioStructure(answer: string, insufficientInfo: boolean, sections: string[]) {
  if (insufficientInfo) {
    return {
      relevantRegulation: 'No matching regulation located in KLH_Document.pdf.',
      conditionsMentioned: 'None identified inside the indexed handbook passages.',
      exceptionsIfDocumented: 'No documented exception applies to this scenario in the PDF.',
      notEstablishedByDocument:
        'The official academic regulations PDF does not cover this scenario or establish an eligibility decision for it.',
    };
  }

  const lines = answer
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('|'));

  const exceptionLines = lines.filter((l) =>
    /\b(except|exception|waiver|condonation|relaxation|marginal|hospitalization|medical|sports|discretion|exempt)\b/i.test(
      l
    )
  );
  const conditionLines = lines.filter((l) =>
    /\b(must|require|minimum|maximum|eligible|condition|unless|within|prior approval|at least|less than|greater than|85%|75%|40%|60%)\b/i.test(
      l
    )
  );
  const notCoveredLines = lines.filter((l) =>
    /\b(not specify|not specified|does not state|does not cover|not mentioned|cannot determine|official decision)\b/i.test(
      l
    )
  );

  return {
    relevantRegulation:
      sections.length > 0 ? sections.join(' · ') : 'Matched KLH_Document.pdf regulation passages',
    conditionsMentioned:
      conditionLines.length > 0
        ? conditionLines.slice(0, 3).join(' ')
        : lines.slice(0, 2).join(' ') || 'See grounded explanation above.',
    exceptionsIfDocumented:
      exceptionLines.length > 0
        ? exceptionLines.slice(0, 3).join(' ')
        : 'No explicit exception was cited in the matched passages for this scenario.',
    notEstablishedByDocument:
      notCoveredLines.length > 0
        ? notCoveredLines.slice(0, 2).join(' ')
        : 'This tool explains documented handbook rules only and never issues an official eligibility decision, fee quote, or undocumented exception. Confirm individual cases with the Dean of Academics or Department Year Coordinator.',
  };
}

export function registerPlatformRoutes(
  app: Express,
  rateLimiters: {
    authLimiter: (req: Request, res: Response, next: (err?: unknown) => void) => void;
    askLimiter: (req: Request, res: Response, next: (err?: unknown) => void) => void;
    facultyHeavyLimiter: (req: Request, res: Response, next: (err?: unknown) => void) => void;
  },
  formatApiError: (err: unknown) => { status: number; message: string }
): void {
  // ---------------- AUTHENTICATION ROUTES ----------------

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const envConfigured = isFacultyEnvPasscodeConfigured();
    const hasClaimedFaculty = platformStore.hasFacultyAccount();
    const providerMode = getAuthProviderMode();

    const payload: AuthStatusPayload = {
      providerMode,
      facultySetupRequired: !envConfigured && !hasClaimedFaculty,
      facultyEnvConfigured: envConfigured,
      demoStudentEnabled: true,
      ssoConfigured: false,
      ssoProviderLabel: 'Future KLH OIDC / SAML SSO (Not Configured)',
    };
    res.json(payload);
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const stored = req.user ? platformStore.findUserById(req.user.id) : undefined;
    res.json({
      user: {
        ...req.user,
        privacyShareAnonymizedTrace: stored?.privacyShareAnonymizedTrace ?? true,
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    revokeToken(req.tokenJti);
    res.json({ ok: true });
  });

  app.patch('/api/auth/privacy', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ shareAnonymizedTrace: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid privacy preference.' });
      return;
    }
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const updated = platformStore.updateUserPrivacy(req.user.id, parsed.data.shareAnonymizedTrace);
    res.json({
      user: updated ?? {
        ...req.user,
        privacyShareAnonymizedTrace: parsed.data.shareAnonymizedTrace,
      },
    });
  });

  // Always creates a strictly 'student' role account — ignores any client-provided role
  app.post('/api/auth/student/register', rateLimiters.authLimiter, (req: Request, res: Response) => {
    const parsed = registerStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
      return;
    }

    const existing = platformStore.findUserByEmail(parsed.data.email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const created = platformStore.createUser({
      email: parsed.data.email,
      name: parsed.data.name,
      role: 'student',
      passwordHash: hashPassword(parsed.data.password),
      department: parsed.data.department || 'Y25 B.Tech. AI & Data Science',
    });

    const user: AuthUser = {
      id: created.id,
      email: created.email,
      name: created.name,
      role: 'student',
      authProvider: 'demo',
      department: created.department,
      createdAt: created.createdAt,
      privacyShareAnonymizedTrace: created.privacyShareAnonymizedTrace,
    };
    const session = issueSessionToken(user);
    res.status(201).json({ user, token: session.token, expiresAt: session.expiresAt });
  });

  app.post('/api/auth/student/login', rateLimiters.authLimiter, (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.' });
      return;
    }

    const record = platformStore.findUserByEmail(parsed.data.email);
    if (!record || record.role !== 'student' || !verifyPassword(parsed.data.password, record.passwordHash)) {
      res.status(401).json({ error: 'Invalid student email or password.' });
      return;
    }

    const user: AuthUser = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: 'student',
      authProvider: 'demo',
      department: record.department,
      createdAt: record.createdAt,
      privacyShareAnonymizedTrace: record.privacyShareAnonymizedTrace,
    };
    const session = issueSessionToken(user);
    res.json({ user, token: session.token, expiresAt: session.expiresAt });
  });

  // Labeled Development/Demo Student session — strictly assigns 'student' role server-side
  app.post('/api/auth/student/demo', rateLimiters.authLimiter, (req: Request, res: Response) => {
    const nameInput =
      typeof req.body?.name === 'string' && req.body.name.trim().length >= 2
        ? req.body.name.trim().slice(0, 60)
        : 'Demo Student';

    const demoEmail = 'student.demo@local.klh-companion';
    let record = platformStore.findUserByEmail(demoEmail);
    if (!record) {
      record = platformStore.createUser({
        email: demoEmail,
        name: nameInput,
        role: 'student',
        // Unreachable random hash so demo account cannot be logged into via password guess
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        department: 'Y25 B.Tech. AI & Data Science',
      });
    }

    const user: AuthUser = {
      id: record.id,
      email: record.email,
      name: nameInput,
      role: 'student',
      authProvider: 'demo',
      department: record.department,
      createdAt: record.createdAt,
      privacyShareAnonymizedTrace: record.privacyShareAnonymizedTrace,
    };
    const session = issueSessionToken(user);
    res.json({ user, token: session.token, expiresAt: session.expiresAt });
  });

  // One-time atomic first-run faculty setup (disabled when FACULTY_PASSCODE env is set or already claimed)
  app.post('/api/auth/faculty/setup', rateLimiters.authLimiter, (req: Request, res: Response) => {
    if (isFacultyEnvPasscodeConfigured()) {
      res.status(403).json({
        error: 'Faculty authentication is managed by the server FACULTY_PASSCODE secret.',
      });
      return;
    }
    if (platformStore.hasFacultyAccount()) {
      res.status(409).json({
        error: 'A faculty administrator account has already been configured. Please sign in.',
      });
      return;
    }

    const parsed = facultySetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid setup data.' });
      return;
    }

    const created = platformStore.createUser({
      email: parsed.data.email,
      name: parsed.data.name,
      role: 'faculty',
      passwordHash: hashPassword(parsed.data.password),
      department: parsed.data.department || 'AI & Data Science — Academic QA',
    });

    const user: AuthUser = {
      id: created.id,
      email: created.email,
      name: created.name,
      role: 'faculty',
      authProvider: 'demo',
      department: created.department,
      createdAt: created.createdAt,
    };

    platformStore.addAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: 'faculty',
      action: 'faculty_first_run_setup',
      target: user.email,
    });

    const session = issueSessionToken(user);
    res.status(201).json({ user, token: session.token, expiresAt: session.expiresAt });
  });

  app.post('/api/auth/faculty/login', rateLimiters.authLimiter, (req: Request, res: Response) => {
    const parsed = facultyLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid faculty credentials.' });
      return;
    }

    const envConfigured = isFacultyEnvPasscodeConfigured();
    if (envConfigured) {
      if (!verifyFacultyEnvPasscode(parsed.data.password)) {
        res.status(401).json({ error: 'Invalid faculty passcode.' });
        return;
      }
      const user: AuthUser = {
        id: 'usr_faculty_env',
        email: parsed.data.email || 'faculty@klh-env.local',
        name: 'Faculty Reviewer',
        role: 'faculty',
        authProvider: 'demo',
        department: 'Academic Quality Assurance',
        createdAt: new Date().toISOString(),
      };
      platformStore.addAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        actorRole: 'faculty',
        action: 'faculty_login',
        metadata: { mode: 'env_passcode' },
      });
      const session = issueSessionToken(user);
      res.json({ user, token: session.token, expiresAt: session.expiresAt });
      return;
    }

    if (!parsed.data.email) {
      res.status(400).json({ error: 'Faculty email is required.' });
      return;
    }

    const record = platformStore.findUserByEmail(parsed.data.email);
    if (!record || record.role !== 'faculty' || !verifyPassword(parsed.data.password, record.passwordHash)) {
      res.status(401).json({ error: 'Invalid faculty email or password.' });
      return;
    }

    const user: AuthUser = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: 'faculty',
      authProvider: 'demo',
      department: record.department,
      createdAt: record.createdAt,
    };

    platformStore.addAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: 'faculty',
      action: 'faculty_login',
      metadata: { mode: 'local_scrypt' },
    });

    const session = issueSessionToken(user);
    res.json({ user, token: session.token, expiresAt: session.expiresAt });
  });

  // ---------------- PUBLIC READ-ONLY HANDBOOK STRUCTURE ----------------

  app.get('/api/regulations/graph', async (_req: Request, res: Response) => {
    try {
      await vectorStore.ensureLoaded();
      const graph = buildRegulationGraph(vectorStore.chunks);
      res.json(graph);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get('/api/regulations/learning-cards', async (req: Request, res: Response) => {
    try {
      await vectorStore.ensureLoaded();
      const regId = typeof req.query.regulationId === 'string' ? req.query.regulationId : undefined;
      const cards = buildLearningCards(vectorStore.chunks, regId || undefined);
      res.json({ cards });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ---------------- STUDENT PRIVATE WORKSPACE ROUTES ----------------

  app.get('/api/student/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    res.json({ conversations: platformStore.getUserConversations(req.user.id) });
  });

  app.post('/api/student/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = conversationUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation payload.' });
      return;
    }
    const saved = platformStore.upsertUserConversation(req.user.id, parsed.data);
    res.json({ conversation: saved });
  });

  app.patch('/api/student/conversations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = z.object({ title: z.string().trim().min(1).max(120) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }
    const ok = platformStore.renameUserConversation(req.user.id, String(req.params.id), parsed.data.title);
    if (!ok) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/student/conversations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ok = platformStore.deleteUserConversation(req.user.id, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/student/saved-answers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    res.json({ savedAnswers: platformStore.getSavedAnswers(req.user.id) });
  });

  app.post('/api/student/saved-answers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = savedAnswerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid saved answer payload.' });
      return;
    }
    const item = platformStore.addSavedAnswer(req.user.id, parsed.data);
    res.status(201).json({ item });
  });

  app.delete('/api/student/saved-answers/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ok = platformStore.deleteSavedAnswer(req.user.id, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Saved answer not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/student/feedback', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid feedback submission.' });
      return;
    }
    // Intentionally omit userId / email to protect student privacy in faculty review
    const record = platformStore.addFeedback(parsed.data);
    platformStore.addNotification({
      audience: 'faculty',
      title: 'New Answer Feedback',
      message: `A student submitted "${parsed.data.type.replace(/_/g, ' ')}" feedback for review.`,
      severity: parsed.data.type === 'incorrect_citation' ? 'warning' : 'info',
    });
    res.status(201).json({ id: record.id, ok: true });
  });

  app.post('/api/scenario-lab', requireAuth, rateLimiters.askLimiter, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ scenario: z.string().trim().min(5).max(1200) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please describe your academic scenario in at least 5 characters.' });
      return;
    }

    try {
      const framedQuestion =
        `Analyze this hypothetical student scenario strictly using KLH_Document.pdf regulations. ` +
        `Clearly identify (1) the relevant regulation, (2) specific conditions mentioned, (3) documented exceptions if any, ` +
        `and (4) anything the document does NOT establish. Do not make an official eligibility decision or invent exceptions. Scenario: ${parsed.data.scenario}`;

      let intermediates: IntermediateTraceLists | undefined;
      const rag = await answerQuestion(framedQuestion, {
        topK: 8,
        enableRerank: true,
        onIntermediates: (lists) => {
          intermediates = lists;
        },
      });

      const sections = Array.from(new Set(rag.citations.map((c) => `${c.section} (p.${c.pageNumber})`)));
      const structured = buildScenarioStructure(rag.answer, rag.insufficientInfo, sections);

      // Record anonymized trace and gap if unsupported
      const trace = buildRetrievalTrace(
        { ...rag, question: parsed.data.scenario },
        'scenario_lab',
        intermediates
      );
      platformStore.addTrace(trace);
      if (rag.insufficientInfo) {
        platformStore.recordKnowledgeGap({ ...rag, question: parsed.data.scenario }, 'runtime');
      }

      const response: ScenarioLabResponse = {
        scenario: parsed.data.scenario,
        rag: { ...rag, question: parsed.data.scenario },
        structured,
      };
      res.json(response);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const items = platformStore.getNotifications(req.user.role).map((n) => ({
      ...n,
      read: n.readBy.includes(req.user!.id),
    }));
    res.json({ notifications: items });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    platformStore.markNotificationRead(req.user.id, String(req.params.id));
    res.json({ ok: true });
  });

  // ---------------- FACULTY-ONLY INTELLIGENCE ROUTES (STRICT RBAC) ----------------

  app.get('/api/faculty/overview', requireRole('faculty'), async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await vectorStore.ensureLoaded();
    } catch {
      // handled gracefully below
    }
    const cfg = vectorStore.config;
    const baseline = safeReadJson<BaselineEvaluationReport>(path.resolve('data/evaluation_baseline.json'));
    const current = safeReadJson<EvaluationReport>(path.resolve('data/evaluation_results.json'));
    const traces = platformStore.getTraces(100);
    const reviews = platformStore.getCitationReviews();
    const gaps = platformStore.getKnowledgeGaps();
    const feedback = platformStore.getFeedback();
    const audit = platformStore.getAuditLog(12);

    const isItemPassed = (r: EvaluationReport['results'][number]): boolean => {
      if (r.passed !== undefined) return r.passed;
      if (r.category === 'out_of_scope' || r.category === 'unsupported') {
        return r.outOfScopeHandled ?? r.insufficientInfo;
      }
      return !r.insufficientInfo && (r.pageCitationHit ?? true);
    };

    const currentSummary = current
      ? {
          generatedAt: current.generatedAt,
          pipelineVersion: current.pipelineVersion ?? 'baseline-v1-snapshot',
          totalEvaluated: current.summary.totalEvaluated ?? current.results.length,
          passedCount:
            current.summary.passedCount ?? current.results.filter(isItemPassed).length,
          failedCount:
            current.summary.failedCount ??
            current.results.length - current.results.filter(isItemPassed).length,
          citationAccuracy: current.summary.citationAccuracy,
          answerFaithfulness: current.summary.answerFaithfulness,
          correctRefusalRate:
            current.summary.correctRefusalRate ??
            (current.summary.outOfScopeTotal > 0
              ? current.summary.outOfScopeProperlyRefused / current.summary.outOfScopeTotal
              : undefined),
          successfulAnswerRate: current.summary.successfulAnswerRate,
          avgLatencyMs: current.summary.avgLatencyMs,
          failedCases: current.results
            .filter((r) => !isItemPassed(r))
            .map((r) => ({
              id: r.id,
              category: r.category,
              question: r.question,
              actualOutcome: r.actualOutcome ?? 'Needs review',
            })),
        }
      : null;

    const payload: FacultyOverviewPayload = {
      system: {
        ready: vectorStore.isLoaded,
        sourceDocument: cfg?.sourcePdf ?? 'KLH_Document.pdf',
        pageCount: cfg?.pageCount ?? 0,
        tableCount: cfg?.tableCount ?? 0,
        chunkCount: cfg?.chunkCount ?? 0,
        embeddingModel: cfg?.embeddingModel ?? EMBEDDING_MODEL,
        generationModel: GENERATION_MODEL,
        lastIndexedAt: cfg?.createdAt ?? null,
        pdfSha256Short: cfg?.pdfSha256 ? cfg.pdfSha256.slice(0, 12) : null,
        geminiConfigured: isGeminiConfigured(),
        authProviderMode: getAuthProviderMode(),
      },
      baseline: baseline
        ? {
            generatedAt: baseline.generatedAt,
            resultCount: baseline.results.length,
            compulsoryAnswered: baseline.summary.compulsoryAnswered,
            compulsoryTotal: baseline.summary.compulsoryTotal,
            compulsoryPageCitationHits: baseline.summary.compulsoryPageCitationHits,
            unseenAnswered: baseline.summary.unseenAnswered,
            unseenTotal: baseline.summary.unseenTotal,
            outOfScopeProperlyRefused: baseline.summary.outOfScopeProperlyRefused,
            outOfScopeTotal: baseline.summary.outOfScopeTotal,
            avgLatencyMs: baseline.summary.avgLatencyMs,
          }
        : null,
      currentEvaluation: currentSummary,
      counts: {
        traceCount: traces.length,
        citationReviewCount: reviews.length,
        flaggedCitationCount: reviews.filter((r) => r.flagStatus !== 'verified').length,
        openKnowledgeGaps: gaps.filter((g) => g.status !== 'resolved').length,
        totalKnowledgeGaps: gaps.length,
        feedbackCount: feedback.length,
        unreviewedFeedbackCount: feedback.filter((f) => f.status === 'new').length,
        auditEventCount: platformStore.getAuditLog(300).length,
      },
      recentAudit: audit,
      recentTraces: traces.slice(0, 8).map((t) => ({
        id: t.id,
        createdAt: t.createdAt,
        source: t.source,
        question: t.question,
        evidenceTier: t.evidenceTier,
        insufficientInfo: t.insufficientInfo,
        totalMs: t.totalMs,
        citationStatus: t.citationVerification.status,
      })),
      recentKnowledgeGaps: gaps.slice(0, 6),
    };

    res.json(payload);
  });

  app.get('/api/faculty/traces', requireRole('faculty'), (_req: AuthenticatedRequest, res: Response) => {
    res.json({ traces: platformStore.getTraces(80) });
  });

  app.get('/api/faculty/traces/:id', requireRole('faculty'), (req: AuthenticatedRequest, res: Response) => {
    const trace = platformStore.getTraceById(String(req.params.id));
    if (!trace) {
      res.status(404).json({ error: 'Trace not found.' });
      return;
    }
    res.json({ trace });
  });

  app.post(
    '/api/faculty/trace/run',
    requireRole('faculty'),
    rateLimiters.askLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = z
        .object({
          question: z.string().trim().min(2).max(1200),
          topK: z.number().int().min(3).max(14).optional(),
          enableRerank: z.boolean().optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid query.' });
        return;
      }

      try {
        let intermediates: IntermediateTraceLists | undefined;
        const rag = await answerQuestion(parsed.data.question, {
          topK: parsed.data.topK ?? 8,
          enableRerank: parsed.data.enableRerank ?? true,
          onIntermediates: (lists) => {
            intermediates = lists;
          },
        });
        const trace = buildRetrievalTrace(rag, 'faculty_inspector', intermediates);
        platformStore.addTrace(trace);
        if (rag.insufficientInfo) {
          platformStore.recordKnowledgeGap(rag, 'runtime');
        }
        if (req.user) {
          platformStore.addAuditLog({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: 'faculty',
            action: 'run_retrieval_trace',
            target: trace.id,
            metadata: { totalMs: trace.totalMs, insufficientInfo: trace.insufficientInfo },
          });
        }
        res.json({ trace });
      } catch (err) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.get('/api/faculty/citations/audits', requireRole('faculty'), (_req: AuthenticatedRequest, res: Response) => {
    const traces = platformStore.getTraces(60);
    const reviews = platformStore.getCitationReviews();
    res.json({ traces, reviews });
  });

  app.post('/api/faculty/citations/reviews', requireRole('faculty'), (req: AuthenticatedRequest, res: Response) => {
    const parsed = citationReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid review note.' });
      return;
    }
    const reviewer = req.user?.email ?? 'faculty';
    const review = platformStore.addCitationReview({
      ...parsed.data,
      reviewedBy: reviewer,
    });
    if (req.user) {
      platformStore.addAuditLog({
        actorId: req.user.id,
        actorEmail: req.user.email,
        actorRole: 'faculty',
        action: 'citation_review_note',
        target: parsed.data.traceId,
        metadata: { flagStatus: parsed.data.flagStatus, claimIndex: parsed.data.claimIndex },
      });
    }
    res.status(201).json({ review });
  });

  app.get('/api/faculty/knowledge-gaps', requireRole('faculty'), (_req: AuthenticatedRequest, res: Response) => {
    res.json({ gaps: platformStore.getKnowledgeGaps() });
  });

  app.patch('/api/faculty/knowledge-gaps/:id', requireRole('faculty'), (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        status: z.enum(['open', 'under_review', 'resolved']),
        reviewNote: z.string().trim().max(500).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update.' });
      return;
    }
    const updated = platformStore.updateKnowledgeGap(
      String(req.params.id),
      parsed.data.status as KnowledgeGapStatus,
      parsed.data.reviewNote
    );
    if (!updated) {
      res.status(404).json({ error: 'Knowledge gap not found.' });
      return;
    }
    if (req.user) {
      platformStore.addAuditLog({
        actorId: req.user.id,
        actorEmail: req.user.email,
        actorRole: 'faculty',
        action: 'update_knowledge_gap',
        target: updated.id,
        metadata: { status: updated.status },
      });
    }
    res.json({ gap: updated });
  });

  app.get('/api/faculty/feedback', requireRole('faculty'), (_req: AuthenticatedRequest, res: Response) => {
    const items = platformStore.getFeedback();
    const summary = {
      total: items.length,
      helpful: items.filter((f) => f.type === 'helpful').length,
      unclear: items.filter((f) => f.type === 'unclear').length,
      incorrect_citation: items.filter((f) => f.type === 'incorrect_citation').length,
      did_not_address: items.filter((f) => f.type === 'did_not_address').length,
      other: items.filter((f) => f.type === 'other').length,
      unreviewed: items.filter((f) => f.status === 'new').length,
    };
    res.json({ summary, items });
  });

  app.patch('/api/faculty/feedback/:id', requireRole('faculty'), (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        status: z.enum(['new', 'reviewed', 'resolved']),
        facultyNote: z.string().trim().max(500).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid feedback update.' });
      return;
    }
    const updated = platformStore.updateFeedbackStatus(
      String(req.params.id),
      parsed.data.status as FeedbackRecord['status'],
      parsed.data.facultyNote
    );
    if (!updated) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }
    if (req.user) {
      platformStore.addAuditLog({
        actorId: req.user.id,
        actorEmail: req.user.email,
        actorRole: 'faculty',
        action: 'review_feedback',
        target: updated.id,
        metadata: { status: updated.status },
      });
    }
    res.json({ item: updated });
  });

  app.get('/api/faculty/audit-log', requireRole('faculty'), (_req: AuthenticatedRequest, res: Response) => {
    res.json({ entries: platformStore.getAuditLog(120) });
  });

  // Real 4-way Retrieval Comparison Lab (Dense vs BM25 vs Hybrid RRF vs Hybrid RRF + Reranker)
  app.post(
    '/api/faculty/retrieval-lab/compare',
    requireRole('faculty'),
    rateLimiters.facultyHeavyLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = z
        .object({
          k: z.number().int().min(3).max(12).default(8),
          queryIds: z.array(z.string()).max(13).optional(),
          customQuery: z.string().trim().min(2).max(500).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid comparison parameters.' });
        return;
      }

      try {
        await vectorStore.ensureLoaded();
        const embeddedChunks = vectorStore.getEmbeddedChunks();
        const k = parsed.data.k;

        const cases =
          parsed.data.queryIds && parsed.data.queryIds.length > 0
            ? LABELED_BENCHMARK_QUERIES.filter((q) => parsed.data.queryIds!.includes(q.id))
            : LABELED_BENCHMARK_QUERIES;

        if (cases.length === 0) {
          res.status(400).json({ error: 'No valid labeled benchmark queries selected.' });
          return;
        }

        const texts = cases.map((c) => c.question);
        const embeddings = await embedTexts(texts, Math.min(5, texts.length));

        const modes: RetrievalMode[] = ['dense', 'bm25', 'hybrid_rrf', 'hybrid_rrf_rerank'];
        const modeLabels: Record<RetrievalMode, string> = {
          dense: 'Dense Vector Only',
          bm25: 'BM25 Lexical Only',
          hybrid_rrf: 'Hybrid RRF',
          hybrid_rrf_rerank: 'Hybrid RRF + Reranker',
        };

        const accum: Record<
          RetrievalMode,
          { precision: number; recall: number; rr: number; hits: number; latency: number }
        > = {
          dense: { precision: 0, recall: 0, rr: 0, hits: 0, latency: 0 },
          bm25: { precision: 0, recall: 0, rr: 0, hits: 0, latency: 0 },
          hybrid_rrf: { precision: 0, recall: 0, rr: 0, hits: 0, latency: 0 },
          hybrid_rrf_rerank: { precision: 0, recall: 0, rr: 0, hits: 0, latency: 0 },
        };

        const examples: RetrievalComparisonExample[] = [];

        for (let i = 0; i < cases.length; i++) {
          const tc = cases[i];
          const resByMode = compareRetrievalModes(tc.question, embeddings[i], embeddedChunks, k);
          const byModeOut = {} as RetrievalComparisonExample['byMode'];

          for (const m of modes) {
            const single = resByMode[m];
            const metrics = computePageRetrievalMetrics(single.pages, tc.expectedPages, k);
            accum[m].precision += metrics.precisionAtK;
            accum[m].recall += metrics.recallAtK;
            accum[m].rr += metrics.reciprocalRank;
            accum[m].hits += metrics.hit ? 1 : 0;
            accum[m].latency += single.latencyMs;

            byModeOut[m] = {
              pages: single.pages,
              precisionAtK: metrics.precisionAtK,
              recallAtK: metrics.recallAtK,
              reciprocalRank: metrics.reciprocalRank,
              hit: metrics.hit,
              latencyMs: single.latencyMs,
            };
          }

          examples.push({
            id: tc.id,
            question: tc.question,
            expectedPages: tc.expectedPages,
            byMode: byModeOut,
          });
        }

        const n = cases.length;
        const modeMetrics: RetrievalModeMetrics[] = modes.map((m) => ({
          mode: m,
          label: modeLabels[m],
          k,
          sampleSize: n,
          recallAtK: Number((accum[m].recall / n).toFixed(4)),
          precisionAtK: Number((accum[m].precision / n).toFixed(4)),
          mrr: Number((accum[m].rr / n).toFixed(4)),
          pageHitRate: Number((accum[m].hits / n).toFixed(4)),
          avgLatencyMs: Number((accum[m].latency / n).toFixed(2)),
        }));

        const report: RetrievalComparisonReport = {
          generatedAt: new Date().toISOString(),
          k,
          sampleSize: n,
          source: 'live_vector_store',
          embeddingSource: 'live_api',
          modes: modeMetrics,
          examples,
          note: 'Scores are computed live against data/vector_store.json (143 chunks). Latency reflects local scoring only (excluding embedding API time).',
        };

        if (req.user) {
          platformStore.addAuditLog({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: 'faculty',
            action: 'run_retrieval_comparison_lab',
            metadata: { k, sampleSize: n },
          });
        }

        res.json(report);
      } catch (err) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Knowledge Management (controlled version metadata + non-destructive chunk preview)
  app.get('/api/faculty/knowledge-versions', requireRole('faculty'), async (_req: AuthenticatedRequest, res: Response) => {
    try {
      await vectorStore.ensureLoaded();
    } catch {
      // handled below
    }
    const cfg = vectorStore.config;
    const versions = cfg
      ? platformStore.ensureActiveVersion({
          id: 'ver_active_klh_y25',
          filename: cfg.sourcePdf,
          label: 'Active Hackathon Source — Y25 B.Tech. AI & DS',
          status: 'active',
          sha256Short: cfg.pdfSha256.slice(0, 12),
          pageCount: cfg.pageCount,
          tableCount: cfg.tableCount,
          chunkCount: cfg.chunkCount,
          embeddingModel: cfg.embeddingModel,
          uploadedAt: cfg.createdAt,
          uploadedBy: 'System Ingestion',
          notes: 'Locked as the exclusive academic knowledge source. Cannot be replaced without explicit faculty approval.',
        })
      : platformStore.getKnowledgeVersions();

    res.json({
      activeLockedToSinglePdf: true,
      versions,
      chunkConfig: {
        targetChars: cfg?.chunkTargetChars ?? DEFAULT_CHUNK_TARGET_CHARS,
        overlapChars: cfg?.chunkOverlapChars ?? DEFAULT_CHUNK_OVERLAP_CHARS,
      },
    });
  });

  app.post('/api/faculty/knowledge-versions/preview', requireRole('faculty'), (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        filename: z.string().trim().min(2).max(120),
        label: z.string().trim().min(2).max(120),
        sampleText: z.string().trim().min(20).max(50000),
        targetChars: z.number().int().min(300).max(2000).default(1100),
        overlapChars: z.number().int().min(50).max(500).default(220),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid preview input.' });
      return;
    }

    const previewChunks = buildChunksFromPages(
      [
        {
          pdfPage: 1,
          printedPage: 1,
          headerText: parsed.data.filename,
          tableCount: parsed.data.sampleText.includes('|') ? 1 : 0,
          rawText: parsed.data.sampleText,
          blocks: [
            {
              type: parsed.data.sampleText.includes('|') ? 'table' : 'text',
              text: parsed.data.sampleText,
              heading: parsed.data.label,
            },
          ],
        },
      ],
      {
        targetChars: parsed.data.targetChars,
        overlapChars: parsed.data.overlapChars,
      }
    );

    const staged = platformStore.addStagedKnowledgeVersion({
      filename: parsed.data.filename,
      label: parsed.data.label,
      status: 'staged',
      sha256Short: crypto.createHash('sha256').update(parsed.data.sampleText).digest('hex').slice(0, 12),
      pageCount: 1,
      tableCount: parsed.data.sampleText.includes('|') ? 1 : 0,
      chunkCount: previewChunks.length,
      embeddingModel: EMBEDDING_MODEL,
      uploadedBy: req.user?.email ?? 'faculty',
      notes: 'Preview staged only — active KLH_Document.pdf index remains untouched.',
    });

    if (req.user) {
      platformStore.addAuditLog({
        actorId: req.user.id,
        actorEmail: req.user.email,
        actorRole: 'faculty',
        action: 'stage_knowledge_preview',
        target: staged.id,
        metadata: { filename: staged.filename, chunkCount: previewChunks.length },
      });
    }

    res.json({
      staged,
      previewChunks: previewChunks.slice(0, 15),
      activeIndexModified: false,
    });
  });

  // Live targeted evaluation runner (for faculty to run a single question live through the trace pipeline)
  app.post(
    '/api/faculty/evaluation/run-one',
    requireRole('faculty'),
    rateLimiters.askLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = z.object({ question: z.string().trim().min(2).max(1200) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Valid question required.' });
        return;
      }
      try {
        let intermediates: IntermediateTraceLists | undefined;
        const rag = await answerQuestion(parsed.data.question, {
          topK: 8,
          enableRerank: true,
          onIntermediates: (lists) => {
            intermediates = lists;
          },
        });
        const trace = buildRetrievalTrace(rag, 'evaluation', intermediates);
        platformStore.addTrace(trace);
        if (rag.insufficientInfo) {
          platformStore.recordKnowledgeGap(rag, 'evaluation');
        }
        if (req.user) {
          platformStore.addAuditLog({
            actorId: req.user.id,
            actorEmail: req.user.email,
            actorRole: 'faculty',
            action: 'run_evaluation_query',
            target: trace.id,
          });
        }
        res.json({ rag, trace });
      } catch (err) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Read-only latest CLI-verified PS1 27-query matrix snapshot + aggregate retrieval ablation (student + faculty evaluation demo)
  app.get('/api/evaluation/matrix-latest', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const matrixPath = path.resolve(process.cwd(), 'data', 'ps1_matrix_results.json');
      const report = fs.existsSync(matrixPath)
        ? (JSON.parse(fs.readFileSync(matrixPath, 'utf-8')) as Record<string, unknown>)
        : null;

      let retrievalAblation: {
        baseline: unknown;
        improved: unknown;
      } | null = null;
      const evalPath = path.resolve(process.cwd(), 'data', 'evaluation_results.json');
      if (fs.existsSync(evalPath)) {
        const evalData = JSON.parse(fs.readFileSync(evalPath, 'utf-8')) as {
          summary?: { retrievalBaseline?: unknown; retrievalImproved?: unknown };
        };
        if (evalData.summary?.retrievalBaseline && evalData.summary?.retrievalImproved) {
          retrievalAblation = {
            baseline: evalData.summary.retrievalBaseline,
            improved: evalData.summary.retrievalImproved,
          };
        }
      }

      res.json({ report, retrievalAblation });
    } catch {
      res.json({ report: null, retrievalAblation: null });
    }
  });
}

