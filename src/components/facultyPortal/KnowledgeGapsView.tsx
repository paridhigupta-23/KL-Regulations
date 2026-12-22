import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { HelpCircle, Info } from 'lucide-react';
import type { KnowledgeGapRecord, KnowledgeGapStatus } from '../../types/platform';
import { apiJson } from '../../utils/api';
import {
  deriveGapTopic,
  formatGapReviewNote,
  type GapClassification,
  parseGapClassification,
} from '../../utils/platformHelpers';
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

type GapFilter = 'all' | KnowledgeGapStatus;

export const KnowledgeGapsView: React.FC = () => {
  const [gaps, setGaps] = useState<KnowledgeGapRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<GapFilter>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<KnowledgeGapStatus>('under_review');
  const [editClass, setEditClass] = useState<GapClassification>('unclassified');
  const [editNote, setEditNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadGaps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<{ gaps: KnowledgeGapRecord[] }>('/api/faculty/knowledge-gaps');
      setGaps(data.gaps ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load knowledge gaps.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGaps();
  }, [loadGaps]);

  const counts = useMemo(
    () => ({
      all: gaps.length,
      open: gaps.filter((g) => g.status === 'open').length,
      under_review: gaps.filter((g) => g.status === 'under_review').length,
      resolved: gaps.filter((g) => g.status === 'resolved').length,
    }),
    [gaps]
  );

  const filteredGaps = useMemo(
    () => (statusFilter === 'all' ? gaps : gaps.filter((g) => g.status === statusFilter)),
    [gaps, statusFilter]
  );

  const groupedByTopic = useMemo(() => {
    const map = new Map<string, KnowledgeGapRecord[]>();
    for (const g of filteredGaps) {
      const topic = deriveGapTopic(g.sampleQuestion);
      const list = map.get(topic) ?? [];
      list.push(g);
      map.set(topic, list);
    }
    return Array.from(map.entries()).sort(
      (a, b) =>
        b[1].reduce((s, x) => s + x.frequency, 0) - a[1].reduce((s, x) => s + x.frequency, 0)
    );
  }, [filteredGaps]);

  const openEditor = (gap: KnowledgeGapRecord) => {
    const parsed = parseGapClassification(gap.reviewNote);
    setEditingId(gap.id);
    setEditStatus(gap.status);
    setEditClass(parsed.classification);
    setEditNote(parsed.noteBody);
  };

  const handleSave = async (id: string) => {
    setSaving(true);
    setError(null);
    try {
      const formattedNote = formatGapReviewNote(editClass, editNote);
      const res = await apiJson<{ gap: KnowledgeGapRecord }>(`/api/faculty/knowledge-gaps/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editStatus,
          reviewNote: formattedNote,
        }),
      });
      setGaps((prev) => prev.map((g) => (g.id === id ? res.gap : g)));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update knowledge gap.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#34313B]">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#F4F0F1]">
            Knowledge Gaps
          </h1>
          <p className="text-[13.5px] text-[#A8A1AA] mt-1">
            Recurring unanswered or low-evidence queries grouped by topic for faculty classification.
          </p>
        </div>
        <SegmentedTabs<GapFilter>
          ariaLabel="Filter gaps by status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'All', count: counts.all },
            { value: 'open', label: 'Open', count: counts.open },
            { value: 'under_review', label: 'Under Review', count: counts.under_review },
            { value: 'resolved', label: 'Resolved', count: counts.resolved },
          ]}
        />
      </div>

      {/* Policy note */}
      <div className="px-4 py-3 rounded-lg bg-[#17171F] border border-[#34313B] flex items-start gap-2.5 text-[12.5px] text-[#A8A1AA]">
        <Info className="w-4 h-4 text-[#C98F9D] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          Classifying a topic as <span className="text-[#F4F0F1]">Out of Source</span> or{' '}
          <span className="text-[#F4F0F1]">Retrieval Weakness</span> never adds facts automatically to the assistant. Official answers remain locked to{' '}
          <span className="font-mono text-[#F4F0F1]">KLH_Document.pdf</span>.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadGaps} />}

      {loading ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
        </div>
      ) : groupedByTopic.length === 0 ? (
        <Panel className="p-10 text-center">
          <HelpCircle className="w-6 h-6 text-[#7E7884] mx-auto mb-2" aria-hidden="true" />
          <p className="text-[14px] font-medium text-[#F4F0F1]">No knowledge gaps in this filter</p>
          <p className="text-[13px] text-[#A8A1AA] mt-1">
            When the assistant refuses an unsupported query, it is automatically logged here for triage.
          </p>
        </Panel>
      ) : (
        <div className="space-y-4">
          {groupedByTopic.map(([topic, records]) => {
            const totalFreq = records.reduce((s, r) => s + r.frequency, 0);
            return (
              <Panel key={topic} className="overflow-hidden">
                <div className="px-5 py-3 border-b border-[#34313B] flex items-center justify-between gap-3 bg-[#17171F]/60">
                  <h2 className="text-[13.5px] font-semibold text-[#F4F0F1]">{topic}</h2>
                  <span className="text-[11.5px] font-mono tabular-nums text-[#A8A1AA]">
                    {records.length} {records.length === 1 ? 'query' : 'queries'} · {totalFreq} hits
                  </span>
                </div>
                <div className="divide-y divide-[#34313B]/50">
                  {records.map((gap) => {
                    const parsed = parseGapClassification(gap.reviewNote);
                    const editing = editingId === gap.id;
                    return (
                      <div key={gap.id} className="p-5 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-medium text-[#F4F0F1] leading-snug">
                              {gap.sampleQuestion}
                            </p>
                            <p className="text-[12px] text-[#7E7884] mt-1">
                              Reason: {gap.refusalReason}
                              {gap.relatedPages.length > 0 &&
                                ` · Related pages: p.${gap.relatedPages.join(', ')}`}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[12px] font-mono tabular-nums text-[#A8A1AA]">
                              ×{gap.frequency}
                            </span>
                            <StatusLabel
                              tone={
                                gap.status === 'resolved'
                                  ? 'ok'
                                  : gap.status === 'under_review'
                                  ? 'warn'
                                  : 'accent'
                              }
                            >
                              {gap.status.replace(/_/g, ' ')}
                            </StatusLabel>
                            <button
                              type="button"
                              onClick={() => (editing ? setEditingId(null) : openEditor(gap))}
                              className="text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] cursor-pointer"
                            >
                              {editing ? 'Cancel' : 'Classify'}
                            </button>
                          </div>
                        </div>

                        {(parsed.classification !== 'unclassified' || parsed.noteBody) && (
                          <div className="text-[12px] text-[#A8A1AA] flex flex-wrap items-center gap-x-2 gap-y-1">
                            {parsed.classification !== 'unclassified' && (
                              <span
                                className={`font-medium ${
                                  parsed.classification === 'out_of_source'
                                    ? 'text-[#C8A26A]'
                                    : 'text-[#C97878]'
                                }`}
                              >
                                {parsed.classification === 'out_of_source'
                                  ? 'Out of Source'
                                  : 'Retrieval Weakness'}
                              </span>
                            )}
                            {parsed.noteBody && <span>· {parsed.noteBody}</span>}
                          </div>
                        )}

                        {editing && (
                          <div className="p-4 rounded-lg bg-[#17171F] border border-[#34313B] space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11.5px] font-medium text-[#A8A1AA] mb-1">
                                  Classification
                                </label>
                                <Select
                                  value={editClass}
                                  onChange={(e) => setEditClass(e.target.value as GapClassification)}
                                  className="w-full"
                                >
                                  <option value="unclassified">Unclassified</option>
                                  <option value="out_of_source">Out of Source (not in PDF)</option>
                                  <option value="retrieval_weakness">
                                    Retrieval Weakness (in PDF, missed)
                                  </option>
                                </Select>
                              </div>
                              <div>
                                <label className="block text-[11.5px] font-medium text-[#A8A1AA] mb-1">
                                  Review Status
                                </label>
                                <Select
                                  value={editStatus}
                                  onChange={(e) => setEditStatus(e.target.value as KnowledgeGapStatus)}
                                  className="w-full"
                                >
                                  <option value="open">Open</option>
                                  <option value="under_review">Under Review</option>
                                  <option value="resolved">Resolved</option>
                                </Select>
                              </div>
                            </div>
                            <div>
                              <label className="block text-[11.5px] font-medium text-[#A8A1AA] mb-1">
                                Faculty Triage Note
                              </label>
                              <Textarea
                                rows={2}
                                value={editNote}
                                onChange={(e) => setEditNote(e.target.value)}
                                placeholder="Document whether the rule is missing from KLH_Document.pdf or needs retrieval tuning..."
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setEditingId(null)}
                              >
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={saving}
                                onClick={() => handleSave(gap.id)}
                              >
                                {saving ? 'Saving...' : 'Save Classification'}
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
};
