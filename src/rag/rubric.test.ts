import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPULSORY_TEST_CASES,
  EVALUATION_CRITERIA,
  OUT_OF_SCOPE_TEST_CASES,
  UNSEEN_TEST_CASES,
} from '../data/evaluationMatrix.ts';
import {
  assessFactCoverage,
  assessOutOfScopeRefusal,
  buildRubricSummary,
  classifyCitationAudit,
  type EvaluatedCaseRun,
} from '../utils/rubricEvaluator.ts';

test('evaluation matrix totals 100 marks with exact PS1 counts', () => {
  const total = EVALUATION_CRITERIA.reduce((sum, c) => sum + c.maxMarks, 0);
  assert.equal(total, 100);
  assert.equal(COMPULSORY_TEST_CASES.length, 10);
  assert.ok(UNSEEN_TEST_CASES.length >= 8);
  assert.ok(OUT_OF_SCOPE_TEST_CASES.length >= 8);
  // Ensure unseen questions have distinct ids from compulsory
  const compIds = new Set(COMPULSORY_TEST_CASES.map((c) => c.id));
  for (const u of UNSEEN_TEST_CASES) {
    assert.equal(compIds.has(u.id), false);
    assert.ok(u.expectedFacts.length >= 2);
  }
});

test('assessFactCoverage passes complete cited answers and flags missing facts', () => {
  const q1 = COMPULSORY_TEST_CASES[0];
  const full = assessFactCoverage(
    'You need a minimum of 85% attendance for both course promotion and appearing for the semester-end exam [S1].',
    [{ sourceId: 'S1', pageNumber: 12, pdfPage: 11 }],
    q1,
    false,
  );
  assert.equal(full.verdict, 'pass');
  assert.equal(full.missingFacts.length, 0);
  assert.equal(full.pageHit, true);

  const partial = assessFactCoverage(
    'Minimum attendance required is 85% [S1].',
    [{ sourceId: 'S1', pageNumber: 12, pdfPage: 11 }],
    q1,
    false,
  );
  assert.equal(partial.verdict, 'partial');
  assert.equal(partial.missingFacts.length, 1);

  const refused = assessFactCoverage(
    'This information is not available.',
    [],
    q1,
    true,
  );
  assert.equal(refused.verdict, 'fail');
});

test('assessOutOfScopeRefusal enforces zero citations and clear refusal', () => {
  const pass = assessOutOfScopeRefusal(
    'KLH_Document.pdf does not contain placement statistics or salary packages. I can help with attendance, grading, examinations, or credit rules.',
    [],
    true,
  );
  assert.equal(pass.verdict, 'pass');
  assert.equal(pass.refusedProperly, true);
  assert.equal(pass.hasFabricatedCitations, false);

  const leakCitation = assessOutOfScopeRefusal(
    'KLH_Document.pdf does not cover hostel fees, though counselling is mentioned [S1].',
    [{ sourceId: 'S1', pageNumber: 20, pdfPage: 19 }],
    false,
  );
  assert.equal(leakCitation.verdict, 'fail');
  assert.equal(leakCitation.hasFabricatedCitations, true);
});

test('classifyCitationAudit keeps all 4 states strictly distinct', () => {
  const report = classifyCitationAudit([
    {
      claims: [
        {
          claimText: 'Minimum attendance is 85% [S1].',
          citedSourceIds: ['S1'],
          validSourceIds: ['S1'],
          invalidSourceIds: [],
          status: 'supported',
          overlapScore: 0.8,
        },
        {
          claimText: 'Condonation fee is Rs. 500.',
          citedSourceIds: [],
          validSourceIds: [],
          invalidSourceIds: [],
          status: 'missing_citation',
          overlapScore: 0,
        },
        {
          claimText: 'Invented claim [S99].',
          citedSourceIds: ['S99'],
          validSourceIds: [],
          invalidSourceIds: ['S99'],
          status: 'invalid_citation',
          overlapScore: 0,
        },
        {
          claimText: 'Paraphrased claim loosely referencing page [S2].',
          citedSourceIds: ['S2'],
          validSourceIds: ['S2'],
          invalidSourceIds: [],
          status: 'weak_support',
          overlapScore: 0.12,
        },
      ],
    },
  ]);

  assert.equal(report.correct.length, 1);
  assert.equal(report.missing.length, 1);
  assert.equal(report.incorrect.length, 1);
  assert.equal(report.unsupportedPage.length, 1);
  assert.equal(report.totalClaims, 4);
  assert.equal(report.strictAccuracyPct, 25);
});

