import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Loader2,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import type { AnalyticsPayload, EvaluationReport } from '../../types/rag';
import type { RetrievalComparisonReport, RetrievalMode } from '../../types/platform';
import { apiJson } from '../../utils/api';
import {
  type EvalStatusFilter,
  filterEvaluationItems,
  getEvaluationItemStatus,
} from '../../utils/platformHelpers';
import {
  Button,
  ErrorBanner,
  Panel,
  SegmentedTabs,
  Select,
  SkeletonBlock,
  StatusLabel,
} from '../ui/Primitives';

interface EvaluationLabViewProps {
  onRunInInspector: (question: string) => void;
}

type LabTab = 'suite' | 'ablation';

function fmtPct(v: number | undefined): string {
  if (v === undefined || Number.isNaN(v)) return 'Not evaluated';
  return `${(v * 100).toFixed(1)}%`;
}

function fmtLatency(ms: number | undefined): string {
  if (ms === undefined || Number.isNaN(ms)) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

export const EvaluationLabView: React.FC<EvaluationLabViewProps> = ({ onRunInInspector }) => {
  const [labTab, setLabTab] = useState<LabTab>('suite');

  // Evaluation snapshot state
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<EvalStatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // 4-mode Retrieval Ablation Lab state
  const [ablationK, setAblationK] = useState(8);
  const [ablationReport, setAblationReport] = useState<RetrievalComparisonReport | null>(null);
  const [ablationRunning, setAblationRunning] = useState(false);
  const [ablationError, setAblationError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [evalRes, analyticsRes] = await Promise.all([
        apiJson<EvaluationReport>('/api/evaluation'),
        apiJson<AnalyticsPayload>('/api/analytics'),
      ]);
      setReport(evalRes);
      setAnalytics(analyticsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load evaluation snapshot.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const items = useMemo(() => report?.results ?? [], [report]);

  const counts = useMemo(() => {
    let passed = 0;
    let failed = 0;
    let pending = 0;
    for (const item of items) {
      const st = getEvaluationItemStatus(item);
      if (st === 'passed') passed++;
      else if (st === 'failed') failed++;
      else pending++;
    }
    return { all: items.length, passed, failed, pending };
  }, [items]);

  const categories = useMemo(
    () => Array.from(new Set(items.map((i) => i.category))).sort(),
    [items]
  );

  const filteredItems = useMemo(
    () => filterEvaluationItems(items, statusFilter, categoryFilter),
    [items, statusFilter, categoryFilter]
  );

  const handleExportMarkdown = () => {
    if (!report) return;
    const lines = [
      `# KLH Companion Evaluation Report Snapshot`,
      '',
      `- **Generated:** ${report.generatedAt}`,
      `- **Pipeline Version:** ${report.pipelineVersion ?? 'baseline-v1-snapshot'}`,
      `- **Total Evaluated:** ${items.length} (${counts.passed} passed · ${counts.failed} failed · ${counts.pending} pending)`,
      `- **Answer Faithfulness:** ${fmtPct(report.summary.answerFaithfulness)}`,
      `- **Citation Accuracy:** ${fmtPct(report.summary.citationAccuracy)}`,
      `- **Average Latency:** ${fmtLatency(report.summary.avgLatencyMs)}`,
      '',
      '## Cases',
      '| ID | Category | Status | Expected Pages | Cited Pages | Latency | Question |',
      '|---|---|---|---|---|---|---|',
      ...filteredItems.map(
        (it) =>
          `| ${it.id} | ${it.category} | ${getEvaluationItemStatus(it)} | ${it.expectedPages?.join(', ') ?? '—'} | ${it.citedPages?.join(', ') || 'None'} | ${fmtLatency(it.totalMs)} | ${it.question.replace(/\|/g, '/')} |`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'klh-evaluation-snapshot.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunAblation = async () => {
    setAblationRunning(true);
    setAblationError(null);
    try {
      const res = await apiJson<RetrievalComparisonReport>('/api/faculty/retrieval-lab/compare', {
        method: 'POST',
        body: JSON.stringify({ k: ablationK }),
      });
      setAblationReport(res);
    } catch (err) {
      setAblationError(err instanceof Error ? err.message : 'Retrieval comparison failed.');
    } finally {
      setAblationRunning(false);
    }
  };

  const modeOrder: RetrievalMode[] = ['dense', 'bm25', 'hybrid_rrf', 'hybrid_rrf_rerank'];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#34313B]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            Evaluation Lab
          </h1>
          <p className="text-[13.5px] text-[#A8A1AA] mt-1">
            Review preserved benchmark snapshots honestly and run live 4-mode retrieval ablations against the 143-chunk vector store.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <SegmentedTabs<LabTab>
            ariaLabel="Evaluation lab mode"
            value={labTab}
            onChange={setLabTab}
            options={[
              { value: 'suite', label: 'Benchmark Snapshot', count: items.length || undefined },
              { value: 'ablation', label: 'Retrieval Ablation' },
            ]}
          />
          {labTab === 'suite' && report && (
            <Button size="sm" variant="secondary" onClick={handleExportMarkdown}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export
            </Button>
          )}
        </div>
      </div>

      {labTab === 'suite' ? (
        <>
          {error && <ErrorBanner message={error} onRetry={loadData} />}

          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <SkeletonBlock className="h-24" />
                <SkeletonBlock className="h-24" />
                <SkeletonBlock className="h-24" />
                <SkeletonBlock className="h-24" />
              </div>
              <SkeletonBlock className="h-72" />
            </div>
          ) : !report ? (
            <Panel className="p-10 text-center text-[13.5px] text-[#A8A1AA]">
              No evaluation snapshot found in data/evaluation_results.json.
            </Panel>
          ) : (
            <div className="space-y-5">
              {/* Honest completeness banner */}
              <div className="px-4 py-3 rounded-lg bg-[#17171F] border border-[#34313B] text-[12.5px] text-[#A8A1AA] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Preserved snapshot ({report.pipelineVersion ?? 'baseline-v1-snapshot'}) ·{' '}
                  {items.length} queries evaluated.{' '}
                  {report.summary.citationAccuracy === undefined && (
                    <span className="text-[#C8A26A]">
                      Claim-level faithfulness & citation accuracy fields are not present in this snapshot and are marked Not evaluated.
                    </span>
                  )}
                </span>
                <span className="font-mono text-[11.5px] text-[#7E7884] tabular-nums">
                  {new Date(report.generatedAt).toLocaleDateString()}
                </span>
              </div>

              {/* Separate metric cards: Answer / Citation / Refusal / Latency */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <Panel className="p-4">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                    Answer Correctness
                  </p>
                  <p className="mt-2 text-[22px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
                    {report.summary.successfulAnswerRate !== undefined
                      ? fmtPct(report.summary.successfulAnswerRate)
                      : `${report.summary.compulsoryAnswered}/${report.summary.compulsoryTotal}`}
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#A8A1AA]">
                    {report.summary.successfulAnswerRate !== undefined
                      ? 'Recorded in report'
                      : 'Compulsory answered (v1)'}
                  </p>
                </Panel>

                <Panel className="p-4">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                    Citation Correctness
                  </p>
                  <p className="mt-2 text-[22px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
                    {report.summary.citationAccuracy !== undefined
                      ? fmtPct(report.summary.citationAccuracy)
                      : `${report.summary.compulsoryPageCitationHits}/${report.summary.compulsoryTotal}`}
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#A8A1AA]">
                    {report.summary.citationAccuracy !== undefined
                      ? 'Claim-level accuracy'
                      : 'Page-hit check (v1)'}
                  </p>
                </Panel>

                <Panel className="p-4">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                    Refusal Correctness
                  </p>
                  <p className="mt-2 text-[22px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
                    {report.summary.outOfScopeTotal > 0
                      ? `${report.summary.outOfScopeProperlyRefused}/${report.summary.outOfScopeTotal}`
                      : 'Not evaluated'}
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#A8A1AA]">
                    Out-of-scope handling
                  </p>
                </Panel>

                <Panel className="p-4">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                    Average Latency
                  </p>
                  <p className="mt-2 text-[22px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
                    {fmtLatency(report.summary.avgLatencyMs)}
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#A8A1AA]">
                    {analytics?.baseline
                      ? `Baseline: ${fmtLatency(analytics.baseline.summary.avgLatencyMs)}`
                      : 'Snapshot totalMs'}
                  </p>
                </Panel>
              </div>

              {/* Filter controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SegmentedTabs<EvalStatusFilter>
                  ariaLabel="Filter evaluation cases by status"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { value: 'all', label: 'All', count: counts.all },
                    { value: 'passed', label: 'Passed', count: counts.passed },
                    { value: 'failed', label: 'Failed', count: counts.failed },
                    { value: 'pending', label: 'Pending', count: counts.pending },
                  ]}
                />
                <Select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by evaluation category"
                  className="h-9 text-[12.5px]"
                >
                  <option value="all">All categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat.replace(/_/g, ' ')}
                    </option>
                  ))}
                </Select>
              </div>

              {/* Results table */}
              <Panel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#34313B] text-left text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                        <th className="py-2.5 pl-4 pr-2 font-medium">ID</th>
                        <th className="py-2.5 px-3 font-medium">Question</th>
                        <th className="py-2.5 px-3 font-medium">Category</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium text-right">Pages Cited</th>
                        <th className="py-2.5 px-3 font-medium text-right">Latency</th>
                        <th className="py-2.5 pl-3 pr-4 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#34313B]/50">
                      {filteredItems.map((item) => {
                        const st = getEvaluationItemStatus(item);
                        return (
                          <tr key={item.id} className="hover:bg-[#282833]/40 transition-colors">
                            <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-[#C98F9D] whitespace-nowrap">
                              {item.id}
                            </td>
                            <td className="py-2.5 px-3 text-[#F4F0F1] max-w-[340px]">
                              <p className="line-clamp-2 leading-snug">{item.question}</p>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11.5px] text-[#A8A1AA] whitespace-nowrap">
                              {item.category.replace(/_/g, ' ')}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <StatusLabel
                                tone={st === 'passed' ? 'ok' : st === 'failed' ? 'err' : 'warn'}
                              >
                                {st}
                              </StatusLabel>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA] whitespace-nowrap">
                              {item.citedPages.length > 0 ? item.citedPages.join(', ') : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A8A1AA] whitespace-nowrap">
                              {fmtLatency(item.totalMs)}
                            </td>
                            <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onRunInInspector(item.question)}
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer"
                              >
                                Run Live
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredItems.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-[#A8A1AA]">
                            No evaluation cases match the selected filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-5">
          <Panel className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[#F4F0F1] font-semibold text-[14px]">
                <SlidersHorizontal className="w-4 h-4 text-[#C98F9D]" aria-hidden="true" />
                4-Mode Live Retrieval Comparison
              </div>
              <p className="text-[12.5px] text-[#A8A1AA] mt-1 leading-relaxed">
                Compares Dense Vector Only, BM25 Lexical Only, Hybrid RRF, and Hybrid RRF + Reranker live against the 13 labeled benchmark queries in <span className="font-mono text-[#F4F0F1]">data/vector_store.json</span>.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <label className="inline-flex items-center gap-2 text-[12.5px] text-[#A8A1AA]">
                Top-K
                <Select
                  value={String(ablationK)}
                  onChange={(e) => setAblationK(Number(e.target.value))}
                  className="h-9 font-mono tabular-nums"
                >
                  {[4, 6, 8, 10].map((k) => (
                    <option key={k} value={String(k)}>
                      {k}
                    </option>
                  ))}
                </Select>
              </label>
              <Button variant="primary" size="md" disabled={ablationRunning} onClick={handleRunAblation}>
                {ablationRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Running...
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Run Ablation
                  </>
                )}
              </Button>
            </div>
          </Panel>

          {ablationError && <ErrorBanner message={ablationError} onRetry={handleRunAblation} />}

          {!ablationReport ? (
            <Panel className="p-10 text-center text-[13.5px] text-[#A8A1AA]">
              Click <span className="text-[#F4F0F1] font-medium">Run Ablation</span> to embed the 13 labeled benchmark queries and measure live Precision@K, Recall@K, MRR, and Page Hit Rate across all four retrieval strategies.
            </Panel>
          ) : (
            <div className="space-y-4">
              <Panel className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#34313B] flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[14px] font-semibold text-[#F4F0F1]">
                    Aggregate Comparison (K={ablationReport.k}, n={ablationReport.sampleSize})
                  </h2>
                  <span className="text-[11.5px] font-mono text-[#7E7884]">
                    {ablationReport.source} · {ablationReport.embeddingSource}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#34313B]/70 text-left text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                        <th className="py-2.5 pl-5 pr-3 font-medium">Retrieval Strategy</th>
                        <th className="py-2.5 px-3 font-medium text-right">Recall@{ablationReport.k}</th>
                        <th className="py-2.5 px-3 font-medium text-right">Precision@{ablationReport.k}</th>
                        <th className="py-2.5 px-3 font-medium text-right">MRR</th>
                        <th className="py-2.5 px-3 font-medium text-right">Page Hit Rate</th>
                        <th className="py-2.5 pl-3 pr-5 font-medium text-right">Local Score ms</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#34313B]/50 font-mono tabular-nums">
                      {ablationReport.modes.map((m) => (
                        <tr key={m.mode} className={m.mode === 'hybrid_rrf_rerank' ? 'bg-[#282833]/50' : ''}>
                          <td className="py-3 pl-5 pr-3 font-sans font-medium text-[#F4F0F1]">
                            {m.label}
                          </td>
                          <td className="py-3 px-3 text-right text-[#F4F0F1]">
                            {(m.recallAtK * 100).toFixed(1)}%
                          </td>
                          <td className="py-3 px-3 text-right text-[#A8A1AA]">
                            {(m.precisionAtK * 100).toFixed(1)}%
                          </td>
                          <td className="py-3 px-3 text-right text-[#C98F9D]">
                            {m.mrr.toFixed(3)}
                          </td>
                          <td className="py-3 px-3 text-right text-[#7FA88C]">
                            {(m.pageHitRate * 100).toFixed(1)}%
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right text-[#A8A1AA]">
                            {m.avgLatencyMs.toFixed(2)}ms
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {ablationReport.note && (
                  <p className="px-5 py-3 border-t border-[#34313B]/60 text-[12px] text-[#7E7884]">
                    {ablationReport.note}
                  </p>
                )}
              </Panel>

              <Panel className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#34313B]">
                  <h3 className="text-[13.5px] font-semibold text-[#F4F0F1]">
                    Per-Query Page Hits
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="border-b border-[#34313B]/70 text-left text-[10.5px] uppercase tracking-[0.06em] text-[#7E7884]">
                        <th className="py-2 pl-5 pr-2 font-medium">ID</th>
                        <th className="py-2 px-2 font-medium">Expected</th>
                        {modeOrder.map((m) => (
                          <th key={m} className="py-2 px-2 font-medium text-right">
                            {m === 'hybrid_rrf_rerank' ? 'RRF+Rerank' : m === 'hybrid_rrf' ? 'Hybrid RRF' : m.toUpperCase()}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#34313B]/40 font-mono tabular-nums">
                      {ablationReport.examples.map((ex) => (
                        <tr key={ex.id}>
                          <td className="py-2 pl-5 pr-2 text-[#C98F9D]">{ex.id}</td>
                          <td className="py-2 px-2 text-[#A8A1AA]">
                            p.{ex.expectedPages.join(', ')}
                          </td>
                          {modeOrder.map((m) => {
                            const r = ex.byMode[m];
                            return (
                              <td key={m} className="py-2 px-2 text-right whitespace-nowrap">
                                <span className={r.hit ? 'text-[#7FA88C]' : 'text-[#C97878]'}>
                                  {r.hit ? 'HIT' : 'MISS'} ({r.reciprocalRank.toFixed(2)})
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
