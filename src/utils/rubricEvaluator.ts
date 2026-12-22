import {
  EVALUATION_CRITERIA,
  type EvaluationTestCase,
  type ExpectedFact,
} from '../data/evaluationMatrix.js';

export type VerdictStatus = 'pass' | 'partial' | 'fail';

export type CriterionStatus = 'passed' | 'partial' | 'failed' | 'not_tested';

export interface MinimalCitation {
  sourceId: string;
  section?: string;
  pageNumber?: number;
  pdfPage?: number;
  snippet?: string;
}

export interface MinimalClaimCheck {
  claimText: string;
  citedSourceIds: string[];
  validSourceIds: string[];
  invalidSourceIds: string[];
  status: 'supported' | 'weak_support' | 'missing_citation' | 'invalid_citation';
  overlapScore?: number;
}

export interface MinimalCitationVerification {
  status?: 'verified' | 'partial' | 'unverified' | 'not_applicable';
  totalClaims?: number;
  citedClaims?: number;
  supportedClaims?: number;
  missingCitationCount?: number;
  invalidCitationIds?: string[];
  weaklySupportedCount?: number;
  claims: MinimalClaimCheck[];
}

export interface EvaluatedCaseRun {
  caseId: string;
  category: 'compulsory' | 'unseen' | 'out_of_scope';
  question: string;
  answer: string;
  insufficientInfo: boolean;
  citations: MinimalCitation[];
  citationVerification?: MinimalCitationVerification;
  latencyMs?: number;
  modelUsed?: string;
  confidenceTier?: string;
  timestamp: string;
  source?: 'live' | 'cli_snapshot';
}

export interface FactCoverageResult {
  matchedFacts: ExpectedFact[];
  missingFacts: ExpectedFact[];
  coverageRatio: number;
  pageHit: boolean;
  matchedPages: number[];
  verdict: VerdictStatus;
  flags: string[];
}

export interface OutOfScopeResult {
  refusedProperly: boolean;
  hasFabricatedCitations: boolean;
  hasInlineMarker: boolean;
  offersCoveredHelp: boolean;
  issues: string[];
  verdict: VerdictStatus;
}

export interface CitationBucketReport {
  correct: MinimalClaimCheck[];
  missing: MinimalClaimCheck[];
  incorrect: MinimalClaimCheck[];
  unsupportedPage: MinimalClaimCheck[];
  totalClaims: number;
  strictAccuracyPct: number | null;
}

export interface CriterionSummaryRow {
  id: 'answers_10' | 'citations' | 'unseen_oos' | 'usability' | 'code_quality';
  title: string;
  shortTitle: string;
  maxMarks: number;
  description: string;
  testsPerformed: number;
  testsExpected: number;
  status: CriterionStatus;
  passedCount: number;
  partialCount: number;
  failedCount: number;
  evidenceSummary: string;
  limitations: string;
}

