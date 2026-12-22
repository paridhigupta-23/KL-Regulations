import React, { useCallback, useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import type {
  AuditLogEntry,
  FacultyOverviewPayload,
  FeedbackRecord,
} from '../../types/platform';
import { apiJson } from '../../utils/api';
import {
  Button,
  ErrorBanner,
  Panel,
  SegmentedTabs,
  Select,
  SkeletonBlock,
  StatusLabel,
  Textarea,
} from '../ui/Primitives';

interface SystemActivityViewProps {
  overview: FacultyOverviewPayload | null;
}

type ActivityTab = 'audit' | 'feedback' | 'pipeline';

interface FeedbackPayload {
  summary: {
    total: number;
    helpful: number;
    unclear: number;
    incorrect_citation: number;
    did_not_address: number;
    other: number;
    unreviewed: number;
  };
  items: FeedbackRecord[];
}

export const SystemActivityView: React.FC<SystemActivityViewProps> = ({ overview }) => {
  const [tab, setTab] = useState<ActivityTab>('audit');

  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<FeedbackPayload | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [editingFbId, setEditingFbId] = useState<string | null>(null);
  const [fbStatus, setFbStatus] = useState<FeedbackRecord['status']>('reviewed');
  const [fbNote, setFbNote] = useState('');
  const [savingFb, setSavingFb] = useState(false);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await apiJson<{ entries: AuditLogEntry[] }>('/api/faculty/audit-log');
      setAuditEntries(res.entries ?? []);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to load audit log.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const loadFeedback = useCallback(async () => {
    setFeedbackLoading(true);
    setFeedbackError(null);
    try {
      const res = await apiJson<FeedbackPayload>('/api/faculty/feedback');
      setFeedback(res);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Unable to load anonymized feedback.');
    } finally {
      setFeedbackLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  useEffect(() => {
    if (tab === 'feedback' && !feedback && !feedbackLoading) {
      void loadFeedback();
    }
  }, [tab, feedback, feedbackLoading, loadFeedback]);

  const handleUpdateFeedback = async (id: string) => {
    setSavingFb(true);
    setFeedbackError(null);
    try {
      const res = await apiJson<{ item: FeedbackRecord }>(`/api/faculty/feedback/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: fbStatus, facultyNote: fbNote.trim() }),
      });
      setFeedback((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((f) => (f.id === id ? res.item : f)),
            }
          : prev
      );
      setEditingFbId(null);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to update feedback status.');
    } finally {
      setSavingFb(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#34313B]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            System Activity
          </h1>
          <p className="text-[13.5px] text-[#A8A1AA] mt-1">
            Faculty audit trail, anonymized student answer feedback, and active RAG pipeline specification.
          </p>
        </div>
        <SegmentedTabs<ActivityTab>
          ariaLabel="System activity sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'audit', label: 'Audit Log', count: auditEntries.length || undefined },
            {
              value: 'feedback',
              label: 'Anonymous Feedback',
              count: overview?.counts.unreviewedFeedbackCount || undefined,
            },
            { value: 'pipeline', label: 'Pipeline Spec' },
          ]}
        />
      </div>

      {tab === 'audit' && (
        <>
          {auditError && <ErrorBanner message={auditError} onRetry={loadAudit} />}
          <Panel className="overflow-hidden">
            {auditLoading ? (
              <div className="p-4 space-y-2">
                <SkeletonBlock className="h-12" />
                <SkeletonBlock className="h-12" />
              </div>
            ) : auditEntries.length === 0 ? (
              <p className="p-8 text-center text-[13px] text-[#A8A1AA]">
                No audit events logged yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#34313B] text-left text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                      <th className="py-2.5 pl-5 pr-3 font-medium">Timestamp</th>
                      <th className="py-2.5 px-3 font-medium">Action</th>
                      <th className="py-2.5 px-3 font-medium">Actor</th>
                      <th className="py-2.5 pl-3 pr-5 font-medium">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#34313B]/50">
                    {auditEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 pl-5 pr-3 font-mono tabular-nums text-[11.5px] text-[#7E7884] whitespace-nowrap">
                          {new Date(entry.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#F4F0F1] whitespace-nowrap">
                          {entry.action}
                        </td>
                        <td className="py-2.5 px-3 text-[#A8A1AA] whitespace-nowrap">
                          {entry.actorEmail}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 font-mono text-[11.5px] text-[#7E7884] truncate max-w-[240px]">
                          {entry.target ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}

      {tab === 'feedback' && (
        <div className="space-y-4">
          <div className="px-4 py-3 rounded-lg bg-[#17171F] border border-[#34313B] flex items-center gap-2.5 text-[12.5px] text-[#A8A1AA]">
            <Lock className="w-4 h-4 text-[#C98F9D] shrink-0" aria-hidden="true" />
            <span>
              Student identities, emails, and private chat histories are stripped before feedback is stored.
            </span>
          </div>

          {feedbackError && <ErrorBanner message={feedbackError} onRetry={loadFeedback} />}

          {feedbackLoading ? (
            <SkeletonBlock className="h-44" />
          ) : !feedback ? null : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  { label: 'Total', value: feedback.summary.total },
                  { label: 'Helpful', value: feedback.summary.helpful },
                  { label: 'Unclear', value: feedback.summary.unclear },
                  { label: 'Wrong Citation', value: feedback.summary.incorrect_citation },
                  { label: 'Did Not Address', value: feedback.summary.did_not_address },
                ].map((stat) => (
                  <Panel key={stat.label} className="p-3.5">
                    <p className="text-[11px] uppercase tracking-[0.06em] text-[#7E7884]">
                      {stat.label}
                    </p>
                    <p className="mt-1.5 text-[22px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
                      {stat.value}
                    </p>
                  </Panel>
                ))}
              </div>

              <Panel className="overflow-hidden">
                {feedback.items.length === 0 ? (
                  <p className="p-8 text-center text-[13px] text-[#A8A1AA]">
                    No anonymized feedback submissions yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#34313B]/50">
                    {feedback.items.map((item) => {
                      const editing = editingFbId === item.id;
                      return (
                        <div key={item.id} className="p-5 space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-medium text-[#F4F0F1]">
                                {item.questionSnippet}
                              </p>
                              {item.comment && (
                                <p className="text-[13px] text-[#A8A1AA] mt-1 leading-relaxed">
                                  “{item.comment}”
                                </p>
                              )}
                              <p className="text-[11.5px] font-mono text-[#7E7884] mt-1.5">
                                {item.type.replace(/_/g, ' ')}
                                {item.citedPages.length > 0
                                  ? ` · Cited p.${item.citedPages.join(', ')}`
                                  : ''}
                                {' · '}
                                {new Date(item.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <StatusLabel
                                tone={
                                  item.status === 'resolved'
                                    ? 'ok'
                                    : item.status === 'reviewed'
                                    ? 'muted'
                                    : 'warn'
                                }
                              >
                                {item.status}
                              </StatusLabel>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editing) {
                                    setEditingFbId(null);
                                  } else {
                                    setEditingFbId(item.id);
                                    setFbStatus(item.status === 'new' ? 'reviewed' : item.status);
                                    setFbNote(item.facultyNote ?? '');
                                  }
                                }}
                                className="text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer"
                              >
                                {editing ? 'Cancel' : 'Update'}
                              </button>
                            </div>
                          </div>

                          {item.facultyNote && !editing && (
                            <p className="text-[12px] text-[#A8A1AA]">
                              Faculty note: {item.facultyNote}
                            </p>
                          )}

                          {editing && (
                            <div className="p-4 rounded-lg bg-[#17171F] border border-[#34313B] space-y-3">
                              <Select
                                value={fbStatus}
                                onChange={(e) => setFbStatus(e.target.value as FeedbackRecord['status'])}
                                className="w-full sm:w-56"
                              >
                                <option value="new">New</option>
                                <option value="reviewed">Reviewed</option>
                                <option value="resolved">Resolved</option>
                              </Select>
                              <Textarea
                                rows={2}
                                value={fbNote}
                                onChange={(e) => setFbNote(e.target.value)}
                                placeholder="Internal QA note (no personal data)..."
                              />
                              <div className="flex justify-end gap-2">
                                <Button size="sm" variant="secondary" onClick={() => setEditingFbId(null)}>
                                  Cancel
                                </Button>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={savingFb}
                                  onClick={() => handleUpdateFeedback(item.id)}
                                >
                                  {savingFb ? 'Saving...' : 'Save'}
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
            </>
          )}
        </div>
      )}

      {tab === 'pipeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel className="p-5">
            <h2 className="text-[14px] font-semibold text-[#F4F0F1] mb-3">
              Retrieval & Generation Configuration
            </h2>
            <dl className="divide-y divide-[#34313B]/60 text-[12.5px]">
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#A8A1AA]">Authorised Document</dt>
                <dd className="font-mono text-[#F4F0F1]">
                  {overview?.system.sourceDocument ?? 'KLH_Document.pdf'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#A8A1AA]">Embedding Model</dt>
                <dd className="font-mono text-[#F4F0F1]">
                  {overview?.system.embeddingModel ?? 'Unavailable'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#A8A1AA]">Generation Model</dt>
                <dd className="font-mono text-[#F4F0F1]">
                  {overview?.system.generationModel ?? 'Unavailable'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#A8A1AA]">Retrieval Strategy</dt>
                <dd className="text-[#F4F0F1]">Dense + BM25 + RRF + Reranker</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#A8A1AA]">Streaming Support</dt>
                <dd className="text-[#C8A26A]">Not enabled (/api/ask returns JSON)</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <dt className="text-[#A8A1AA]">Vector Store</dt>
                <dd className="font-mono text-[#F4F0F1]">data/vector_store.json</dd>
              </div>
            </dl>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <ShieldCheck className="w-4 h-4 text-[#7FA88C]" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-[#F4F0F1]">
                Security & Privacy Boundaries
              </h2>
            </div>
            <ul className="space-y-2.5 text-[13px] text-[#A8A1AA] leading-relaxed">
              <li>
                Role-based access control enforces <span className="font-mono text-[#F4F0F1]">requireRole(&apos;faculty&apos;)</span> on all monitoring, audit, trace, and evaluation API routes.
              </li>
              <li>
                Session tokens are HMAC-SHA256 signed and held in client JS memory only — never written to localStorage.
              </li>
              <li>
                Private student conversations and saved answers remain isolated per user ID and are never surfaced inside the faculty console.
              </li>
              <li>
                Authentication mode: <span className="text-[#F4F0F1]">Development / Demo Auth</span> (Institutional OIDC/SAML SSO not configured). Secrets, passcodes, and API keys are never exposed in UI responses.
              </li>
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
};
