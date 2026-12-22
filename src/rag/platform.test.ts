import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessRole,
  hashPassword,
  issueSessionToken,
  revokeToken,
  verifyPassword,
  verifySessionToken,
} from '../../server/auth.ts';
import { buildLearningCards, buildRegulationGraph } from './regulationGraph.ts';
import { compareRetrievalModes } from './retrievalComparison.ts';
import type { ChunkRecord, EmbeddedChunk, EvaluationItem } from '../types/rag.ts';
import type { HydratedRegulation } from '../data/regulations.ts';
import { buildAcademicJourneyStages } from '../utils/academicJourney.ts';
import {
  deriveGapTopic,
  filterEvaluationItems,
  formatGapReviewNote,
  getEvaluationItemStatus,
  parseGapClassification,
} from '../utils/platformHelpers.ts';

test('hashPassword and verifyPassword use salted scrypt and reject wrong passwords', () => {
  const hash1 = hashPassword('StrongFacultyPass!1');
  const hash2 = hashPassword('StrongFacultyPass!1');
  assert.ok(hash1.startsWith('scrypt:'));
  assert.notEqual(hash1, hash2); // random per-user salt
  assert.equal(verifyPassword('StrongFacultyPass!1', hash1), true);
  assert.equal(verifyPassword('WrongPassword', hash1), false);
  assert.equal(verifyPassword('StrongFacultyPass!1', 'invalid-format'), false);
});

test('issueSessionToken and verifySessionToken reject tampered and revoked tokens', () => {
  const studentSession = issueSessionToken({
    id: 'usr_1',
    email: 's@example.edu',
    name: 'Student One',
    role: 'student',
    authProvider: 'demo',
    createdAt: new Date().toISOString(),
  });

  const valid = verifySessionToken(studentSession.token);
  assert.ok(valid);
  assert.equal(valid.role, 'student');

  // Tamper payload to attempt role escalation to faculty
  const [, sig] = studentSession.token.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({ ...valid, role: 'faculty' })
  ).toString('base64url');
  assert.equal(verifySessionToken(`${forgedPayload}.${sig}`), null);

  // Revocation blocks reuse
  revokeToken(valid.jti);
  assert.equal(verifySessionToken(studentSession.token), null);
});

test('canAccessRole strictly blocks students from faculty endpoints', () => {
  assert.equal(canAccessRole('student', 'student'), true);
  assert.equal(canAccessRole('student', 'faculty'), false);
  assert.equal(canAccessRole('faculty', 'student'), true);
  assert.equal(canAccessRole('faculty', 'faculty'), true);
});

test('compareRetrievalModes returns all four modes with ranked pages', () => {
  const chunks: EmbeddedChunk[] = [
    {
      id: 'p12_c01',
      pageNumber: 12,
      pdfPage: 11,
      section: 'Attendance policy',
      chunkType: 'text',
      chunkIndexOnPage: 1,
      text: 'Minimum attendance is 85% for promotion and semester-end examination. Condonation up to 10% for medical emergencies.',
      charCount: 118,
      approxTokens: 30,
      hasTable: false,
      embedding: [0.95, 0.2, 0.0],
    },
    {
      id: 'p16_c01',
      pageNumber: 16,
      pdfPage: 15,
      section: 'Grading Process',
      chunkType: 'table',
      chunkIndexOnPage: 1,
      text: '| Very Good | A | 8 | 70 - 79 |',
      charCount: 33,
      approxTokens: 9,
      hasTable: true,
      embedding: [0.1, 0.95, 0.0],
    },
    {
      id: 'p05_c01',
      pageNumber: 5,
      pdfPage: 4,
      section: 'Program Add-ons',
      chunkType: 'text',
      chunkIndexOnPage: 1,
      text: 'Minor degree requires 20 additional credits. Double Major requires 40 additional credits.',
      charCount: 90,
      approxTokens: 22,
      hasTable: false,
      embedding: [0.0, 0.1, 0.98],
    },
  ];

  const out = compareRetrievalModes('minimum attendance 85% condonation', [0.92, 0.18, 0.05], chunks, 2);
  assert.equal(out.dense.pages[0], 12);
  assert.equal(out.bm25.pages[0], 12);
  assert.equal(out.hybrid_rrf.pages[0], 12);
  assert.equal(out.hybrid_rrf_rerank.pages[0], 12);
  assert.ok(out.hybrid_rrf_rerank.latencyMs >= 0);
});

test('buildRegulationGraph and buildLearningCards derive cross-references strictly from PDF chunks', () => {
  const chunks: ChunkRecord[] = [
    {
      id: 'p12_c01',
      pageNumber: 12,
      pdfPage: 11,
      section: 'Attendance requirements leading to promotion',
      chunkType: 'text',
      chunkIndexOnPage: 1,
      text: 'Minimum attendance of 85% is required for course promotion and semester-end exam. Condonation up to 10% may be approved for medical emergencies.',
      charCount: 145,
      approxTokens: 36,
      hasTable: false,
    },
    {
      id: 'p13_c01',
      pageNumber: 13,
      pdfPage: 12,
      section: 'Eligibility for appearing Sem-End Examination',
      chunkType: 'text',
      chunkIndexOnPage: 1,
      text: 'A student is eligible for the semester-end examination unless ineligible due to shortfall of attendance, acts of indiscipline, or non-payment of fees.',
      charCount: 150,
      approxTokens: 38,
      hasTable: false,
    },
  ];

  const graph = buildRegulationGraph(chunks);
  assert.ok(graph.nodes.length >= 2);
  assert.ok(Array.isArray(graph.edges));

  const cards = buildLearningCards(chunks);
  assert.ok(cards.length >= 2);
  assert.ok(cards.every((c) => c.pageNumber >= 1 && c.suggestedQuestion.length > 5));
});

