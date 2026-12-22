import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  FlaskConical,
  RefreshCw,
} from 'lucide-react';
import type { FacultyOverviewPayload } from '../../types/platform';
import { Button, ErrorBanner, Panel, SkeletonBlock, StatusLabel } from '../ui/Primitives';
import type { FacultyTab } from './FacultySidebar';

interface CommandCentreViewProps {
  overview: FacultyOverviewPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigate: (tab: FacultyTab) => void;
  onInspectTrace: (traceId: string) => void;
}

function fmtPct(value: number | undefined): string {
  if (value === undefined || Number.isNaN(value)) return 'Not evaluated';
  return `${(value * 100).toFixed(1)}%`;
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtLatency(ms: number | undefined): string {
  if (ms === undefined || Number.isNaN(ms)) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

export const CommandCentreView: React.FC<CommandCentreViewProps> = ({
  overview,
  loading,
  error,
  onRetry,
  onNavigate,
  onInspectTrace,
}) => {
  if (loading && !overview) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-24" />
        </div>
        <SkeletonBlock className="h-56" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  if (error && !overview) {
    return <ErrorBanner message={error} onRetry={onRetry} />;
  }

  if (!overview) return null;

  const { system, baseline, currentEvaluation, counts, recentTraces, recentAudit } = overview;

  const baselineCompulsoryRate =
    baseline && baseline.compulsoryTotal > 0
      ? baseline.compulsoryPageCitationHits / baseline.compulsoryTotal
      : undefined;

  const baselineRefusalRate =
    baseline && baseline.outOfScopeTotal > 0
      ? baseline.outOfScopeProperlyRefused / baseline.outOfScopeTotal
      : undefined;

  const citationStatusSummary =
    currentEvaluation?.citationAccuracy !== undefined
      ? fmtPct(currentEvaluation.citationAccuracy)
      : 'Not evaluated';

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#34313B]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            Command Centre
          </h1>
          <p className="text-[13.5px] text-[#A8A1AA] mt-1">
            Live index status, evaluation coverage, citation audits, and knowledge-gap triage for{' '}
            <span className="font-mono text-[#F4F0F1]">{system.sourceDocument}</span>.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" variant="secondary" onClick={onRetry}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button size="sm" variant="primary" onClick={() => onNavigate('retrieval_inspector')}>
            Inspect Retrieval
          </Button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={onRetry} />}

      {/* Row 1: Primary Operational Metrics (dense, tabular-nums, hairline separated) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Panel className="p-4">
          <p className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-[#7E7884]">
            Indexed Chunks
          </p>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-[#F4F0F1] font-mono tabular-nums">
            {system.chunkCount}
          </p>
          <p className="mt-1.5 text-[12px] text-[#A8A1AA] font-mono tabular-nums">
            {system.pageCount} pages · {system.tableCount} tables
          </p>
        </Panel>

        <Panel className="p-4">
          <p className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-[#7E7884]">
            Snapshot Coverage
          </p>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-[#F4F0F1] font-mono tabular-nums">
            {currentEvaluation ? currentEvaluation.totalEvaluated : 0}
          </p>
          <p className="mt-1.5 text-[12px] text-[#A8A1AA] tabular-nums">
            {currentEvaluation
              ? `${currentEvaluation.passedCount} passed · ${currentEvaluation.failedCount} failed`
              : 'No evaluation file loaded'}
          </p>
        </Panel>

        <Panel className="p-4">
          <p className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-[#7E7884]">
            Open Knowledge Gaps
          </p>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-[#F4F0F1] font-mono tabular-nums">
            {counts.openKnowledgeGaps}
          </p>
          <p className="mt-1.5 text-[12px] text-[#A8A1AA] tabular-nums">
            {counts.totalKnowledgeGaps} total logged · {counts.unreviewedFeedbackCount} new feedback
          </p>
        </Panel>

        <Panel className="p-4">
          <p className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-[#7E7884]">
            Captured Traces
          </p>
          <p className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-[#F4F0F1] font-mono tabular-nums">
            {counts.traceCount}
          </p>
          <p className="mt-1.5 text-[12px] text-[#A8A1AA] tabular-nums">
            {counts.citationReviewCount} reviews · {counts.flaggedCitationCount} flagged
          </p>
        </Panel>
      </div>

      {/* Row 2: Active Knowledge Source + Honest Evaluation Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel className="lg:col-span-5 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-[14px] font-semibold text-[#F4F0F1]">Authorised Knowledge Source</h2>
              <StatusLabel tone={system.ready ? 'ok' : 'err'}>
                {system.ready ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Loaded
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    Unavailable
                  </>
                )}
              </StatusLabel>
            </div>

            <dl className="divide-y divide-[#34313B]/70 text-[12.5px]">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#A8A1AA]">Document</dt>
                <dd className="text-[#F4F0F1] font-mono">{system.sourceDocument}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#A8A1AA]">SHA-256 Prefix</dt>
                <dd className="text-[#F4F0F1] font-mono tabular-nums">
                  {system.pdfSha256Short ?? 'Unavailable'}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#A8A1AA]">Embedding Model</dt>
                <dd className="text-[#F4F0F1] font-mono">{system.embeddingModel}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#A8A1AA]">Generation Model</dt>
                <dd className="text-[#F4F0F1] font-mono">{system.generationModel}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#A8A1AA]">Gemini API Key</dt>
                <dd>
                  <StatusLabel tone={system.geminiConfigured ? 'ok' : 'warn'}>
                    {system.geminiConfigured ? 'Configured (server)' : 'Missing'}
                  </StatusLabel>
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-[#A8A1AA]">Last Indexed</dt>
                <dd className="text-[#F4F0F1] font-mono tabular-nums">
                  {fmtDateTime(system.lastIndexedAt)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-4 pt-4 border-t border-[#34313B] flex items-center justify-between gap-3">
            <a
              href="/api/source-pdf"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] transition-colors"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              Open Source PDF
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => onNavigate('knowledge_base')}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] cursor-pointer"
            >
              Browse chunks
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </Panel>

        <Panel className="lg:col-span-7 p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-[14px] font-semibold text-[#F4F0F1]">
                Evaluation & Grounding Snapshot
              </h2>
              <p className="text-[12px] text-[#A8A1AA] mt-0.5">
                {currentEvaluation
                  ? `Pipeline: ${currentEvaluation.pipelineVersion} · Captured ${fmtDateTime(currentEvaluation.generatedAt)}`
                  : 'No evaluation report present in data/evaluation_results.json.'}
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => onNavigate('evaluation_lab')}>
              <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
              Open Lab
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-[#34313B] text-left text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                  <th className="py-2 pr-3 font-medium">Metric</th>
                  <th className="py-2 px-3 font-medium text-right">Baseline v1</th>
                  <th className="py-2 px-3 font-medium text-right">Current Snapshot</th>
                  <th className="py-2 pl-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#34313B]/60">
                <tr>
                  <td className="py-2.5 pr-3 text-[#F4F0F1]">Compulsory Citation Hit Rate</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA]">
                    {baseline
                      ? `${baseline.compulsoryPageCitationHits}/${baseline.compulsoryTotal} (${fmtPct(baselineCompulsoryRate)})`
                      : 'Unavailable'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F4F0F1]">
                    {citationStatusSummary}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <StatusLabel
                      tone={currentEvaluation?.citationAccuracy !== undefined ? 'ok' : 'muted'}
                    >
                      {currentEvaluation?.citationAccuracy !== undefined
                        ? 'Measured'
                        : 'Pending v2 run'}
                    </StatusLabel>
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 text-[#F4F0F1]">Answer Faithfulness (Claim-level)</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#7E7884]">
                    Not tracked in v1
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F4F0F1]">
                    {fmtPct(currentEvaluation?.answerFaithfulness)}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <StatusLabel
                      tone={currentEvaluation?.answerFaithfulness !== undefined ? 'ok' : 'muted'}
                    >
                      {currentEvaluation?.answerFaithfulness !== undefined
                        ? 'Measured'
                        : 'Pending v2 run'}
                    </StatusLabel>
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 text-[#F4F0F1]">Out-of-Scope Refusal Rate</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA]">
                    {baseline
                      ? `${baseline.outOfScopeProperlyRefused}/${baseline.outOfScopeTotal} (${fmtPct(baselineRefusalRate)})`
                      : 'Unavailable'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F4F0F1]">
                    {fmtPct(currentEvaluation?.correctRefusalRate)}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <StatusLabel
                      tone={currentEvaluation?.correctRefusalRate !== undefined ? 'ok' : 'muted'}
                    >
                      {currentEvaluation?.correctRefusalRate !== undefined
                        ? 'Measured'
                        : 'Unavailable'}
                    </StatusLabel>
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 text-[#F4F0F1]">Average End-to-End Latency</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA]">
                    {fmtLatency(baseline?.avgLatencyMs)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F4F0F1]">
                    {fmtLatency(currentEvaluation?.avgLatencyMs)}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <StatusLabel tone={currentEvaluation ? 'muted' : 'warn'}>
                      {currentEvaluation ? 'Snapshot' : 'Missing'}
                    </StatusLabel>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-[12px] text-[#7E7884] leading-relaxed">
            Missing claim-level metrics are shown explicitly as <span className="text-[#A8A1AA]">Not evaluated</span> rather than imputed. Run the Evaluation Lab or Retrieval Inspector to capture live v2 measurements.
          </p>
        </Panel>
      </div>

      {/* Row 3: Recent Traces + Recent System Audit Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <Panel className="xl:col-span-7 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#34313B] flex items-center justify-between gap-3">
            <h2 className="text-[14px] font-semibold text-[#F4F0F1]">Recent Retrieval Traces</h2>
            <button
              type="button"
              onClick={() => onNavigate('retrieval_inspector')}
              className="text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer"
            >
              Inspect all
            </button>
          </div>
          {recentTraces.length === 0 ? (
            <div className="px-5 py-8 text-center text-[13px] text-[#A8A1AA]">
              No traces recorded yet. Run a question in the Retrieval Inspector or wait for anonymized student queries.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#34313B]/70 text-left text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                    <th className="py-2.5 pl-5 pr-3 font-medium">Query</th>
                    <th className="py-2.5 px-3 font-medium">Source</th>
                    <th className="py-2.5 px-3 font-medium">Citation</th>
                    <th className="py-2.5 px-3 font-medium text-right">Latency</th>
                    <th className="py-2.5 pl-3 pr-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#34313B]/50">
                  {recentTraces.map((tr) => (
                    <tr key={tr.id} className="hover:bg-[#282833]/50 transition-colors">
                      <td className="py-2.5 pl-5 pr-3 text-[#F4F0F1] max-w-[260px] truncate">
                        {tr.question}
                      </td>
                      <td className="py-2.5 px-3 text-[#A8A1AA] font-mono text-[11.5px] whitespace-nowrap">
                        {tr.source.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusLabel
                          tone={
                            tr.insufficientInfo
                              ? 'warn'
                              : tr.citationStatus === 'verified'
                              ? 'ok'
                              : tr.citationStatus === 'partial'
                              ? 'warn'
                              : 'err'
                          }
                        >
                          {tr.insufficientInfo ? 'refused' : tr.citationStatus.replace(/_/g, ' ')}
                        </StatusLabel>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA] whitespace-nowrap">
                        {fmtLatency(tr.totalMs)}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectTrace(tr.id)}
                          className="text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer"
                        >
                          Trace
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel className="xl:col-span-5 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#34313B] flex items-center justify-between gap-3">
            <h2 className="text-[14px] font-semibold text-[#F4F0F1]">System Audit Log</h2>
            <button
              type="button"
              onClick={() => onNavigate('system_activity')}
              className="text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer"
            >
              View log
            </button>
          </div>
          {recentAudit.length === 0 ? (
            <div className="px-5 py-8 text-center text-[13px] text-[#A8A1AA]">
              No faculty actions logged yet.
            </div>
          ) : (
            <div className="divide-y divide-[#34313B]/50">
              {recentAudit.slice(0, 6).map((entry) => (
                <div key={entry.id} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-[#F4F0F1] font-mono truncate">
                      {entry.action}
                    </p>
                    <p className="text-[11.5px] text-[#7E7884] truncate mt-0.5">
                      {entry.actorEmail}
                      {entry.target ? ` · ${entry.target}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#7E7884] font-mono tabular-nums whitespace-nowrap shrink-0">
                    {fmtDateTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
