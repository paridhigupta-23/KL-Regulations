import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { CitationReviewNote, RetrievalTraceRecord } from '../../types/platform';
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

interface AnswerAuditViewProps {
  initialTraceId?: string | null;
  onClearInitial?: () => void;
  onOpenInspector?: (traceId: string) => void;
}

const CLAIM_TONE = {
  supported: 'ok' as const,
  weak_support: 'warn' as const,
  missing_citation: 'err' as const,
  invalid_citation: 'err' as const,
};

const HUMAN_FLAG_OPTIONS: Array<{ value: CitationReviewNote['flagStatus']; label: string }> = [
  { value: 'verified', label: 'Verified Accurate' },
  { value: 'needs_review', label: 'Needs Review' },
  { value: 'missing_citation', label: 'Missing Citation' },
  { value: 'invalid_citation', label: 'Invalid Citation' },
  { value: 'insufficient_evidence', label: 'Insufficient Evidence' },
];

export const AnswerAuditView: React.FC<AnswerAuditViewProps> = ({
  initialTraceId,
  onClearInitial,
  onOpenInspector,
}) => {
  const [traces, setTraces] = useState<RetrievalTraceRecord[]>([]);
  const [reviews, setReviews] = useState<CitationReviewNote[]>([]);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newQuestion, setNewQuestion] = useState('');
  const [running, setRunning] = useState(false);

  // Per-claim human review composer state
  const [activeClaimIdx, setActiveClaimIdx] = useState<number | null>(null);
  const [flagStatus, setFlagStatus] = useState<CitationReviewNote['flagStatus']>('verified');
  const [noteText, setNoteText] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const loadAudits = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<{ traces: RetrievalTraceRecord[]; reviews: CitationReviewNote[] }>(
        '/api/faculty/citations/audits'
      );
      setTraces(data.traces ?? []);
      setReviews(data.reviews ?? []);
      if (initialTraceId) {
        setSelectedTraceId(initialTraceId);
        onClearInitial?.();
      } else if (!selectedTraceId && data.traces?.length > 0) {
        setSelectedTraceId(data.traces[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load citation audits.');
    } finally {
      setLoading(false);
    }
  }, [initialTraceId, onClearInitial, selectedTraceId]);

  useEffect(() => {
    void loadAudits();
  }, [loadAudits]);

  const activeTrace = traces.find((t) => t.id === selectedTraceId) ?? null;

  const handleRunLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newQuestion.trim().length < 2) return;
    setRunning(true);
    setError(null);
    try {
      const res = await apiJson<{ trace: RetrievalTraceRecord }>('/api/faculty/trace/run', {
        method: 'POST',
        body: JSON.stringify({ question: newQuestion.trim(), topK: 8, enableRerank: true }),
      });
      setTraces((prev) => [res.trace, ...prev.filter((t) => t.id !== res.trace.id)]);
      setSelectedTraceId(res.trace.id);
      setNewQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live audit run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveHumanReview = async (claimIndex: number, claimText: string) => {
    if (!activeTrace) return;
    setSavingReview(true);
    setReviewError(null);
    try {
      const res = await apiJson<{ review: CitationReviewNote }>('/api/faculty/citations/reviews', {
        method: 'POST',
        body: JSON.stringify({
          traceId: activeTrace.id,
          claimIndex,
          claimText: claimText.slice(0, 990),
          flagStatus,
          note: noteText.trim(),
        }),
      });
      setReviews((prev) => [res.review, ...prev]);
      setActiveClaimIdx(null);
      setNoteText('');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Failed to save human review.');
    } finally {
      setSavingReview(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!activeTrace) return;
    const traceReviews = reviews.filter((r) => r.traceId === activeTrace.id);
    const lines = [
      `# Citation & Answer Audit — ${activeTrace.id}`,
      '',
      `**Question:** ${activeTrace.question}`,
      `**Model:** ${activeTrace.model} | **Evidence Tier:** ${activeTrace.evidenceTier}`,
      `**Automated Verification:** ${activeTrace.citationVerification.status} (${activeTrace.citationVerification.supportedClaims}/${activeTrace.citationVerification.totalClaims} claims supported)`,
      '',
      '## Answer',
      activeTrace.answer,
      '',
      '## Claim Breakdown',
      ...activeTrace.citationVerification.claims.map((c, idx) => {
        const human = traceReviews.find((r) => r.claimIndex === idx);
        return [
          `### Claim ${idx + 1}`,
          `- **Text:** ${c.claimText}`,
          `- **Automated Check:** ${c.status} (overlap ${(c.overlapScore * 100).toFixed(0)}%) | Cited: ${c.citedSourceIds.join(', ') || 'None'}`,
          human
            ? `- **Human Verification:** ${human.flagStatus} by ${human.reviewedBy}${human.note ? ` — "${human.note}"` : ''}`
            : `- **Human Verification:** Not yet reviewed`,
          '',
        ].join('\n');
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `citation-audit-${activeTrace.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const traceReviews = activeTrace ? reviews.filter((r) => r.traceId === activeTrace.id) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#34313B]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            Answer & Citation Audit
          </h1>
          <p className="text-[13.5px] text-[#A8A1AA] mt-1">
            Inspect claim-level grounding and record persistent human reviews alongside automated citation checks.
          </p>
        </div>
        {activeTrace && (
          <div className="flex items-center gap-2 shrink-0">
            {onOpenInspector && (
              <Button size="sm" variant="secondary" onClick={() => onOpenInspector(activeTrace.id)}>
                View Trace
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={handleExportMarkdown}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Markdown
            </Button>
          </div>
        )}
      </div>

      {/* Live audit runner */}
      <Panel className="p-4">
        <form onSubmit={handleRunLive} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
            placeholder="Run a fresh question live for claim-by-claim citation auditing..."
            className="flex-1 h-10 px-3.5 rounded-lg bg-[#111116] border border-[#34313B] text-[13.5px] text-[#F4F0F1] placeholder:text-[#7E7884] focus:border-[#C98F9D] focus:outline-none"
          />
          <Button type="submit" variant="primary" size="md" disabled={running || newQuestion.trim().length < 2}>
            {running ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Auditing...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Run Live Audit
              </>
            )}
          </Button>
        </form>
      </Panel>

      {error && <ErrorBanner message={error} onRetry={loadAudits} />}

      {loading && traces.length === 0 ? (
        <SkeletonBlock className="h-72" />
      ) : traces.length === 0 ? (
        <Panel className="p-10 text-center text-[13.5px] text-[#A8A1AA]">
          No captured answers available to audit yet. Run a live question above to begin claim verification.
        </Panel>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Trace list */}
          <Panel className="xl:col-span-3 overflow-hidden">
            <div className="px-4 py-3 border-b border-[#34313B] flex items-center justify-between">
              <h2 className="text-[12.5px] font-semibold text-[#F4F0F1]">Answers to Audit</h2>
              <span className="text-[11px] font-mono tabular-nums text-[#7E7884]">{traces.length}</span>
            </div>
            <ul className="divide-y divide-[#34313B]/50 max-h-[680px] overflow-y-auto">
              {traces.map((t) => {
                const selected = t.id === activeTrace?.id;
                const revCount = reviews.filter((r) => r.traceId === t.id).length;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTraceId(t.id);
                        setActiveClaimIdx(null);
                      }}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        selected ? 'bg-[#282833]' : 'hover:bg-[#20202A]'
                      }`}
                    >
                      <p className="text-[12.5px] text-[#F4F0F1] line-clamp-2 leading-snug">
                        {t.question}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                        <span
                          className={
                            t.citationVerification.status === 'verified'
                              ? 'text-[#7FA88C]'
                              : t.citationVerification.status === 'partial'
                              ? 'text-[#C8A26A]'
                              : 'text-[#C97878]'
                          }
                        >
                          {t.citationVerification.status.replace(/_/g, ' ')}
                        </span>
                        <span className="text-[#7E7884]">
                          {revCount > 0 ? `${revCount} reviewed` : 'unreviewed'}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          {/* Active answer & claim audit */}
          {activeTrace && (
            <div className="xl:col-span-9 space-y-4">
              <Panel className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3 pb-3 border-b border-[#34313B]/70">
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono text-[#7E7884] mb-1">
                      {activeTrace.id} · Automated verification vs Human verification
                    </p>
                    <h2 className="text-[15px] font-semibold text-[#F4F0F1]">
                      {activeTrace.question}
                    </h2>
                  </div>
                  <StatusLabel
                    tone={
                      activeTrace.citationVerification.status === 'verified'
                        ? 'ok'
                        : activeTrace.citationVerification.status === 'partial'
                        ? 'warn'
                        : 'err'
                    }
                  >
                    {activeTrace.citationVerification.status === 'verified' ? (
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Auto: {activeTrace.citationVerification.status.replace(/_/g, ' ')}
                  </StatusLabel>
                </div>

                <div className="text-[13.5px] leading-relaxed">
                  <MarkdownContent content={activeTrace.answer} />
                </div>

                {activeTrace.citations.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-[#34313B]/70">
                    <p className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884] mb-2">
                      Cited Passages ({activeTrace.citations.length})
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {activeTrace.citations.map((cit) => (
                        <div
                          key={`${cit.sourceId}-${cit.chunkId}`}
                          className="p-3 rounded-lg bg-[#111116] border border-[#34313B]/80 text-[12px]"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono mb-1">
                            <span className="text-[#C98F9D]">
                              {cit.sourceId} · {cit.chunkId}
                            </span>
                            <a
                              href={`/api/source-pdf#page=${cit.pdfPage}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[#A8A1AA] hover:text-[#C98F9D] inline-flex items-center gap-1 tabular-nums"
                            >
                              p.{cit.pageNumber}
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          </div>
                          <p className="text-[#F4F0F1] font-medium truncate">{cit.section}</p>
                          <p className="text-[#A8A1AA] line-clamp-2 mt-1 leading-relaxed">
                            {cit.excerpt}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>

              {/* Claim-level table */}
              <Panel className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#34313B] flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-[#F4F0F1]">
                    Claim-Level Audit ({activeTrace.citationVerification.claims.length})
                  </h3>
                  <div className="flex items-center gap-4 text-[11.5px] font-mono tabular-nums text-[#7E7884]">
                    <span>Supported: {activeTrace.citationVerification.supportedClaims}</span>
                    <span>Weak: {activeTrace.citationVerification.weaklySupportedCount}</span>
                    <span>Missing: {activeTrace.citationVerification.missingCitationCount}</span>
                  </div>
                </div>

                {activeTrace.citationVerification.claims.length === 0 ? (
                  <p className="p-6 text-[13px] text-[#A8A1AA]">
                    No individual factual claims were extracted for this response (for example, an out-of-scope refusal).
                  </p>
                ) : (
                  <div className="divide-y divide-[#34313B]/60">
                    {activeTrace.citationVerification.claims.map((claim, idx) => {
                      const humanNotes = traceReviews.filter((r) => r.claimIndex === idx);
                      const latestHuman = humanNotes[0];
                      const editing = activeClaimIdx === idx;
                      return (
                        <div key={idx} className="p-5 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <p className="text-[13.5px] text-[#F4F0F1] leading-relaxed max-w-[70ch]">
                              <span className="font-mono text-[11px] text-[#7E7884] mr-2">
                                C{idx + 1}
                              </span>
                              {claim.claimText}
                            </p>
                            <div className="flex items-center gap-3 shrink-0">
                              <StatusLabel tone={CLAIM_TONE[claim.status]}>
                                Auto: {claim.status.replace(/_/g, ' ')}
                              </StatusLabel>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editing) {
                                    setActiveClaimIdx(null);
                                  } else {
                                    setActiveClaimIdx(idx);
                                    setFlagStatus(latestHuman?.flagStatus ?? 'verified');
                                    setNoteText(latestHuman?.note ?? '');
                                    setReviewError(null);
                                  }
                                }}
                                className="text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer whitespace-nowrap"
                              >
                                {editing ? 'Cancel' : latestHuman ? 'Update review' : 'Add human review'}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-mono tabular-nums text-[#7E7884]">
                            <span>Overlap: {(claim.overlapScore * 100).toFixed(0)}%</span>
                            <span>
                              Cited: {claim.citedSourceIds.length > 0 ? claim.citedSourceIds.join(', ') : 'None'}
                            </span>
                            {claim.invalidSourceIds.length > 0 && (
                              <span className="text-[#C97878]">
                                Invalid: {claim.invalidSourceIds.join(', ')}
                              </span>
                            )}
                          </div>

                          {latestHuman && (
                            <div className="px-3.5 py-2.5 rounded-lg bg-[#17171F] border border-[#34313B]/80 flex flex-wrap items-start justify-between gap-2 text-[12px]">
                              <div className="min-w-0">
                                <span className="inline-flex items-center gap-1.5 font-medium text-[#F4F0F1]">
                                  <CheckCircle2
                                    className={`w-3.5 h-3.5 ${
                                      latestHuman.flagStatus === 'verified'
                                        ? 'text-[#7FA88C]'
                                        : 'text-[#C8A26A]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  Human Verification: {latestHuman.flagStatus.replace(/_/g, ' ')}
                                </span>
                                {latestHuman.note && (
                                  <p className="text-[#A8A1AA] mt-1">{latestHuman.note}</p>
                                )}
                              </div>
                              <span className="text-[11px] font-mono text-[#7E7884] shrink-0">
                                {latestHuman.reviewedBy}
                              </span>
                            </div>
                          )}

                          {editing && (
                            <div className="p-4 rounded-lg bg-[#17171F] border border-[#34313B] space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11.5px] font-medium text-[#A8A1AA] mb-1">
                                    Human Verification Status
                                  </label>
                                  <Select
                                    value={flagStatus}
                                    onChange={(e) =>
                                      setFlagStatus(e.target.value as CitationReviewNote['flagStatus'])
                                    }
                                    className="w-full"
                                  >
                                    {HUMAN_FLAG_OPTIONS.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </Select>
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-medium text-[#A8A1AA] mb-1">
                                  Reviewer Note (persisted to audit log)
                                </label>
                                <Textarea
                                  rows={2}
                                  value={noteText}
                                  onChange={(e) => setNoteText(e.target.value)}
                                  placeholder="Note whether the PDF excerpt fully supports this claim or misses a condition..."
                                />
                              </div>
                              {reviewError && <ErrorBanner message={reviewError} />}
                              <div className="flex justify-end gap-2">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => setActiveClaimIdx(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={savingReview}
                                  onClick={() => handleSaveHumanReview(idx, claim.claimText)}
                                >
                                  {savingReview ? 'Saving...' : 'Save Review'}
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
