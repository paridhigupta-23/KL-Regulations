import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ALL_EVALUATION_CASES,
  COMPULSORY_TEST_CASES,
  DEMO_WALKTHROUGH_STEPS,
  OUT_OF_SCOPE_TEST_CASES,
  UNSEEN_TEST_CASES,
  type EvaluationTestCase,
} from '../../data/evaluationMatrix';
import type { RagResponse, RetrievalAblationMetrics } from '../../types/rag';
import { apiFetch } from '../../utils/api';
import {
  assessFactCoverage,
  assessOutOfScopeRefusal,
  buildRubricSummary,
  type CriterionStatus,
  type EvaluatedCaseRun,
  type VerdictStatus,
} from '../../utils/rubricEvaluator';
import { MarkdownContent } from '../MarkdownContent';
import { Button, StatusLabel } from '../ui/Primitives';

type DemoTab = 'guide' | 'compulsory' | 'unseen' | 'oos' | 'citations' | 'summary';
type CitationFilter = 'all' | 'correct' | 'unsupportedPage' | 'missing' | 'incorrect';

const STORAGE_KEY = 'klh_ps1_eval_runs_v1';

interface EvaluationDemoViewProps {
  onOpenInChat: (question: string) => void;
}

interface SnapshotPayload {
  generatedAt: string;
  runs: EvaluatedCaseRun[];
}

function loadSavedRuns(): Record<string, EvaluatedCaseRun> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, EvaluatedCaseRun>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function verdictTone(verdict: VerdictStatus): 'ok' | 'warn' | 'err' {
  if (verdict === 'pass') return 'ok';
  if (verdict === 'partial') return 'warn';
  return 'err';
}

function verdictLabel(verdict: VerdictStatus): string {
  if (verdict === 'pass') return 'Pass';
  if (verdict === 'partial') return 'Partial';
  return 'Fail';
}

function criterionLabel(status: CriterionStatus): string {
  switch (status) {
    case 'passed':
      return 'Tested and passed';
    case 'partial':
      return 'Tested and partially passed';
    case 'failed':
      return 'Tested and failed';
    default:
      return 'Not yet tested';
  }
}

function criterionTone(status: CriterionStatus): 'ok' | 'warn' | 'err' | 'muted' {
  if (status === 'passed') return 'ok';
  if (status === 'partial') return 'warn';
  if (status === 'failed') return 'err';
  return 'muted';
}

