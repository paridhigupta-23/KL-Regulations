import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Download,
  ExternalLink,
  MessageSquare,
  Search,
  Trash2,
} from 'lucide-react';
import type { SavedAnswerRecord } from '../../types/platform';
import { downloadTextFile, formatAnswerExportMarkdown } from '../../utils/exportReport';
import { MarkdownContent } from '../MarkdownContent';
import { Button, ConfirmDialog, EmptyState, Input, Select } from '../ui/Primitives';

interface SavedAnswersViewProps {
  items: SavedAnswerRecord[];
  onDelete: (id: string) => void;
  onAskFollowUp: (question: string) => void;
  onGoToChat: () => void;
}

export const SavedAnswersView: React.FC<SavedAnswersViewProps> = ({
  items,
  onDelete,
  onAskFollowUp,
  onGoToChat,
}) => {
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState<SavedAnswerRecord | null>(null);

  const availableSections = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      for (const c of item.citations) {
        if (c.section) set.add(c.section);
      }
    }
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (
        sectionFilter !== 'all' &&
        !item.citations.some((c) => c.section === sectionFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.citations.some((c) => c.section.toLowerCase().includes(q))
      );
    });
  }, [items, search, sectionFilter]);

  return (
    <div className="w-full max-w-[1000px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-10 space-y-8">
      <header className="pb-6 border-b border-[#34313B] flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-[12px] font-medium text-[#C98F9D]">
            Saved Answers · Private Study Reference
          </p>
          <h1 className="text-[clamp(1.75rem,3vw,2.3rem)] font-semibold tracking-[-0.025em] text-[#F4F0F1]">
            Your saved answers
          </h1>
          <p className="text-[14.5px] text-[#A8A1AA] max-w-[62ch]">
            Every saved answer preserves its original citations and direct links to the referenced
            KLH_Document.pdf pages.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={onGoToChat}>
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ask another question</span>
        </Button>
      </header>

      {items.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-[460px]">
            <Search
              className="w-4 h-4 text-[#7E7884] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="saved-search" className="sr-only">
              Search saved answers
            </label>
            <Input
              id="saved-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions, answers, or cited sections…"
              className="pl-9"
            />
          </div>

          {availableSections.length > 0 && (
            <>
              <label htmlFor="saved-section-filter" className="sr-only">
                Filter by cited section
              </label>
              <Select
                id="saved-section-filter"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
              >
                <option value="all">All cited sections</option>
                {availableSections.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </Select>
            </>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="w-6 h-6" />}
          title="No saved answers yet"
          description="Use the Save answer button in Ask KLH AI to bookmark verified regulations and citations for quick reference."
          action={
            <Button variant="primary" size="sm" onClick={onGoToChat}>
              Open Ask KLH AI
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title="No matches found"
          description="Adjust your search term or section filter."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setSectionFilter('all');
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="p-6 bg-[#20202A] border border-[#34313B] rounded-xl space-y-4"
            >
              <header className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#34313B]/70">
                <div className="min-w-0 space-y-1">
                  <p className="text-[11.5px] font-mono text-[#7E7884] tabular-nums">
                    Saved {new Date(item.createdAt).toLocaleString()}
                  </p>
                  <h2 className="text-[16.5px] font-semibold text-[#F4F0F1] leading-snug">
                    {item.question}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `klh-saved-${item.id.slice(0, 8)}.md`,
                        formatAnswerExportMarkdown(item.question, item.answer, item.citations)
                      )
                    }
                    aria-label="Export saved answer as Markdown"
                    className="h-8 px-2.5 rounded-lg text-[12px] text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#282833] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAskFollowUp(`Follow-up on: ${item.question}`)}
                    className="h-8 px-2.5 rounded-lg text-[12px] text-[#C98F9D] hover:bg-[#282833] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ask follow-up</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`Remove saved answer: ${item.question}`}
                    className="w-8 h-8 rounded-lg text-[#7E7884] hover:text-[#C97878] hover:bg-[#282833] inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </header>

              <MarkdownContent content={item.answer} compact />

              {item.citations.length > 0 && (
                <div className="pt-3 border-t border-[#34313B]/70 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
                  <span className="text-[#7E7884] font-medium">Cited pages:</span>
                  {item.citations.map((c) => (
                    <a
                      key={c.chunkId}
                      href={`/api/source-pdf#page=${c.pdfPage}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1"
                    >
                      <span>
                        {c.sourceId} · {c.section} (p.{c.pageNumber})
                      </span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove saved answer?"
        description="This removes the bookmark from your Saved Answers library. Your original conversation history will not be affected."
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDelete(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