test('getEvaluationItemStatus and filterEvaluationItems never treat empty or incomplete runs as passed', () => {
  const base: EvaluationItem = {
    id: 'E1',
    category: 'compulsory',
    question: 'Min attendance?',
    answer: '85% attendance required.',
    insufficientInfo: false,
    confidence: 'high',
    citedPages: [12],
    citedSections: ['Attendance'],
    topScoreDense: 0.9,
    topScoreBm25: 10,
    totalMs: 1200,
    pageCitationHit: true,
    citations: [],
  };

  assert.equal(getEvaluationItemStatus({ ...base, answer: '' }), 'pending');
  assert.equal(getEvaluationItemStatus({ ...base, passed: undefined, pageCitationHit: undefined }), 'pending');
  assert.equal(getEvaluationItemStatus({ ...base, passed: false }), 'failed');
  assert.equal(getEvaluationItemStatus({ ...base, passed: true }), 'passed');
  assert.equal(getEvaluationItemStatus({ ...base, category: 'out_of_scope', insufficientInfo: true, outOfScopeHandled: true }), 'passed');
  assert.equal(getEvaluationItemStatus({ ...base, category: 'out_of_scope', insufficientInfo: false, outOfScopeHandled: false }), 'failed');

  const items: EvaluationItem[] = [
    { ...base, id: '1', passed: true },
    { ...base, id: '2', passed: false, category: 'unseen' },
    { ...base, id: '3', answer: '', category: 'compulsory' },
  ];

  assert.equal(filterEvaluationItems(items, 'all', 'all').length, 3);
  assert.equal(filterEvaluationItems(items, 'passed', 'all').length, 1);
  assert.equal(filterEvaluationItems(items, 'failed', 'unseen').length, 1);
  assert.equal(filterEvaluationItems(items, 'pending', 'compulsory').length, 1);
});

test('parseGapClassification, formatGapReviewNote, and deriveGapTopic round-trip cleanly', () => {
  const note1 = formatGapReviewNote('out_of_source', 'Hostel fees not in PDF');
  assert.equal(note1, '[Out of Source] Hostel fees not in PDF');
  assert.deepEqual(parseGapClassification(note1), {
    classification: 'out_of_source',
    noteBody: 'Hostel fees not in PDF',
  });

  const note2 = formatGapReviewNote('retrieval_weakness', 'Check synonym table');
  assert.deepEqual(parseGapClassification(note2), {
    classification: 'retrieval_weakness',
    noteBody: 'Check synonym table',
  });

  assert.deepEqual(parseGapClassification('Plain note'), {
    classification: 'unclassified',
    noteBody: 'Plain note',
  });

  assert.equal(deriveGapTopic('What is the hostel mess fee refund?'), 'Hostel & Campus Living');
  assert.equal(deriveGapTopic('Can I get an attendance waiver with 9.0 CGPA?'), 'Attendance & Waivers');
  assert.equal(deriveGapTopic('What is the bus route schedule?'), 'Transport & Commute');
  assert.equal(deriveGapTopic('What is the Double Major credit requirement?'), 'Programs & Credits');
});

test('buildAcademicJourneyStages builds grounded stages only from provided regulations', () => {
  assert.deepEqual(buildAcademicJourneyStages([]), []);

  const mockReg: HydratedRegulation = {
    id: 'attendance',
    title: 'Attendance & Waivers',
    shortTitle: 'Attendance',
    description: 'Minimum attendance and condonation rules.',
    iconName: 'calendar',
    pages: [12],
    pageLabel: 'p. 12',
    firstPdfPage: 11,
    summaryExcerpt: 'Minimum attendance of 85% is required for course promotion.',
    suggestedQuestion: 'What is the minimum attendance?',
    sections: [
      {
        heading: 'Attendance requirements',
        pages: [12],
        pdfPages: [11],
        chunks: [
          {
            id: 'p12_c01',
            pageNumber: 12,
            pdfPage: 11,
            section: 'Attendance requirements',
            chunkType: 'text',
            chunkIndexOnPage: 1,
            text: 'Minimum attendance of 85% is required for course promotion and semester-end exam.',
            charCount: 82,
            approxTokens: 20,
            hasTable: false,
          },
        ],
      },
    ],
    chunkCount: 1,
    hasTable: false,
  };

  const stages = buildAcademicJourneyStages([mockReg]);
  assert.ok(stages.length >= 1);
  assert.equal(stages[0].regulationId, 'attendance');
  assert.ok(stages[0].officialRuleSummary.length >= 1);
  assert.ok(stages[0].guidanceNote.length > 0);
});