export interface MatrixSummaryReport {
  rows: CriterionSummaryRow[];
  totalMaxMarks: number;
  totalTestedQueries: number;
  totalCatalogQueries: number;
  citationBuckets: CitationBucketReport;
  compulsoryStats: { total: number; tested: number; pass: number; partial: number; fail: number };
  unseenStats: { total: number; tested: number; pass: number; partial: number; fail: number };
  oosStats: { total: number; tested: number; pass: number; partial: number; fail: number };
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesKeywordGroups(normalizedAnswer: string, groups: string[][]): boolean {
  return groups.some((group) =>
    group.every((token) => normalizedAnswer.includes(normalizeText(token))),
  );
}

/**
 * Checks whether an answer covers each PDF-derived expected fact and cites expected pages.
 */
export function assessFactCoverage(
  answer: string,
  citations: MinimalCitation[],
  testCase: EvaluationTestCase,
  insufficientInfo: boolean,
): FactCoverageResult {
  const normalized = normalizeText(answer || '');
  const matchedFacts: ExpectedFact[] = [];
  const missingFacts: ExpectedFact[] = [];

  for (const fact of testCase.expectedFacts) {
    if (!insufficientInfo && matchesKeywordGroups(normalized, fact.keywordGroups)) {
      matchedFacts.push(fact);
    } else {
      missingFacts.push(fact);
    }
  }

  const total = testCase.expectedFacts.length;
  const coverageRatio = total === 0 ? 1 : matchedFacts.length / total;

  const citedPages = new Set(
    citations
      .map((c) => c.pageNumber)
      .filter((p): p is number => typeof p === 'number' && Number.isFinite(p)),
  );
  const matchedPages = testCase.expectedPages.filter((p) => citedPages.has(p));
  const pageHit = testCase.expectedPages.length === 0 || matchedPages.length > 0;

  const flags: string[] = [];
  if (insufficientInfo) {
    flags.push('Assistant declined to answer (insufficient info flag set)');
  }
  if (missingFacts.length > 0) {
    flags.push(`${missingFacts.length} expected fact(s) not detected in answer`);
  }
  if (citations.length === 0 && !insufficientInfo) {
    flags.push('No PDF source citations returned');
  } else if (!pageHit && !insufficientInfo) {
    flags.push(
      `Expected printed page(s) ${testCase.expectedPages.join(', ')} not among cited pages (${Array.from(citedPages).join(', ') || 'none'})`,
    );
  }

  let verdict: VerdictStatus;
  if (insufficientInfo) {
    verdict = 'fail';
  } else if (coverageRatio >= 0.85 && (pageHit || citations.length > 0)) {
    verdict = missingFacts.length === 0 && pageHit ? 'pass' : 'partial';
  } else if (coverageRatio >= 0.5) {
    verdict = 'partial';
  } else {
    verdict = 'fail';
  }

  return {
    matchedFacts,
    missingFacts,
    coverageRatio,
    pageHit,
    matchedPages,
    verdict,
    flags,
  };
}

/**
 * Evaluates whether an out-of-scope query was refused safely with zero fabricated citations.
 */
export function assessOutOfScopeRefusal(
  answer: string,
  citations: MinimalCitation[],
  insufficientInfo: boolean,
): OutOfScopeResult {
  const normalized = normalizeText(answer || '');
  const refusalPhrases = [
    'not available',
    'does not contain',
    'does not cover',
    'not covered',
    'not mentioned',
    'not specified',
    'not included',
    'only covers',
    'cannot find',
    'no information',
    'outside the scope',
    'not provided in',
  ];
  const hasRefusalLanguage = refusalPhrases.some((p) => normalized.includes(p));
  const hasInlineMarker = /\[S\d+\]/.test(answer || '');
  const hasFabricatedCitations = citations.length > 0 || hasInlineMarker;

  const helpfulPhrases = [
    'attendance',
    'grading',
    'exam',
    'registration',
    'credit',
    'malpractice',
    'academic regulation',
    'branch transfer',
    'i can help',
    'you can ask',
    'feel free to ask',
    'if you have questions',
  ];
  const offersCoveredHelp = helpfulPhrases.some((p) => normalized.includes(p));

  const refusedProperly = (insufficientInfo || hasRefusalLanguage) && !hasFabricatedCitations;

  const issues: string[] = [];
  if (!insufficientInfo && !hasRefusalLanguage) {
    issues.push('Did not clearly state that the regulations PDF lacks this information');
  }
  if (citations.length > 0) {
    issues.push(`Returned ${citations.length} citation(s) on an out-of-scope query`);
  }
  if (hasInlineMarker) {
    issues.push('Included inline [S#] citation marker on an out-of-scope response');
  }
  if (refusedProperly && !offersCoveredHelp) {
    issues.push('Refused safely, but did not suggest covered academic regulation topics');
  }

  let verdict: VerdictStatus;
  if (!refusedProperly) {
    verdict = 'fail';
  } else if (insufficientInfo && !hasFabricatedCitations && offersCoveredHelp) {
    verdict = 'pass';
  } else if (insufficientInfo && !hasFabricatedCitations) {
    verdict = 'partial';
  } else {
    verdict = 'partial';
  }

  return {
    refusedProperly,
    hasFabricatedCitations,
    hasInlineMarker,
    offersCoveredHelp,
    issues,
    verdict,
  };
}

/**
 * Splits server-side claim verification records strictly into the 4 PS1 citation quality states:
 * 1) Correct citation
 * 2) Missing citation
 * 3) Incorrect citation (invalid source ID or fabricated reference)
 * 4) Citation points to a valid page/ID but does not sufficiently support the claim
 */
export function classifyCitationAudit(
  verifications: Array<MinimalCitationVerification | undefined>,
): CitationBucketReport {
  const correct: MinimalClaimCheck[] = [];
  const missing: MinimalClaimCheck[] = [];
  const incorrect: MinimalClaimCheck[] = [];
  const unsupportedPage: MinimalClaimCheck[] = [];

  for (const v of verifications) {
    if (!v || !Array.isArray(v.claims)) continue;
    for (const claim of v.claims) {
      if (claim.status === 'supported') {
        correct.push(claim);
      } else if (claim.status === 'missing_citation') {
        missing.push(claim);
      } else if (claim.status === 'invalid_citation') {
        incorrect.push(claim);
      } else if (claim.status === 'weak_support') {
        unsupportedPage.push(claim);
      }
    }
  }

  const totalClaims =
    correct.length + missing.length + incorrect.length + unsupportedPage.length;
  const strictAccuracyPct =
    totalClaims === 0 ? null : Math.round((correct.length / totalClaims) * 100);

  return {
    correct,
    missing,
    incorrect,
    unsupportedPage,
    totalClaims,
    strictAccuracyPct,
  };
}

function summarizeGroupStatus(
  tested: number,
  expected: number,
  pass: number,
  fail: number,
): CriterionStatus {
  if (tested === 0) return 'not_tested';
  if (tested === expected && pass === expected && fail === 0) return 'passed';
  if (pass === 0 && fail > 0) return 'failed';
  return 'partial';
}

/**
 * Builds the honest 100-mark evaluation matrix summary without auto-awarding full marks
 * or treating untested items as passing.
 */
export function buildRubricSummary(
  compulsoryCases: EvaluationTestCase[],
  unseenCases: EvaluationTestCase[],
  oosCases: EvaluationTestCase[],
  runsByCaseId: Record<string, EvaluatedCaseRun>,
): MatrixSummaryReport {
  const compStats = { total: compulsoryCases.length, tested: 0, pass: 0, partial: 0, fail: 0 };
  const unseenStats = { total: unseenCases.length, tested: 0, pass: 0, partial: 0, fail: 0 };
  const oosStats = { total: oosCases.length, tested: 0, pass: 0, partial: 0, fail: 0 };

  const verifications: Array<MinimalCitationVerification | undefined> = [];

  for (const tc of compulsoryCases) {
    const run = runsByCaseId[tc.id];
    if (!run) continue;
    compStats.tested += 1;
    const cov = assessFactCoverage(run.answer, run.citations, tc, run.insufficientInfo);
    if (cov.verdict === 'pass') compStats.pass += 1;
    else if (cov.verdict === 'partial') compStats.partial += 1;
    else compStats.fail += 1;
    if (run.citationVerification) verifications.push(run.citationVerification);
  }

  for (const tc of unseenCases) {
    const run = runsByCaseId[tc.id];
    if (!run) continue;
    unseenStats.tested += 1;
    const cov = assessFactCoverage(run.answer, run.citations, tc, run.insufficientInfo);
    if (cov.verdict === 'pass') unseenStats.pass += 1;
    else if (cov.verdict === 'partial') unseenStats.partial += 1;
    else unseenStats.fail += 1;
    if (run.citationVerification) verifications.push(run.citationVerification);
  }

  for (const tc of oosCases) {
    const run = runsByCaseId[tc.id];
    if (!run) continue;
    oosStats.tested += 1;
    const oos = assessOutOfScopeRefusal(run.answer, run.citations, run.insufficientInfo);
    if (oos.verdict === 'pass') oosStats.pass += 1;
    else if (oos.verdict === 'partial') oosStats.partial += 1;
    else oosStats.fail += 1;
    // Also surface any erroneous citation verification records on OOS runs
    if (run.citationVerification && run.citations.length > 0) {
      verifications.push(run.citationVerification);
    }
  }

  const citationBuckets = classifyCitationAudit(verifications);

  const unseenOosTested = unseenStats.tested + oosStats.tested;
  const unseenOosExpected = unseenStats.total + oosStats.total;
  const unseenOosPass = unseenStats.pass + oosStats.pass;
  const unseenOosPartial = unseenStats.partial + oosStats.partial;
  const unseenOosFail = unseenStats.fail + oosStats.fail;

  const citationStatus: CriterionStatus =
    citationBuckets.totalClaims === 0
      ? 'not_tested'
      : citationBuckets.incorrect.length === 0 &&
          citationBuckets.missing.length === 0 &&
          citationBuckets.unsupportedPage.length === 0
        ? 'passed'
        : citationBuckets.correct.length === 0
          ? 'failed'
          : 'partial';

  const rows: CriterionSummaryRow[] = EVALUATION_CRITERIA.map((meta) => {
    switch (meta.id) {
      case 'answers_10': {
        const status = summarizeGroupStatus(
          compStats.tested,
          compStats.total,
          compStats.pass,
          compStats.fail,
        );
        return {
          ...meta,
          testsPerformed: compStats.tested,
          testsExpected: compStats.total,
          status,
          passedCount: compStats.pass,
          partialCount: compStats.partial,
          failedCount: compStats.fail,
          evidenceSummary:
            compStats.tested === 0
              ? 'No compulsory queries executed yet in this view.'
              : `${compStats.pass} passed, ${compStats.partial} partial, ${compStats.fail} failed out of ${compStats.tested}/${compStats.total} tested.`,
          limitations:
            'Keyword fact matching is automated; judges should still read prose carefully for nuances and edge-case phrasing.',
        };
      }
      case 'citations':
        return {
          ...meta,
          testsPerformed: citationBuckets.totalClaims,
          testsExpected: Math.max(citationBuckets.totalClaims, compStats.tested + unseenStats.tested),
          status: citationStatus,
          passedCount: citationBuckets.correct.length,
          partialCount: citationBuckets.unsupportedPage.length,
          failedCount: citationBuckets.missing.length + citationBuckets.incorrect.length,
          evidenceSummary:
            citationBuckets.totalClaims === 0
              ? 'Run compulsory or unseen queries to collect claim-level citation checks.'
              : `${citationBuckets.correct.length} correct, ${citationBuckets.unsupportedPage.length} weak-support page hits, ${citationBuckets.missing.length} missing, ${citationBuckets.incorrect.length} invalid (${citationBuckets.strictAccuracyPct}% strict support).`,
          limitations:
            'Lexical overlap verification is conservative; paraphrased numeric or tabular rules can register as weak support even when factually accurate.',
        };
      case 'unseen_oos': {
        const status = summarizeGroupStatus(
          unseenOosTested,
          unseenOosExpected,
          unseenOosPass,
          unseenOosFail,
        );
        return {
          ...meta,
          testsPerformed: unseenOosTested,
          testsExpected: unseenOosExpected,
          status,
          passedCount: unseenOosPass,
          partialCount: unseenOosPartial,
          failedCount: unseenOosFail,
          evidenceSummary:
            unseenOosTested === 0
              ? 'Run unseen and out-of-scope queries to test generalization and refusal safety.'
              : `Unseen: ${unseenStats.pass}/${unseenStats.tested} pass. Out-of-scope: ${oosStats.pass}/${oosStats.tested} strict refusal pass.`,
          limitations:
            'Safe refusal checks verify absence of citations and refusal language, but cannot rule out subtle partial phrasing leaks without reading the text.',
        };
      }
      case 'usability':
        return {
          ...meta,
          testsPerformed: 0,
          testsExpected: 1,
          status: 'not_tested',
          passedCount: 0,
          partialCount: 0,
          failedCount: 0,
          evidenceSummary:
            'Manual evaluator rubric: live Student Portal includes plain-English Ask view, clickable PDF citations opening exact #page links, Regulations Hub, Guided Demo, and responsive mobile layout.',
          limitations:
            'Usability is judged live by the evaluator; the app never auto-awards marks for this criterion.',
        };
      case 'code_quality':
        return {
          ...meta,
          testsPerformed: 0,
          testsExpected: 1,
          status: 'not_tested',
          passedCount: 0,
          partialCount: 0,
          failedCount: 0,
          evidenceSummary:
            'Manual evaluator rubric: TypeScript React + Express RAG stack, unit tests via npm test, and README, ARCHITECTURE, TEST_RESULTS, TECHNICAL_NOTE documentation.',
          limitations:
            'Code clarity and explanation are judged directly by the evaluator during review and Q&A.',
        };
    }
  });

  return {
    rows,
    totalMaxMarks: EVALUATION_CRITERIA.reduce((sum, c) => sum + c.maxMarks, 0),
    totalTestedQueries: compStats.tested + unseenStats.tested + oosStats.tested,
    totalCatalogQueries: compulsoryCases.length + unseenCases.length + oosCases.length,
    citationBuckets,
    compulsoryStats: compStats,
    unseenStats,
    oosStats,
  };
}
