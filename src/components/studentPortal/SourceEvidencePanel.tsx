import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldAlert,
  Table2,
  X,
} from 'lucide-react';
import type { RagResponse, VerifiedCitation } from '../../types/rag';
import { MarkdownContent } from '../MarkdownContent';
import { SegmentedTabs, StatusLabel } from '../ui/Primitives';

interface SourceEvidencePanelProps {
  rag: RagResponse | null;
  activeSourceId: string | null;
  onSelectSource: (sourceId: string) => void;
  onClose?: () => void;
}

function stripHeader(text: string): string {
  return text.replace(/^\[Section:[^\]]+\]\n?/, '').trim();
}

export const SourceEvidencePanel: React.FC<SourceEvidencePanelProps> = ({
  rag,
  activeSourceId,
  onSelectSource,
  onClose,
}) => {
  const [tab, setTab] = useState<'cited' | 'retrieved'>('cited');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!rag) {
    return (
      <aside
        aria-label="Source evidence"
        className="h-full bg-[#17171F] border-l border-[#34313B] flex flex-col p-6"
      >
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#34313B]">
          <h2 className="text-[14px] font-semibold text-[#F4F0F1]">Source Evidence</h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close source evidence panel"
              className="w-8 h-8 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-12">
          <BookOpen className="w-6 h-6 text-[#7E7884] mb-3" aria-hidden="true" />
          <p className="text-[14px] font-medium text-[#F4F0F1]">Select a citation to inspect</p>
          <p className="mt-1.5 text-[13px] text-[#7E7884] max-w-[260px] leading-relaxed">
            Every claim in an answer links to an exact printed page and supporting passage from
            KLH_Document.pdf.
          </p>
        </div>
      </aside>
    );
  }

  const effectiveTab =
    rag.insufficientInfo && rag.citations.length === 0 && tab === 'cited' ? 'retrieved' : tab;
  const ver = rag.citationVerification;

  return (
    <aside
      aria-label="Source evidence"
      className="h-full bg-[#17171F] border-l border-[#34313B] flex flex-col overflow-hidden"
    >
      <div className="p-4 border-b border-[#34313B] space-y-3 shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-[#F4F0F1] truncate">Source Evidence</h2>
            <p className="text-[11.5px] font-mono text-[#7E7884] tabular-nums mt-0.5">
              {rag.retrievalMs}ms search · {rag.generationMs}ms gen
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close source evidence panel"
              className="w-8 h-8 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
          {rag.evidenceTier === 'relevant' ? (
            <StatusLabel tone="ok">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Grounded evidence</span>
            </StatusLabel>
          ) : rag.evidenceTier === 'partially_relevant' ? (
            <StatusLabel tone="warn">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Partial evidence</span>
            </StatusLabel>
          ) : (
            <StatusLabel tone="muted">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Insufficient evidence</span>
            </StatusLabel>
          )}
          {ver && ver.status !== 'not_applicable' && (
            <>
              <span aria-hidden="true" className="text-[#34313B]">·</span>
              <span className="font-mono text-[11.5px] text-[#A8A1AA] tabular-nums">
                {ver.supportedClaims}/{ver.totalClaims} claims strictly supported
              </span>
            </>
          )}
        </div>

        {ver && ver.status !== 'not_applicable' && ver.totalClaims > 0 && (
          <div className="grid grid-cols-4 gap-1.5 text-center pt-1 font-mono tabular-nums text-[10.5px]">
            <div className="py-1.5 rounded bg-[#20202A] border border-[#34313B]/70">
              <div className="text-[#7FA88C] font-semibold">{ver.supportedClaims}</div>
              <div className="text-[#7E7884]">Correct</div>
            </div>
            <div className="py-1.5 rounded bg-[#20202A] border border-[#34313B]/70">
              <div className="text-[#C9A66B] font-semibold">{ver.weaklySupportedCount}</div>
              <div className="text-[#7E7884]">Weak</div>
            </div>
            <div className="py-1.5 rounded bg-[#20202A] border border-[#34313B]/70">
              <div className="text-[#C97878] font-semibold">{ver.missingCitationCount}</div>
              <div className="text-[#7E7884]">Missing</div>
            </div>
            <div className="py-1.5 rounded bg-[#20202A] border border-[#34313B]/70">
              <div className="text-[#C97878] font-semibold">{ver.invalidCitationIds.length}</div>
              <div className="text-[#7E7884]">Invalid</div>
            </div>
          </div>
        )}

        <SegmentedTabs
          ariaLabel="Evidence list view"
          value={effectiveTab}
          onChange={setTab}
          className="w-full"
          options={[
            { value: 'cited', label: 'Cited', count: rag.citations.length },
            { value: 'retrieved', label: 'All checked', count: rag.retrieved.length },
          ]}
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#34313B]/70">
        {effectiveTab === 'cited' ? (
          rag.citations.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <p className="text-[13.5px] font-medium text-[#F4F0F1]">No citations attached</p>
              <p className="text-[12.5px] text-[#7E7884] leading-relaxed">
                This answer did not find sufficient support in KLH_Document.pdf. Switch to All
                checked to inspect the closest passages retrieved.
              </p>
            </div>
          ) : (
            rag.citations.map((cite: VerifiedCitation) => {
              const isActive = activeSourceId?.toUpperCase() === cite.sourceId.toUpperCase();
              const isOpen = isActive || expanded.has(cite.chunkId);
              const full = rag.retrieved.find((r) => r.chunk.id === cite.chunkId);
              const body = full ? stripHeader(full.chunk.text) : cite.excerpt;
              return (
                <article
                  key={cite.chunkId}
                  className={`p-4 transition-colors ${isActive ? 'bg-[#20202A]' : 'bg-[#17171F]'}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSource(cite.sourceId);
                      toggle(cite.chunkId);
                    }}
                    className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-mono tabular-nums text-[#7E7884] mb-1">
                        <span className="text-[#C98F9D] font-semibold">{cite.sourceId}</span>
                        {' · '}
                        <span className="text-[#F4F0F1]">Printed p.{cite.pageNumber}</span>
                        {' · '}
                        <span>PDF p.{cite.pdfPage}</span>
                        {cite.chunkType === 'table' && (
                          <span className="inline-flex items-center gap-1 ml-1.5 text-[#A8A1AA]">
                            <Table2 className="w-3 h-3" aria-hidden="true" />
                            Table
                          </span>
                        )}
                      </p>
                      <h3 className="text-[13.5px] font-semibold text-[#F4F0F1] leading-snug">
                        {cite.subsection ? `${cite.section} — ${cite.subsection}` : cite.section}
                      </h3>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#7E7884] shrink-0 mt-1" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#7E7884] shrink-0 mt-1" />
                    )}
                  </button>

                  {cite.relevanceNote && (
                    <p className="mt-1.5 text-[12.5px] text-[#A8A1AA] leading-snug">
                      {cite.relevanceNote}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-mono text-[#7E7884] tabular-nums">
                      Dense {cite.denseScore.toFixed(3)} · BM25 {cite.bm25Score.toFixed(1)}
                    </span>
                    <a
                      href={`/api/source-pdf#page=${cite.pdfPage}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#C98F9D] hover:text-[#D9A6B1]"
                    >
                      <span>Open PDF p.{cite.pdfPage}</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-[#34313B]">
                      <MarkdownContent content={body} compact />
                    </div>
                  )}
                </article>
              );
            })
          )
        ) : (
          rag.retrieved.map((item) => {
            const isActive = activeSourceId?.toUpperCase() === item.sourceId.toUpperCase();
            const isOpen = isActive || expanded.has(`r-${item.chunk.id}`);
            const isUsed =
              Boolean(item.usedInAnswer) || rag.citations.some((c) => c.chunkId === item.chunk.id);
            return (
              <article
                key={item.chunk.id}
                className={`p-4 transition-colors ${isActive ? 'bg-[#20202A]' : 'bg-[#17171F]'}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectSource(item.sourceId);
                    toggle(`r-${item.chunk.id}`);
                  }}
                  className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-mono tabular-nums text-[#7E7884] mb-1">
                      <span className="text-[#F4F0F1] font-semibold">
                        #{item.rank} {item.sourceId}
                      </span>
                      {' · '}p.{item.chunk.pageNumber}
                      {' · '}
                      <span className={isUsed ? 'text-[#7FA88C]' : 'text-[#7E7884]'}>
                        {isUsed ? 'Cited' : 'Candidate'}
                      </span>
                    </p>
                    <h3 className="text-[13px] font-semibold text-[#F4F0F1] leading-snug">
                      {item.chunk.subsection
                        ? `${item.chunk.section} — ${item.chunk.subsection}`
                        : item.chunk.section}
                    </h3>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#7E7884] shrink-0 mt-1" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#7E7884] shrink-0 mt-1" />
                  )}
                </button>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <span className="font-mono text-[#7E7884] tabular-nums">
                    RRF {item.rrfScore.toFixed(4)}
                    {item.rerankScore !== undefined ? ` · Rerank ${item.rerankScore.toFixed(3)}` : ''}
                  </span>
                  <a
                    href={`/api/source-pdf#page=${item.chunk.pdfPage}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#C98F9D] hover:text-[#D9A6B1]"
                  >
                    <span>PDF p.{item.chunk.pdfPage}</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
                {isOpen && (
                  <div className="mt-3 pt-3 border-t border-[#34313B]">
                    <MarkdownContent content={stripHeader(item.chunk.text)} compact />
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </aside>
  );
};