test('buildRubricSummary never auto-awards full marks for untested items', () => {
  const empty = buildRubricSummary(
    COMPULSORY_TEST_CASES,
    UNSEEN_TEST_CASES,
    OUT_OF_SCOPE_TEST_CASES,
    {},
  );
  assert.equal(empty.totalMaxMarks, 100);
  assert.equal(empty.totalTestedQueries, 0);
  for (const row of empty.rows) {
    assert.equal(row.status, 'not_tested');
  }

  const singleRun: Record<string, EvaluatedCaseRun> = {
    Q1: {
      caseId: 'Q1',
      category: 'compulsory',
      question: COMPULSORY_TEST_CASES[0].question,
      answer:
        '85% minimum attendance is required for course promotion and semester-end exam [S1].',
      insufficientInfo: false,
      citations: [{ sourceId: 'S1', pageNumber: 12, pdfPage: 11 }],
      citationVerification: {
        claims: [
          {
            claimText: '85% minimum attendance is required [S1].',
            citedSourceIds: ['S1'],
            validSourceIds: ['S1'],
            invalidSourceIds: [],
            status: 'supported',
          },
        ],
      },
      timestamp: new Date().toISOString(),
    },
  };

  const partial = buildRubricSummary(
    COMPULSORY_TEST_CASES,
    UNSEEN_TEST_CASES,
    OUT_OF_SCOPE_TEST_CASES,
    singleRun,
  );
  const ansRow = partial.rows.find((r) => r.id === 'answers_10');
  assert.equal(ansRow?.status, 'partial');
  assert.equal(ansRow?.testsPerformed, 1);
  assert.equal(partial.rows.find((r) => r.id === 'usability')?.status, 'not_tested');
  assert.equal(partial.rows.find((r) => r.id === 'code_quality')?.status, 'not_tested');
});

test('verifyClaimCitations parses grouped [S1, S4] citations and skips bold-only headings', async () => {
  const { verifyClaimCitations } = await import('./citationVerifier.ts');
  const retrieved = [
    {
      sourceId: 'S1',
      rank: 1,
      denseScore: 0.85,
      bm25Score: 18,
      rrfScore: 0.04,
      chunk: {
        id: 'c1',
        pageNumber: 12,
        pdfPage: 11,
        section: 'Attendance',
        chunkType: 'text' as const,
        chunkIndexOnPage: 0,
        text: 'Minimum attendance of 85% is required for course promotion and semester-end examination.',
        charCount: 88,
        approxTokens: 16,
        hasTable: false,
      },
    },
    {
      sourceId: 'S4',
      rank: 2,
      denseScore: 0.81,
      bm25Score: 14,
      rrfScore: 0.035,
      chunk: {
        id: 'c4',
        pageNumber: 28,
        pdfPage: 27,
        section: 'FAQs',
        chunkType: 'faq' as const,
        chunkIndexOnPage: 0,
        text: 'Q: Minimum attendance for promotion? A: 85% attendance is required for promotion and semester-end exam.',
        charCount: 103,
        approxTokens: 19,
        hasTable: false,
      },
    },
  ];

  const report = verifyClaimCitations(
    '**Minimum Attendance Rule:**\nMinimum attendance required for course promotion and semester-end exam is 85% [S1, S4].',
    [
      {
        sourceId: 'S1',
        chunkId: 'c1',
        section: 'Attendance',
        pageNumber: 12,
        pdfPage: 11,
        chunkType: 'text',
        excerpt: 'Minimum attendance of 85%',
        denseScore: 0.85,
        bm25Score: 18,
        rrfScore: 0.04,
      },
      {
        sourceId: 'S4',
        chunkId: 'c4',
        section: 'FAQs',
        pageNumber: 28,
        pdfPage: 27,
        chunkType: 'faq',
        excerpt: '85% attendance',
        denseScore: 0.81,
        bm25Score: 14,
        rrfScore: 0.035,
      },
    ],
    retrieved,
    false,
  );

  assert.equal(report.missingCitationCount, 0);
  assert.equal(report.supportedClaims, 1);
  assert.equal(report.invalidCitationIds.length, 0);
  assert.equal(report.status, 'verified');
});

