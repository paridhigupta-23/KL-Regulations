import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Loader2,
  Play,
  ShieldAlert,
} from 'lucide-react';
import type { RetrievalTraceRecord } from '../../types/platform';
import { apiJson } from '../../utils/api';
import { MarkdownContent } from '../MarkdownContent';
import {
  Button,
  ErrorBanner,
  Panel,
  Select,
  SkeletonBlock,
  StatusLabel,
  Textarea,
} from '../ui/Primitives';

interface RetrievalInspectorViewProps {
  initialTraceId?: string | null;
  initialQuery?: string | null;
  onClearInitial?: () => void;
  onOpenAudit?: (traceId: string) => void;
}

const SAMPLE_INSPECTION_QUERIES = [
  'I have 78% attendance due to a medical emergency. Can I write the exam and get attendance marks?',
  'What is the difference between a Minor degree and a Double Major in additional credits?',
  'Under absolute grading, what letter grade and grade point does 72% get?',
  'What is the hostel mess fee refund policy?',
];

function fmtScore(n: number | undefined): string {
  if (n === undefined || Number.isNaN(n)) return '—';
  return n.toFixed(4);
}

function fmtMs(ms: number | undefined): string {
  if (ms === undefined || Number.isNaN(ms)) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

export const RetrievalInspectorView: React.FC<RetrievalInspectorViewProps> = ({
  initialTraceId,
  initialQuery,
  onClearInitial,
  onOpenAudit,
}) => {
  const [traces, setTraces] = useState<RetrievalTraceRecord[]>([]);
  const [activeTrace, setActiveTrace] = useState<RetrievalTraceRecord | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [topK, setTopK] = useState(8);
  const [enableRerank, setEnableRerank] = useState(true);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const [openStages, setOpenStages] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: false,
    5: false,
    6: true,
    7: true,
    8: true,
  });

  const toggleStage = (stageNum: number) => {
    setOpenStages((prev) => ({ ...prev, [stageNum]: !prev[stageNum] }));
  };

  const expandAll = (open: boolean) => {
    const next: Record<number, boolean> = {};
    for (let i = 1; i <= 8; i++) next[i] = open;
    setOpenStages(next);
  };

  const loadTraces = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const data = await apiJson<{ traces: RetrievalTraceRecord[] }>('/api/faculty/traces');
      setTraces(data.traces ?? []);
      if (!activeTrace && data.traces?.length > 0 && !initialTraceId) {
        setActiveTrace(data.traces[0]);
      }
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Unable to load traces.');
    } finally {
      setLoadingList(false);
    }
  }, [activeTrace, initialTraceId]);

  useEffect(() => {
    void loadTraces();
  }, [loadTraces]);

  useEffect(() => {
    if (!initialTraceId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiJson<{ trace: RetrievalTraceRecord }>(
          `/api/faculty/traces/${encodeURIComponent(initialTraceId)}`
        );
        if (!cancelled && res.trace) {
          setActiveTrace(res.trace);
          setQuestion(res.trace.question);
          onClearInitial?.();
        }
      } catch {
        // Fallback if trace missing
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialTraceId, onClearInitial]);

  useEffect(() => {
    if (initialQuery) {
      setQuestion(initialQuery);
      onClearInitial?.();
    }
  }, [initialQuery, onClearInitial]);

  const handleRunTrace = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 2) return;
    setRunning(true);
    setRunError(null);
    try {
      const res = await apiJson<{ trace: RetrievalTraceRecord }>('/api/faculty/trace/run', {
        method: 'POST',
        body: JSON.stringify({ question: trimmed, topK, enableRerank }),
      });
      setActiveTrace(res.trace);
      setTraces((prev) => [res.trace, ...prev.filter((t) => t.id !== res.trace.id)]);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Failed to run retrieval trace.');
    } finally {
      setRunning(false);
    }
  };

  // Detect whether pre-fusion candidate lists were actually returned
  const exactDenseAvailable = (activeTrace?.denseTopCandidates?.length ?? 0) > 0;
  const exactBm25Available = (activeTrace?.bm25TopCandidates?.length ?? 0) > 0;
  const exactRrfAvailable = (activeTrace?.rrfTopCandidates?.length ?? 0) > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#34313B]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            Retrieval Inspector
          </h1>
          <p className="text-[13.5px] text-[#A8A1AA] mt-1">
            8-stage live execution trace across query planning, Dense vector search, BM25, RRF fusion, deterministic reranking, and citation verification.
          </p>
        </div>
        {activeTrace && onOpenAudit && (
          <Button size="sm" variant="secondary" onClick={() => onOpenAudit(activeTrace.id)}>
            Audit Citations
          </Button>
        )}
      </div>

      {/* Stage 1: Question Runner */}
      <Panel className="p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#C98F9D]">
            Stage 01 · Query Execution
          </span>
          <div className="flex items-center gap-3 text-[12px]">
            <button
              type="button"
              onClick={() => expandAll(true)}
              className="text-[#A8A1AA] hover:text-[#F4F0F1] cursor-pointer"
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={() => expandAll(false)}
              className="text-[#A8A1AA] hover:text-[#F4F0F1] cursor-pointer"
            >
              Collapse all
            </button>
          </div>
        </div>

        <form onSubmit={handleRunTrace} className="space-y-3">
          <Textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Enter a student-style academic question to inspect every retrieval and grounding stage..."
            aria-label="Question to trace"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-[12.5px] text-[#A8A1AA]">
                Top-K
                <Select
                  value={String(topK)}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="h-8 px-2.5 text-[12.5px] font-mono tabular-nums"
                >
                  {[4, 6, 8, 10, 12].map((k) => (
                    <option key={k} value={String(k)}>
                      {k}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="inline-flex items-center gap-2 text-[12.5px] text-[#A8A1AA] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enableRerank}
                  onChange={(e) => setEnableRerank(e.target.checked)}
                  className="accent-[#C98F9D] w-4 h-4 cursor-pointer"
                />
                Deterministic reranker
              </label>
            </div>
            <Button type="submit" variant="primary" size="md" disabled={running || question.trim().length < 2}>
              {running ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Running pipeline...
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Run Live Trace
                </>
              )}
            </Button>
          </div>
        </form>

        <div className="mt-3 pt-3 border-t border-[#34313B]/70 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
          <span className="text-[#7E7884]">Quick load:</span>
          {SAMPLE_INSPECTION_QUERIES.map((sq, idx) => (
            <button
              key={sq}
              type="button"
              onClick={() => setQuestion(sq)}
              className="text-[#A8A1AA] hover:text-[#C98F9D] transition-colors cursor-pointer truncate max-w-[260px]"
            >
              Sample {idx + 1}
            </button>
          ))}
        </div>

        {runError && <ErrorBanner message={runError} className="mt-3" />}
      </Panel>

      {/* Main layout: Recent traces rail + 8-stage inspection waterfall */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Panel className="xl:col-span-3 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#34313B] flex items-center justify-between">
            <h2 className="text-[12.5px] font-semibold text-[#F4F0F1]">Captured Traces</h2>
            <span className="text-[11px] font-mono tabular-nums text-[#7E7884]">{traces.length}</span>
          </div>
          {listError && <div className="p-3"><ErrorBanner message={listError} onRetry={loadTraces} /></div>}
          {loadingList && traces.length === 0 ? (
            <div className="p-3 space-y-2">
              <SkeletonBlock className="h-14" />
              <SkeletonBlock className="h-14" />
            </div>
          ) : traces.length === 0 ? (
            <p className="p-4 text-[12.5px] text-[#A8A1AA]">
              No traces captured yet. Run a live question above to populate the inspector.
            </p>
          ) : (
            <ul className="divide-y divide-[#34313B]/50 max-h-[640px] overflow-y-auto">
              {traces.map((tr) => {
                const selected = activeTrace?.id === tr.id;
                return (
                  <li key={tr.id}>
                    <button
                      type="button"
                      onClick={() => setActiveTrace(tr)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        selected ? 'bg-[#282833]' : 'hover:bg-[#20202A]'
                      }`}
                    >
                      <p className="text-[12.5px] text-[#F4F0F1] line-clamp-2 leading-snug">
                        {tr.question}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                        <span className={tr.insufficientInfo ? 'text-[#C8A26A]' : 'text-[#7E7884]'}>
                          {tr.insufficientInfo ? 'refused' : tr.evidenceTier.replace('_', ' ')}
                        </span>
                        <span className="text-[#7E7884]">{fmtMs(tr.totalMs)}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <div className="xl:col-span-9 space-y-3">
          {!activeTrace ? (
            <Panel className="p-10 text-center text-[13.5px] text-[#A8A1AA]">
              Select a captured trace from the left or run a live query to inspect all 8 stages.
            </Panel>
          ) : (
            <>
              {/* Trace summary header */}
              <Panel tone="elevated" className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono text-[#7E7884]">
                    {activeTrace.id} · {activeTrace.source.replace(/_/g, ' ')} · {activeTrace.model}
                  </p>
                  <p className="text-[13.5px] font-medium text-[#F4F0F1] mt-0.5">
                    {activeTrace.question}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[12px] font-mono tabular-nums shrink-0">
                  <span className="text-[#A8A1AA]">Ret: {fmtMs(activeTrace.retrievalMs)}</span>
                  <span className="text-[#A8A1AA]">Gen: {fmtMs(activeTrace.generationMs)}</span>
                  <StatusLabel tone={activeTrace.insufficientInfo ? 'warn' : 'ok'}>
                    {activeTrace.evidenceTier.replace(/_/g, ' ')}
                  </StatusLabel>
                </div>
              </Panel>

              {/* Stage 2: Query Processing */}
              <StageCard
                num={2}
                title="Query Processing & Safeguards"
                summary={`Rewritten: ${activeTrace.queryPlan.wasRewritten ? 'Yes' : 'No'} · Multi-part: ${activeTrace.queryPlan.isMultiPart ? 'Yes' : 'No'} · Injection flag: ${activeTrace.security.promptInjectionDetected ? 'Triggered' : 'Clear'}`}
                open={openStages[2]}
                onToggle={() => toggleStage(2)}
              >
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">Original Query</dt>
                    <dd className="mt-1 text-[#F4F0F1]">{activeTrace.queryPlan.originalQuestion}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">Normalized / Rewritten</dt>
                    <dd className="mt-1 text-[#F4F0F1]">{activeTrace.queryPlan.rewrittenQuestion}</dd>
                  </div>
                </dl>
                {activeTrace.queryPlan.subQueries.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[#34313B]/60">
                    <p className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884] mb-1.5">
                      Decomposed Sub-Queries
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-[12.5px] text-[#A8A1AA]">
                      {activeTrace.queryPlan.subQueries.map((sq, i) => (
                        <li key={i}>{sq}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeTrace.security.promptInjectionDetected && (
                  <div className="mt-3 flex items-center gap-2 text-[12.5px] text-[#C97878]">
                    <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Signals: {activeTrace.security.matchedSignals.join(', ')}
                  </div>
                )}
              </StageCard>

              {/* Stage 3: Dense Vector Retrieval */}
              <StageCard
                num={3}
                title="Dense Vector Retrieval (Cosine Similarity)"
                summary={
                  exactDenseAvailable
                    ? `${activeTrace.denseTopCandidates.length} candidates · Top score ${fmtScore(activeTrace.retrievalAssessment.topDenseScore)}`
                    : 'Pre-fusion dense list unavailable for this trace'
                }
                open={openStages[3]}
                onToggle={() => toggleStage(3)}
              >
                {exactDenseAvailable ? (
                  <CandidateTable
                    rows={activeTrace.denseTopCandidates.map((c) => ({
                      rank: c.rank,
                      chunkId: c.chunkId,
                      section: c.section,
                      page: c.pageNumber,
                      scoreLabel: 'Cosine',
                      score: fmtScore(c.denseScore),
                    }))}
                  />
                ) : (
                  <p className="text-[12.5px] text-[#A8A1AA]">
                    Not available for this trace snapshot (pre-fusion candidate scores were not returned by the pipeline).
                  </p>
                )}
              </StageCard>

              {/* Stage 4: BM25 Lexical Retrieval */}
              <StageCard
                num={4}
                title="BM25 Lexical Retrieval"
                summary={
                  exactBm25Available
                    ? `${activeTrace.bm25TopCandidates.length} candidates · Top score ${fmtScore(activeTrace.retrievalAssessment.topBm25Score)}`
                    : 'Pre-fusion BM25 list unavailable for this trace'
                }
                open={openStages[4]}
                onToggle={() => toggleStage(4)}
              >
                {exactBm25Available ? (
                  <CandidateTable
                    rows={activeTrace.bm25TopCandidates.map((c) => ({
                      rank: c.rank,
                      chunkId: c.chunkId,
                      section: c.section,
                      page: c.pageNumber,
                      scoreLabel: 'BM25',
                      score: fmtScore(c.bm25Score),
                    }))}
                  />
                ) : (
                  <p className="text-[12.5px] text-[#A8A1AA]">
                    Not available for this trace snapshot. Run a fresh trace above to record live BM25 rankings.
                  </p>
                )}
              </StageCard>

              {/* Stage 5: Reciprocal Rank Fusion */}
              <StageCard
                num={5}
                title="Reciprocal Rank Fusion (RRF)"
                summary={
                  exactRrfAvailable
                    ? `${activeTrace.rrfTopCandidates.length} fused candidates`
                    : 'RRF intermediate list unavailable'
                }
                open={openStages[5]}
                onToggle={() => toggleStage(5)}
              >
                {exactRrfAvailable ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[12px]">
                      <thead>
                        <tr className="border-b border-[#34313B]/70 text-left text-[10.5px] uppercase tracking-[0.06em] text-[#7E7884]">
                          <th className="py-2 pr-2 font-medium">RRF #</th>
                          <th className="py-2 px-2 font-medium">Chunk</th>
                          <th className="py-2 px-2 font-medium">Section</th>
                          <th className="py-2 px-2 font-medium text-right">Page</th>
                          <th className="py-2 px-2 font-medium text-right">Dense</th>
                          <th className="py-2 px-2 font-medium text-right">BM25</th>
                          <th className="py-2 pl-2 font-medium text-right">RRF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#34313B]/40 font-mono tabular-nums">
                        {activeTrace.rrfTopCandidates.map((c) => (
                          <tr key={c.chunkId}>
                            <td className="py-2 pr-2 text-[#A8A1AA]">{c.rank}</td>
                            <td className="py-2 px-2 text-[#F4F0F1]">{c.chunkId}</td>
                            <td className="py-2 px-2 font-sans text-[#A8A1AA] max-w-[240px] truncate">{c.section}</td>
                            <td className="py-2 px-2 text-right text-[#A8A1AA]">p.{c.pageNumber}</td>
                            <td className="py-2 px-2 text-right text-[#A8A1AA]">{fmtScore(c.denseScore)}</td>
                            <td className="py-2 px-2 text-right text-[#A8A1AA]">{fmtScore(c.bm25Score)}</td>
                            <td className="py-2 pl-2 text-right text-[#C98F9D]">{fmtScore(c.rrfScore)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[12.5px] text-[#A8A1AA]">Not available for this trace snapshot.</p>
                )}
              </StageCard>

              {/* Stage 6: Reranking & Rank Delta */}
              <StageCard
                num={6}
                title="Second-Stage Deterministic Reranking"
                summary={`Top rerank score ${fmtScore(activeTrace.retrievalAssessment.topRerankScore)} · ${activeTrace.finalRetrieved.length} chunks ranked`}
                open={openStages[6]}
                onToggle={() => toggleStage(6)}
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="border-b border-[#34313B]/70 text-left text-[10.5px] uppercase tracking-[0.06em] text-[#7E7884]">
                        <th className="py-2 pr-2 font-medium">Final #</th>
                        <th className="py-2 px-2 font-medium">RRF → Final</th>
                        <th className="py-2 px-2 font-medium">Source</th>
                        <th className="py-2 px-2 font-medium">Section</th>
                        <th className="py-2 px-2 font-medium text-right">Page</th>
                        <th className="py-2 px-2 font-medium text-right">Coverage</th>
                        <th className="py-2 pl-2 font-medium text-right">Rerank</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#34313B]/40 font-mono tabular-nums">
                      {activeTrace.finalRetrieved.map((rc) => {
                        const rrfRank = rc.rrfRank ?? rc.rank;
                        const delta = rrfRank - rc.rank;
                        return (
                          <tr key={rc.chunk.id}>
                            <td className="py-2 pr-2 text-[#F4F0F1]">{rc.rank}</td>
                            <td className="py-2 px-2 whitespace-nowrap">
                              <span className="text-[#7E7884]">#{rrfRank} → #{rc.rank}</span>
                              {delta !== 0 && (
                                <span
                                  className={`ml-1.5 ${
                                    delta > 0 ? 'text-[#7FA88C]' : 'text-[#C8A26A]'
                                  }`}
                                >
                                  ({delta > 0 ? `+${delta}` : delta})
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-[#C98F9D]">{rc.sourceId}</td>
                            <td className="py-2 px-2 font-sans text-[#A8A1AA] max-w-[220px] truncate">
                              {rc.chunk.section}
                            </td>
                            <td className="py-2 px-2 text-right text-[#A8A1AA]">p.{rc.chunk.pageNumber}</td>
                            <td className="py-2 px-2 text-right text-[#A8A1AA]">
                              {rc.rerankSignals
                                ? `${(rc.rerankSignals.tokenCoverage * 100).toFixed(0)}%`
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right text-[#F4F0F1]">
                              {fmtScore(rc.rerankScore)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </StageCard>

              {/* Stage 7: Final Selected Evidence */}
              <StageCard
                num={7}
                title="Final Selected Evidence Context"
                summary={`${activeTrace.finalRetrieved.length} passages passed to generation · Tier: ${activeTrace.evidenceTier}`}
                open={openStages[7]}
                onToggle={() => toggleStage(7)}
              >
                <p className="text-[12.5px] text-[#A8A1AA] mb-3 leading-relaxed">
                  Assessment: <span className="text-[#F4F0F1]">{activeTrace.retrievalAssessment.reason}</span>
                </p>
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {activeTrace.finalRetrieved.map((rc) => (
                    <div
                      key={rc.chunk.id}
                      className="p-3.5 rounded-lg bg-[#111116] border border-[#34313B]/80"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono mb-2">
                        <span className="text-[#F4F0F1]">
                          <span className="text-[#C98F9D]">{rc.sourceId}</span> · {rc.chunk.section}
                        </span>
                        <a
                          href={`/api/source-pdf#page=${rc.chunk.pdfPage}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#A8A1AA] hover:text-[#C98F9D] inline-flex items-center gap-1 tabular-nums"
                        >
                          p.{rc.chunk.pageNumber} (PDF #{rc.chunk.pdfPage})
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                      <p className="text-[12.5px] text-[#A8A1AA] leading-relaxed line-clamp-4">
                        {rc.chunk.text}
                      </p>
                    </div>
                  ))}
                </div>
              </StageCard>

              {/* Stage 8: Answer Grounding & Citation Mapping */}
              <StageCard
                num={8}
                title="Answer Grounding & Citation Verification"
                summary={`Status: ${activeTrace.citationVerification.status.replace(/_/g, ' ')} · ${activeTrace.citationVerification.supportedClaims}/${activeTrace.citationVerification.totalClaims} claims supported`}
                open={openStages[8]}
                onToggle={() => toggleStage(8)}
              >
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-[#111116] border border-[#34313B]/80 text-[13.5px]">
                    <MarkdownContent content={activeTrace.answer} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-mono tabular-nums text-[#A8A1AA]">
                    <span>Claims: {activeTrace.citationVerification.totalClaims}</span>
                    <span>Cited: {activeTrace.citationVerification.citedClaims}</span>
                    <span className="text-[#7FA88C]">
                      Supported: {activeTrace.citationVerification.supportedClaims}
                    </span>
                    <span className="text-[#C8A26A]">
                      Weak: {activeTrace.citationVerification.weaklySupportedCount}
                    </span>
                    <span className="text-[#C97878]">
                      Missing: {activeTrace.citationVerification.missingCitationCount}
                    </span>
                    {activeTrace.citationVerification.invalidCitationIds.length > 0 && (
                      <span className="text-[#C97878]">
                        Invalid IDs: {activeTrace.citationVerification.invalidCitationIds.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              </StageCard>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface StageCardProps {
  num: number;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const StageCard: React.FC<StageCardProps> = ({
  num,
  title,
  summary,
  open,
  onToggle,
  children,
}) => (
  <Panel className="overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#282833]/50 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        {open ? (
          <ChevronDown className="w-4 h-4 text-[#C98F9D] shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-[#7E7884] shrink-0" />
        )}
        <span className="text-[11px] font-mono tabular-nums text-[#7E7884] shrink-0">
          0{num}
        </span>
        <span className="text-[13.5px] font-semibold text-[#F4F0F1] truncate">{title}</span>
      </div>
      <span className="text-[11.5px] font-mono text-[#A8A1AA] truncate hidden sm:block max-w-[340px]">
        {summary}
      </span>
    </button>
    {open && (
      <div className="px-5 py-4 border-t border-[#34313B]/70 bg-[#17171F]/40">{children}</div>
    )}
  </Panel>
);

const CandidateTable: React.FC<{
  rows: Array<{
    rank: number;
    chunkId: string;
    section: string;
    page: number;
    scoreLabel: string;
    score: string;
  }>;
}> = ({ rows }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-[12px]">
      <thead>
        <tr className="border-b border-[#34313B]/70 text-left text-[10.5px] uppercase tracking-[0.06em] text-[#7E7884]">
          <th className="py-2 pr-2 font-medium">#</th>
          <th className="py-2 px-2 font-medium">Chunk ID</th>
          <th className="py-2 px-2 font-medium">Section</th>
          <th className="py-2 px-2 font-medium text-right">Page</th>
          <th className="py-2 pl-2 font-medium text-right">{rows[0]?.scoreLabel ?? 'Score'}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[#34313B]/40 font-mono tabular-nums">
        {rows.map((r) => (
          <tr key={`${r.rank}-${r.chunkId}`}>
            <td className="py-2 pr-2 text-[#7E7884]">{r.rank}</td>
            <td className="py-2 px-2 text-[#F4F0F1]">{r.chunkId}</td>
            <td className="py-2 px-2 font-sans text-[#A8A1AA] max-w-[280px] truncate">
              {r.section}
            </td>
            <td className="py-2 px-2 text-right text-[#A8A1AA]">p.{r.page}</td>
            <td className="py-2 pl-2 text-right text-[#C98F9D]">{r.score}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