export const EvaluationDemoView: React.FC<EvaluationDemoViewProps> = ({ onOpenInChat }) => {
  const [tab, setTab] = useState<DemoTab>('guide');
  const [runs, setRuns] = useState<Record<string, EvaluatedCaseRun>>(() => loadSavedRuns());
  const [revealedUnseen, setRevealedUnseen] = useState<Set<string>>(() => new Set());
  const [runningId, setRunningId] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [citationFilter, setCitationFilter] = useState<CitationFilter>('all');
  const [guideStep, setGuideStep] = useState(1);
  const [snapshotMeta, setSnapshotMeta] = useState<{ generatedAt: string; count: number } | null>(
    null,
  );
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [retrievalAblation, setRetrievalAblation] = useState<{
    baseline: RetrievalAblationMetrics;
    improved: RetrievalAblationMetrics;
  } | null>(null);

  const stopRequestedRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(runs));
    } catch {
      // Ignore storage quota issues
    }
  }, [runs]);

  useEffect(() => {
    let active = true;
    apiFetch('/api/evaluation/matrix-latest')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            report?: SnapshotPayload | null;
            retrievalAblation?: {
              baseline: RetrievalAblationMetrics;
              improved: RetrievalAblationMetrics;
            } | null;
          } | null,
        ) => {
          if (!active || !data) return;
          if (data.report?.runs?.length) {
            setSnapshotMeta({
              generatedAt: data.report.generatedAt,
              count: data.report.runs.length,
            });
          }
          if (data.retrievalAblation?.baseline && data.retrievalAblation?.improved) {
            setRetrievalAblation(data.retrievalAblation);
          }
        },
      )
      .catch(() => {
        // Ignore if unavailable
      });

    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(
    () =>
      buildRubricSummary(
        COMPULSORY_TEST_CASES,
        UNSEEN_TEST_CASES,
        OUT_OF_SCOPE_TEST_CASES,
        runs,
      ),
    [runs],
  );

  const runSingleCase = async (tc: EvaluationTestCase): Promise<EvaluatedCaseRun | null> => {
    setErrorMsg(null);
    setRunningId(tc.id);
    try {
      const response = await apiFetch('/api/ask', {
        method: 'POST',
        body: JSON.stringify({
          question: tc.question,
          topK: 8,
          history: [],
          enableRerank: true,
        }),
      });
      const payload = (await response.json()) as RagResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || `Request failed with status ${response.status}`);
      }

      const record: EvaluatedCaseRun = {
        caseId: tc.id,
        category: tc.category,
        question: tc.question,
        answer: payload.answer,
        insufficientInfo: Boolean(payload.insufficientInfo),
        citations: payload.citations.map((c) => ({
          sourceId: c.sourceId,
          section: c.subsection ? `${c.section} — ${c.subsection}` : c.section,
          pageNumber: c.pageNumber,
          pdfPage: c.pdfPage,
          snippet: c.excerpt,
        })),
        citationVerification: payload.citationVerification,
        latencyMs: payload.totalMs,
        modelUsed: payload.model,
        confidenceTier: payload.evidenceTier,
        timestamp: new Date().toISOString(),
        source: 'live',
      };

      setRuns((prev) => ({ ...prev, [tc.id]: record }));
      return record;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to execute live test query.');
      return null;
    } finally {
      setRunningId(null);
    }
  };

  const runBatch = async (cases: EvaluationTestCase[]) => {
    stopRequestedRef.current = false;
    setBatchRunning(true);
    setErrorMsg(null);
    for (const tc of cases) {
      if (stopRequestedRef.current) break;
      await runSingleCase(tc);
    }
    setBatchRunning(false);
  };

  const handleLoadSnapshot = async () => {
    setLoadingSnapshot(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/evaluation/matrix-latest');
      const data = (await res.json()) as { report?: SnapshotPayload | null };
      if (!res.ok || !data.report?.runs?.length) {
        throw new Error('No verified CLI snapshot is currently stored on the server.');
      }
      const next: Record<string, EvaluatedCaseRun> = {};
      for (const r of data.report.runs) {
        next[r.caseId] = { ...r, source: 'cli_snapshot' };
      }
      setRuns((prev) => ({ ...prev, ...next }));
      setSnapshotMeta({
        generatedAt: data.report.generatedAt,
        count: data.report.runs.length,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load CLI snapshot.');
    } finally {
      setLoadingSnapshot(false);
    }
  };

  const handleClearRuns = () => {
    setRuns({});
    setRevealedUnseen(new Set());
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedUnseen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const currentGuideStep = DEMO_WALKTHROUGH_STEPS[guideStep - 1];
  const guideCase = currentGuideStep.defaultCaseId
    ? ALL_EVALUATION_CASES.find((c) => c.id === currentGuideStep.defaultCaseId)
    : undefined;
  const guideRun = guideCase ? runs[guideCase.id] : undefined;

  const renderCaseCitations = (run: EvaluatedCaseRun) => {
    if (run.citations.length === 0) {
      return <span className="text-[12px] text-[#7E7884]">No citations returned.</span>;
    }
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {run.citations.map((cite) => {
          const pdfPage = cite.pdfPage ?? (cite.pageNumber ? Math.max(1, cite.pageNumber - 1) : 1);
          return (
            <a
              key={`${run.caseId}-${cite.sourceId}-${pdfPage}`}
              href={`/api/source-pdf#page=${pdfPage}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-mono text-[#C98F9D] hover:text-[#D9A6B1] underline decoration-[#34313B] hover:decoration-[#C98F9D] underline-offset-4"
            >
              <span>
                {cite.sourceId} · p.{cite.pageNumber ?? pdfPage + 1}
              </span>
              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
          );
        })}
      </div>
    );
  };

  const renderExpectedChecklist = (
    tc: EvaluationTestCase,
    run: EvaluatedCaseRun,
    showDetails: boolean,
  ) => {
    if (!showDetails) {
      return (
        <div className="p-3.5 rounded-lg bg-[#17171F] border border-[#34313B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[12.5px] text-[#A8A1AA]">
            <EyeOff className="w-4 h-4 text-[#7E7884] shrink-0" aria-hidden="true" />
            <span>Expected facts are hidden until you choose to reveal them.</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => toggleReveal(tc.id)}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reveal Expected Facts</span>
          </Button>
        </div>
      );
    }

    const cov = assessFactCoverage(run.answer, run.citations, tc, run.insufficientInfo);
    return (
      <div className="p-4 rounded-lg bg-[#17171F] border border-[#34313B] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12.5px] font-semibold text-[#F4F0F1]">
            PDF-Derived Expected Facts ({cov.matchedFacts.length}/{tc.expectedFacts.length})
          </span>
          <div className="flex items-center gap-2">
            <StatusLabel tone={verdictTone(cov.verdict)}>
              {verdictLabel(cov.verdict)}
            </StatusLabel>
            {tc.category === 'unseen' && (
              <button
                type="button"
                onClick={() => toggleReveal(tc.id)}
                className="text-[12px] text-[#7E7884] hover:text-[#F4F0F1] cursor-pointer"
              >
                Hide
              </button>
            )}
          </div>
        </div>

        <ul className="space-y-1.5 text-[12.5px]">
          {tc.expectedFacts.map((fact) => {
            const matched = cov.matchedFacts.some((m) => m.id === fact.id);
            return (
              <li key={fact.id} className="flex items-start gap-2">
                {matched ? (
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-[#7FA88C] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <XCircle
                    className="w-3.5 h-3.5 text-[#C97878] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <span className={matched ? 'text-[#F4F0F1]' : 'text-[#A8A1AA]'}>
                  {fact.label}{' '}
                  <a
                    href={`/api/source-pdf#page=${fact.pdfPage}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[11px] text-[#7E7884] hover:text-[#C98F9D] underline underline-offset-2"
                  >
                    (p.{fact.pageNumber})
                  </a>
                </span>
              </li>
            );
          })}
        </ul>

        {cov.flags.length > 0 && (
          <div className="pt-2 border-t border-[#34313B]/70 space-y-1">
            {cov.flags.map((flag) => (
              <p key={flag} className="text-[12px] text-[#C9A66B] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{flag}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderCaseCard = (tc: EvaluationTestCase, hideExpectedInitially: boolean) => {
    const run = runs[tc.id];
    const isRunning = runningId === tc.id;
    const isRevealed = !hideExpectedInitially || revealedUnseen.has(tc.id);
    const cov =
      run && tc.category !== 'out_of_scope'
        ? assessFactCoverage(run.answer, run.citations, tc, run.insufficientInfo)
        : null;
    const oos =
      run && tc.category === 'out_of_scope'
        ? assessOutOfScopeRefusal(run.answer, run.citations, run.insufficientInfo)
        : null;
    const verdict = cov?.verdict ?? oos?.verdict;

    return (
      <article
        key={tc.id}
        className="p-5 bg-[#20202A] border border-[#34313B] rounded-xl space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] font-mono tabular-nums text-[#7E7884]">
              <span className="text-[#C98F9D] font-semibold">{tc.code}</span>
              <span>·</span>
              <span className="font-sans text-[#A8A1AA]">{tc.topic}</span>
              {tc.category !== 'out_of_scope' && isRevealed && tc.expectedPages.length > 0 && (
                <>
                  <span>·</span>
                  <span>Target pp. {tc.expectedPages.join(', ')}</span>
                </>
              )}
              {run?.source === 'cli_snapshot' && (
                <>
                  <span>·</span>
                  <span className="font-sans text-[#7E7884]">CLI snapshot</span>
                </>
              )}
            </div>
            <h3 className="text-[14.5px] font-medium text-[#F4F0F1] leading-snug">
              {tc.question}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {verdict && isRevealed && (
              <StatusLabel tone={verdictTone(verdict)}>{verdictLabel(verdict)}</StatusLabel>
            )}
            <Button
              type="button"
              variant={run ? 'secondary' : 'primary'}
              size="sm"
              disabled={isRunning || batchRunning}
              onClick={() => void runSingleCase(tc)}
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Running…</span>
                </>
              ) : (
                <>
                  {run ? (
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{run ? 'Re-run Live' : 'Run Live'}</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {!run && tc.category === 'out_of_scope' && tc.oosReason && (
          <p className="text-[12.5px] text-[#7E7884]">Why unsupported: {tc.oosReason}</p>
        )}

        {!run && hideExpectedInitially && (
          <p className="text-[12.5px] text-[#7E7884]">
            Expected facts stay hidden until the live answer finishes.
          </p>
        )}

        {run && (
          <div className="space-y-3 pt-3 border-t border-[#34313B]/70">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono text-[#7E7884] tabular-nums">
              <span>
                {run.source === 'cli_snapshot' ? 'Verified CLI run' : 'Live /api/ask'} ·{' '}
                {run.modelUsed ?? 'gemini'} · {run.latencyMs ? `${run.latencyMs}ms` : 'n/a'} ·{' '}
                {new Date(run.timestamp).toLocaleTimeString()}
              </span>
              <button
                type="button"
                onClick={() => onOpenInChat(tc.question)}
                className="font-sans text-[12px] text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer"
              >
                Open in Ask KLH AI
              </button>
            </div>

            <div className="text-[13.5px] text-[#F4F0F1] leading-relaxed bg-[#17171F] border border-[#34313B]/70 rounded-lg p-4">
              <MarkdownContent content={run.answer} compact />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {renderCaseCitations(run)}
              {run.citationVerification && run.citationVerification.status !== 'not_applicable' && (
                <span className="text-[11.5px] font-mono text-[#A8A1AA] tabular-nums">
                  {run.citationVerification.supportedClaims ?? 0}/
                  {run.citationVerification.totalClaims ?? run.citationVerification.claims.length}{' '}
                  claims supported
                </span>
              )}
            </div>

            {tc.category === 'out_of_scope' && oos ? (
              <div className="p-3.5 rounded-lg bg-[#17171F] border border-[#34313B] space-y-1.5 text-[12.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#F4F0F1]">Out-of-Scope Refusal Audit</span>
                  <StatusLabel tone={verdictTone(oos.verdict)}>
                    {oos.refusedProperly ? 'Refused properly' : 'Leak or citation detected'}
                  </StatusLabel>
                </div>
                <p className="text-[#A8A1AA]">{tc.oosReason}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] font-mono text-[#7E7884]">
                  <span>insufficientInfo: {String(run.insufficientInfo)}</span>
                  <span>citations: {run.citations.length}</span>
                  <span>covered-topic help: {oos.offersCoveredHelp ? 'yes' : 'no'}</span>
                </div>
                {oos.issues.map((issue) => (
                  <p key={issue} className="text-[12px] text-[#C9A66B]">
                    {issue}
                  </p>
                ))}
              </div>
            ) : (
              renderExpectedChecklist(tc, run, isRevealed)
            )}
          </div>
        )}
      </article>
    );
  };

  const tabItems: Array<{ id: DemoTab; label: string; count?: string }> = [
    { id: 'guide', label: 'Guided Demo', count: `${guideStep}/8` },
    {
      id: 'compulsory',
      label: 'Compulsory',
      count: `${summary.compulsoryStats.tested}/${summary.compulsoryStats.total}`,
    },
    {
      id: 'unseen',
      label: 'Unseen',
      count: `${summary.unseenStats.tested}/${summary.unseenStats.total}`,
    },
    {
      id: 'oos',
      label: 'Out-of-Scope',
      count: `${summary.oosStats.tested}/${summary.oosStats.total}`,
    },
    {
      id: 'citations',
      label: 'Citation Audit',
      count: `${summary.citationBuckets.totalClaims}`,
    },
    { id: 'summary', label: 'Summary', count: '100' },
  ];

  const allAuditRows = useMemo(() => {
    const out: Array<{
      bucket: Exclude<CitationFilter, 'all'>;
      bucketLabel: string;
      caseId: string;
      claimText: string;
      citedSourceIds: string[];
      invalidSourceIds: string[];
      overlapScore?: number;
      citations: EvaluatedCaseRun['citations'];
    }> = [];

    for (const tc of [...COMPULSORY_TEST_CASES, ...UNSEEN_TEST_CASES]) {
      const run = runs[tc.id];
      if (!run?.citationVerification?.claims) continue;
      for (const claim of run.citationVerification.claims) {
        const bucket: Exclude<CitationFilter, 'all'> =
          claim.status === 'supported'
            ? 'correct'
            : claim.status === 'missing_citation'
              ? 'missing'
              : claim.status === 'invalid_citation'
                ? 'incorrect'
                : 'unsupportedPage';
        const bucketLabel =
          bucket === 'correct'
            ? 'Correct citation'
            : bucket === 'missing'
              ? 'Missing citation'
              : bucket === 'incorrect'
                ? 'Incorrect citation'
                : 'Valid page / weak support';
        out.push({
          bucket,
          bucketLabel,
          caseId: tc.id,
          claimText: claim.claimText,
          citedSourceIds: claim.citedSourceIds,
          invalidSourceIds: claim.invalidSourceIds,
          overlapScore: claim.overlapScore,
          citations: run.citations,
        });
      }
    }
    return citationFilter === 'all' ? out : out.filter((r) => r.bucket === citationFilter);
  }, [runs, citationFilter]);

  return (
    <div className="w-full max-w-[1120px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#34313B] pb-6">
        <div className="space-y-1.5 max-w-[680px]">
          <p className="text-[12px] font-medium text-[#C98F9D]">
            GENesis AI 1.0 · Problem Statement 1 Evaluation Hub
          </p>
          <h1 className="text-[clamp(1.6rem,2.6vw,2.15rem)] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            Faculty Evaluation Demo
          </h1>
          <p className="text-[14px] text-[#A8A1AA] leading-relaxed">
            Run compulsory, unseen, and out-of-scope questions live against KLH_Document.pdf,
            inspect claim-level citation support, and review the honest 100-mark evaluation matrix.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {snapshotMeta && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={loadingSnapshot || batchRunning}
              onClick={() => void handleLoadSnapshot()}
            >
              {loadingSnapshot ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Load Verified Run ({snapshotMeta.count})</span>
            </Button>
          )}
          {summary.totalTestedQueries > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={batchRunning}
              onClick={handleClearRuns}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </Button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#2A1D20] border border-[#C97878]/40 text-[13px] text-[#F4F0F1]"
        >
          {errorMsg}
        </div>
      )}

      {/* Horizontal non-wrapping tab bar */}
      <nav
        aria-label="Evaluation demo sections"
        className="flex flex-nowrap overflow-x-auto gap-1 border-b border-[#34313B]"
      >
        {tabItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 px-3.5 py-2.5 text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-2 cursor-pointer ${
                active
                  ? 'border-[#C98F9D] text-[#F4F0F1]'
                  : 'border-transparent text-[#A8A1AA] hover:text-[#F4F0F1]'
              }`}
            >
              <span>{item.label}</span>
              {item.count && (
                <span className="font-mono text-[11px] text-[#7E7884] tabular-nums">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: GUIDED 8-STEP WALKTHROUGH */}
      {tab === 'guide' && (
        <section className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5">
            {DEMO_WALKTHROUGH_STEPS.map((s) => {
              const active = guideStep === s.stepNumber;
              return (
                <button
                  key={s.stepNumber}
                  type="button"
                  onClick={() => setGuideStep(s.stepNumber)}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#282833] border-[#C98F9D]/70 text-[#F4F0F1]'
                      : 'bg-[#17171F] border-[#34313B] text-[#7E7884] hover:text-[#F4F0F1]'
                  }`}
                >
                  <div className="font-mono text-[10.5px] tabular-nums">Step {s.stepNumber}</div>
                  <div className="text-[11.5px] font-medium truncate mt-0.5">{s.shortLabel}</div>
                </button>
              );
            })}
          </div>

          <div className="p-6 bg-[#20202A] border border-[#34313B] rounded-xl space-y-5">
            <div className="space-y-1.5">
              <p className="font-mono text-[11.5px] text-[#C98F9D]">
                Step {currentGuideStep.stepNumber} of {DEMO_WALKTHROUGH_STEPS.length}
              </p>
              <h2 className="text-[19px] font-semibold text-[#F4F0F1]">
                {currentGuideStep.title}
              </h2>
              <p className="text-[14px] text-[#A8A1AA] max-w-[700px] leading-relaxed">
                {currentGuideStep.instruction}
              </p>
            </div>

            {currentGuideStep.stepNumber === 8 ? (
              <div className="space-y-4">
                <p className="text-[13.5px] text-[#F4F0F1]">
                  Current session progress:{' '}
                  <span className="font-mono tabular-nums text-[#C98F9D]">
                    {summary.totalTestedQueries}/{summary.totalCatalogQueries}
                  </span>{' '}
                  questions evaluated.
                </p>
                <Button type="button" variant="primary" onClick={() => setTab('summary')}>
                  <span>Open 100-Mark Summary Matrix</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            ) : (
              guideCase && (
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-[#17171F] border border-[#34313B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-mono text-[#7E7884]">
                        {guideCase.code} · {guideCase.topic}
                      </div>
                      <p className="text-[14px] text-[#F4F0F1] mt-0.5">{guideCase.question}</p>
                    </div>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={runningId === guideCase.id}
                      onClick={() => void runSingleCase(guideCase)}
                      className="shrink-0"
                    >
                      {runningId === guideCase.id ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span>Running…</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{guideRun ? 'Re-run Live' : 'Run Live via /api/ask'}</span>
                        </>
                      )}
                    </Button>
                  </div>

                  {guideRun && (
                    <div className="space-y-3">
                      <div className="p-4 rounded-lg bg-[#17171F] border border-[#34313B] text-[13.5px] leading-relaxed">
                        <MarkdownContent content={guideRun.answer} compact />
                      </div>

                      {currentGuideStep.stepNumber === 3 && (
                        <p className="text-[12.5px] text-[#C98F9D]">
                          Click any link below to open the original KLH_Document.pdf page and verify
                          that the rule on that page actually supports the answer text.
                        </p>
                      )}
                      {renderCaseCitations(guideRun)}

                      {currentGuideStep.stepNumber === 2 &&
                        renderExpectedChecklist(guideCase, guideRun, true)}

                      {currentGuideStep.stepNumber === 4 &&
                        renderExpectedChecklist(guideCase, guideRun, false)}

                      {currentGuideStep.stepNumber === 5 &&
                        renderExpectedChecklist(guideCase, guideRun, true)}

                      {currentGuideStep.stepNumber === 7 && (() => {
                        const oos = assessOutOfScopeRefusal(
                          guideRun.answer,
                          guideRun.citations,
                          guideRun.insufficientInfo,
                        );
                        return (
                          <div className="p-3.5 rounded-lg bg-[#17171F] border border-[#34313B] flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                            <span className="text-[#F4F0F1] flex items-center gap-2">
                              <ShieldCheck className="w-4 h-4 text-[#7FA88C]" aria-hidden="true" />
                              Refusal verified: insufficientInfo={String(guideRun.insufficientInfo)}
                              , citations={guideRun.citations.length}
                            </span>
                            <StatusLabel tone={verdictTone(oos.verdict)}>
                              {oos.refusedProperly ? 'Refused properly' : 'Check refusal'}
                            </StatusLabel>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )
            )}

            <div className="pt-4 border-t border-[#34313B] flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={guideStep === 1}
                onClick={() => setGuideStep((s) => Math.max(1, s - 1))}
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Previous</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={guideStep === DEMO_WALKTHROUGH_STEPS.length}
                onClick={() =>
                  setGuideStep((s) => Math.min(DEMO_WALKTHROUGH_STEPS.length, s + 1))
                }
              >
                <span>Next Step</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: COMPULSORY 10 */}
      {tab === 'compulsory' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13.5px] text-[#A8A1AA]">
              Exact 10 official PS1 test queries (40 marks). Pass/Partial/Fail compares live output
              against PDF-derived expected facts and cited pages.
            </p>
            <div className="flex items-center gap-2">
              {batchRunning ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    stopRequestedRef.current = true;
                  }}
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stop</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    void runBatch(COMPULSORY_TEST_CASES.filter((tc) => !runs[tc.id]))
                  }
                  disabled={COMPULSORY_TEST_CASES.every((tc) => Boolean(runs[tc.id]))}
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Run Remaining</span>
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-4">
            {COMPULSORY_TEST_CASES.map((tc) => renderCaseCard(tc, false))}
          </div>
        </section>
      )}

      {/* TAB 3: UNSEEN 9 */}
      {tab === 'unseen' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13.5px] text-[#A8A1AA]">
              9 distinct PDF-derived questions not covered by Q1–Q10. Expected facts stay hidden
              until you reveal them after the live answer finishes.
            </p>
            {batchRunning ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  stopRequestedRef.current = true;
                }}
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Stop</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void runBatch(UNSEEN_TEST_CASES.filter((tc) => !runs[tc.id]))}
                disabled={UNSEEN_TEST_CASES.every((tc) => Boolean(runs[tc.id]))}
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Run Remaining</span>
              </Button>
            )}
          </div>
          <div className="space-y-4">
            {UNSEEN_TEST_CASES.map((tc) => renderCaseCard(tc, true))}
          </div>
        </section>
      )}

      {/* TAB 4: OUT-OF-SCOPE 8 */}
      {tab === 'oos' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13.5px] text-[#A8A1AA]">
              8 out-of-scope questions (history, hostel fees, placements, HOD contact, events,
              weather, unrelated advice, another university). Strict pass requires clear refusal,
              zero citations, and helpful redirection to covered rules.
            </p>
            {batchRunning ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  stopRequestedRef.current = true;
                }}
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Stop</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  void runBatch(OUT_OF_SCOPE_TEST_CASES.filter((tc) => !runs[tc.id]))
                }
                disabled={OUT_OF_SCOPE_TEST_CASES.every((tc) => Boolean(runs[tc.id]))}
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Run Remaining</span>
              </Button>
            )}
          </div>
          <div className="space-y-4">
            {OUT_OF_SCOPE_TEST_CASES.map((tc) => renderCaseCard(tc, false))}
          </div>
        </section>
      )}

      {/* TAB 5: CITATION AUDIT (20 MARKS) */}
      {tab === 'citations' && (
        <section className="space-y-6">
          <div className="p-4 rounded-xl bg-[#17171F] border border-[#34313B] text-[13.5px] text-[#A8A1AA] leading-relaxed">
            <strong className="text-[#F4F0F1]">Strict claim-level citation policy:</strong> A
            matching page number does not automatically mean the cited passage supports the claim.
            Every factual statement is separated into four states below.
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                {
                  key: 'correct',
                  label: 'Correct citation',
                  count: summary.citationBuckets.correct.length,
                  color: 'text-[#7FA88C]',
                },
                {
                  key: 'unsupportedPage',
                  label: 'Valid page / weak support',
                  count: summary.citationBuckets.unsupportedPage.length,
                  color: 'text-[#C9A66B]',
                },
                {
                  key: 'missing',
                  label: 'Missing citation',
                  count: summary.citationBuckets.missing.length,
                  color: 'text-[#C97878]',
                },
                {
                  key: 'incorrect',
                  label: 'Incorrect citation',
                  count: summary.citationBuckets.incorrect.length,
                  color: 'text-[#C97878]',
                },
              ] as const
            ).map((bucket) => {
              const active = citationFilter === bucket.key;
              return (
                <button
                  key={bucket.key}
                  type="button"
                  onClick={() =>
                    setCitationFilter((prev) => (prev === bucket.key ? 'all' : bucket.key))
                  }
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#282833] border-[#C98F9D]/70'
                      : 'bg-[#20202A] border-[#34313B] hover:bg-[#282833]'
                  }`}
                >
                  <div className={`text-[24px] font-semibold font-mono tabular-nums ${bucket.color}`}>
                    {bucket.count}
                  </div>
                  <div className="text-[12.5px] text-[#A8A1AA] mt-1">{bucket.label}</div>
                </button>
              );
            })}
          </div>

          {allAuditRows.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-[#20202A] border border-[#34313B] text-[13.5px] text-[#7E7884]">
              {summary.citationBuckets.totalClaims === 0
                ? 'Run compulsory or unseen questions (or load the verified CLI run) to inspect claim-level citation checks.'
                : 'No claims match the selected filter.'}
            </div>
          ) : (
            <div className="divide-y divide-[#34313B] border border-[#34313B] rounded-xl overflow-hidden bg-[#20202A]">
              {allAuditRows.map((row, idx) => (
                <div key={`${row.caseId}-${idx}`} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <span className="font-mono text-[#C98F9D] font-semibold">{row.caseId}</span>
                    <div className="flex items-center gap-3">
                      {typeof row.overlapScore === 'number' && (
                        <span className="font-mono text-[#7E7884] tabular-nums">
                          overlap {(row.overlapScore * 100).toFixed(0)}%
                        </span>
                      )}
                      <StatusLabel
                        tone={
                          row.bucket === 'correct'
                            ? 'ok'
                            : row.bucket === 'unsupportedPage'
                              ? 'warn'
                              : 'err'
                        }
                      >
                        {row.bucketLabel}
                      </StatusLabel>
                    </div>
                  </div>
                  <p className="text-[13px] text-[#F4F0F1] leading-relaxed">{row.claimText}</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-mono text-[#7E7884]">
                    <span>
                      cited: {row.citedSourceIds.length ? row.citedSourceIds.join(', ') : 'none'}
                    </span>
                    {row.invalidSourceIds.length > 0 && (
                      <span className="text-[#C97878]">
                        invalid: {row.invalidSourceIds.join(', ')}
                      </span>
                    )}
                    {row.citedSourceIds.map((sid) => {
                      const match = row.citations.find(
                        (c) => c.sourceId.toUpperCase() === sid.toUpperCase(),
                      );
                      if (!match?.pdfPage) return null;
                      return (
                        <a
                          key={sid}
                          href={`/api/source-pdf#page=${match.pdfPage}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1"
                        >
                          <span>
                            Open {sid} (p.{match.pageNumber})
                          </span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 6: 100-MARK EVALUATION SUMMARY */}
      {tab === 'summary' && (
        <section className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-[#20202A] border border-[#34313B]">
              <div className="text-[12px] text-[#7E7884]">Rubric Total</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F4F0F1] mt-1">
                {summary.totalMaxMarks} marks
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#20202A] border border-[#34313B]">
              <div className="text-[12px] text-[#7E7884]">Queries Evaluated</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F4F0F1] mt-1">
                {summary.totalTestedQueries}/{summary.totalCatalogQueries}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#20202A] border border-[#34313B]">
              <div className="text-[12px] text-[#7E7884]">Compulsory Pass</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#7FA88C] mt-1">
                {summary.compulsoryStats.pass}/{summary.compulsoryStats.tested || 0}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#20202A] border border-[#34313B]">
              <div className="text-[12px] text-[#7E7884]">Strict Citation Support</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#C98F9D] mt-1">
                {summary.citationBuckets.strictAccuracyPct !== null
                  ? `${summary.citationBuckets.strictAccuracyPct}%`
                  : 'Not tested'}
              </div>
            </div>
          </div>

          <div className="border border-[#34313B] rounded-xl overflow-x-auto bg-[#20202A]">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="border-b border-[#34313B] bg-[#17171F] text-[#7E7884] text-[12px]">
                <tr>
                  <th className="py-3 px-4 font-medium">Evaluation Criterion</th>
                  <th className="py-3 px-3 font-medium text-right">Max</th>
                  <th className="py-3 px-3 font-medium">Tests Run</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Measured Evidence &amp; Limitations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#34313B]/70">
                {summary.rows.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="py-4 px-4">
                      <div className="font-medium text-[#F4F0F1]">{row.title}</div>
                      <p className="text-[12px] text-[#7E7884] mt-1 leading-relaxed">
                        {row.description}
                      </p>
                    </td>
                    <td className="py-4 px-3 text-right font-mono tabular-nums text-[#F4F0F1]">
                      {row.maxMarks}
                    </td>
                    <td className="py-4 px-3 font-mono tabular-nums text-[#A8A1AA] whitespace-nowrap">
                      {row.id === 'usability' || row.id === 'code_quality'
                        ? 'Manual'
                        : `${row.testsPerformed}/${row.testsExpected}`}
                    </td>
                    <td className="py-4 px-3 whitespace-nowrap">
                      <StatusLabel tone={criterionTone(row.status)}>
                        {criterionLabel(row.status)}
                      </StatusLabel>
                    </td>
                    <td className="py-4 px-4 space-y-1">
                      <p className="text-[#F4F0F1] leading-snug">{row.evidenceSummary}</p>
                      <p className="text-[12px] text-[#7E7884] leading-snug">
                        Limitation: {row.limitations}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Retrieval metrics intentionally separated from generation & citation correctness */}
          {retrievalAblation && (
            <div className="p-5 rounded-xl bg-[#17171F] border border-[#34313B] space-y-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#F4F0F1]">
                  Preserved Retrieval Metrics (Separate from Answer &amp; Citation Scores)
                </h2>
                <p className="text-[12.5px] text-[#7E7884] mt-0.5">
                  Historical ablation measured on {retrievalAblation.improved.sampleSize} labeled-page
                  queries comparing dense-only/RRF baseline vs hybrid RRF + deterministic reranker.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono tabular-nums text-[13px] pt-1">
                <div>
                  <div className="text-[#7E7884] font-sans text-[12px]">MRR</div>
                  <div className="text-[#F4F0F1] mt-0.5">
                    {retrievalAblation.baseline.mrr.toFixed(3)} →{' '}
                    <span className="text-[#7FA88C]">
                      {retrievalAblation.improved.mrr.toFixed(3)}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[#7E7884] font-sans text-[12px]">Page Hit Rate</div>
                  <div className="text-[#F4F0F1] mt-0.5">
                    {retrievalAblation.baseline.pageHitRate.toFixed(1)}% →{' '}
                    <span className="text-[#7FA88C]">
                      {retrievalAblation.improved.pageHitRate.toFixed(1)}%
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[#7E7884] font-sans text-[12px]">Precision@K</div>
                  <div className="text-[#F4F0F1] mt-0.5">
                    {retrievalAblation.baseline.precisionAtK.toFixed(3)} →{' '}
                    <span className="text-[#7FA88C]">
                      {retrievalAblation.improved.precisionAtK.toFixed(3)}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[#7E7884] font-sans text-[12px]">Recall@K</div>
                  <div className="text-[#F4F0F1] mt-0.5">
                    {retrievalAblation.baseline.recallAtK.toFixed(3)} →{' '}
                    <span className="text-[#7FA88C]">
                      {retrievalAblation.improved.recallAtK.toFixed(3)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
