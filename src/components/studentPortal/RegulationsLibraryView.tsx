import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ExternalLink,
  MessageSquare,
  Search,
  Table2,
} from 'lucide-react';
import { formatChunkForReader, type HydratedRegulation } from '../../data/regulations';
import { MarkdownContent } from '../MarkdownContent';
import { RegulationIcon } from '../RegulationIcon';
import { Button, EmptyState, Input, SkeletonBlock } from '../ui/Primitives';

interface RegulationsLibraryViewProps {
  regulations: HydratedRegulation[];
  loading: boolean;
  selectedRegulationId: string | null;
  onSelectRegulation: (id: string | null) => void;
  onAskFromRegulation: (reg: HydratedRegulation) => void;
}

export const RegulationsLibraryView: React.FC<RegulationsLibraryViewProps> = ({
  regulations,
  loading,
  selectedRegulationId,
  onSelectRegulation,
  onAskFromRegulation,
}) => {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');

  const selectedReg = useMemo(
    () => (selectedRegulationId ? regulations.find((r) => r.id === selectedRegulationId) ?? null : null),
    [regulations, selectedRegulationId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return regulations.filter((reg) => {
      if (activeCategory !== 'all' && reg.id !== activeCategory) return false;
      if (!q) return true;
      return (
        reg.title.toLowerCase().includes(q) ||
        reg.description.toLowerCase().includes(q) ||
        reg.summaryExcerpt.toLowerCase().includes(q) ||
        reg.sections.some(
          (s) =>
            s.heading.toLowerCase().includes(q) ||
            s.chunks.some((c) => c.text.toLowerCase().includes(q))
        )
      );
    });
  }, [regulations, search, activeCategory]);

  // ---------- READABLE REGULATION DETAIL VIEW ----------
  if (selectedReg) {
    return (
      <div className="w-full max-w-[1040px] mx-auto px-5 sm:px-8 lg:px-10 py-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#34313B]">
          <button
            type="button"
            onClick={() => onSelectRegulation(null)}
            className="text-[13px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Regulations Library</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={`/api/source-pdf#page=${selectedReg.firstPdfPage}`}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3.5 rounded-lg border border-[#34313B] bg-[#20202A] hover:bg-[#282833] text-[12.5px] font-medium text-[#F4F0F1] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Open PDF (p. {selectedReg.firstPdfPage})</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#C98F9D]" aria-hidden="true" />
            </a>
            <Button variant="primary" size="sm" onClick={() => onAskFromRegulation(selectedReg)}>
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ask AI about this</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Section Table of Contents */}
          <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-3">
            <p className="text-[12px] font-medium text-[#7E7884]">Sections in this chapter</p>
            <nav aria-label="Regulation sections" className="space-y-1">
              {selectedReg.sections.map((sec, idx) => (
                <a
                  key={sec.heading}
                  href={`#reg-sec-${idx}`}
                  className="block py-1.5 text-[13px] text-[#A8A1AA] hover:text-[#C98F9D] transition-colors leading-snug"
                >
                  {sec.heading}
                </a>
              ))}
            </nav>

            <div className="pt-4 border-t border-[#34313B] space-y-1.5 text-[12px] text-[#7E7884]">
              <p className="font-mono tabular-nums">{selectedReg.pageLabel}</p>
              <p className="font-mono tabular-nums">
                {selectedReg.chunkCount} indexed passage{selectedReg.chunkCount === 1 ? '' : 's'}
              </p>
              <p>Source: KLH_Document.pdf</p>
            </div>
          </aside>

          {/* Editorial Reader Content */}
          <article className="lg:col-span-9 space-y-10 min-w-0">
            <header className="space-y-2.5">
              <p className="text-[12px] font-mono text-[#C98F9D] tabular-nums">
                Official Handbook · {selectedReg.pageLabel}
              </p>
              <h1 className="text-[clamp(1.7rem,2.6vw,2.2rem)] font-semibold tracking-[-0.025em] text-[#F4F0F1] leading-tight">
                {selectedReg.title}
              </h1>
              <p className="text-[15px] text-[#A8A1AA] leading-relaxed">
                {selectedReg.description} All text below is extracted verbatim from the authorised
                PDF index.
              </p>
            </header>

            <div className="space-y-10 divide-y divide-[#34313B]/70">
              {selectedReg.sections.map((sec, idx) => (
                <section
                  key={sec.heading}
                  id={`reg-sec-${idx}`}
                  className={idx === 0 ? 'space-y-4' : 'pt-8 space-y-4'}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-[19px] font-semibold text-[#F4F0F1] tracking-[-0.01em]">
                      {sec.heading}
                    </h2>
                    <a
                      href={`/api/source-pdf#page=${sec.pdfPages[0] ?? 1}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[12px] font-mono text-[#C98F9D] hover:text-[#D9A6B1] tabular-nums inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>
                        {sec.pages.length === 1
                          ? `Printed p.${sec.pages[0]}`
                          : `Printed pp.${sec.pages[0]}–${sec.pages[sec.pages.length - 1]}`}
                      </span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="space-y-5">
                    {sec.chunks.map((chunk) => (
                      <div key={chunk.id} className="space-y-1.5">
                        {chunk.subsection && (
                          <p className="text-[13.5px] font-semibold text-[#D9A6B1]">
                            {chunk.subsection}
                          </p>
                        )}
                        <MarkdownContent content={formatChunkForReader(chunk.text, sec.heading)} />
                        <p className="text-[11px] font-mono text-[#7E7884] tabular-nums pt-0.5">
                          Passage {chunk.id} · Printed p.{chunk.pageNumber} (PDF p.{chunk.pdfPage})
                          {chunk.hasTable ? ' · Structured table' : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <footer className="pt-6 border-t border-[#34313B] flex flex-wrap items-center justify-between gap-4">
              <p className="text-[13px] text-[#A8A1AA]">
                Have a specific question about this chapter?
              </p>
              <Button variant="primary" size="sm" onClick={() => onAskFromRegulation(selectedReg)}>
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ask KLH AI</span>
              </Button>
            </footer>
          </article>
        </div>
      </div>
    );
  }

  // ---------- REGULATIONS LIBRARY INDEX VIEW ----------
  return (
    <div className="w-full max-w-[1080px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-10 space-y-8">
      <header className="pb-6 border-b border-[#34313B] space-y-2">
        <p className="text-[12px] font-medium text-[#C98F9D]">
          Regulations Library · KLH_Document.pdf (pp. 2–29)
        </p>
        <h1 className="text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.025em] text-[#F4F0F1]">
          Browse official academic regulations
        </h1>
        <p className="text-[14.5px] text-[#A8A1AA] max-w-[66ch] leading-relaxed">
          Organised directly from the indexed handbook sections. Select any topic to read the full
          regulation text with printed page references and tables.
        </p>
      </header>

      {/* Search & Category Filter */}
      <div className="space-y-4">
        <div className="relative max-w-[520px]">
          <Search
            className="w-4 h-4 text-[#7E7884] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="library-search" className="sr-only">
            Search regulations library
          </label>
          <Input
            id="library-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search attendance, grading, condonation, branch transfer…"
            className="pl-10"
          />
        </div>

        <div
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 max-w-full"
          role="tablist"
          aria-label="Filter regulation categories"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'all'}
            onClick={() => setActiveCategory('all')}
            className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeCategory === 'all'
                ? 'bg-[#282833] text-[#F4F0F1]'
                : 'text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#17171F]'
            }`}
          >
            All topics
          </button>
          {regulations.map((reg) => (
            <button
              key={reg.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === reg.id}
              onClick={() => setActiveCategory(reg.id)}
              className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeCategory === reg.id
                  ? 'bg-[#282833] text-[#F4F0F1]'
                  : 'text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#17171F]'
              }`}
            >
              {reg.shortTitle}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <SkeletonBlock key={i} className="h-44" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-6 h-6" />}
          title="No matching regulations"
          description="Try a different keyword or reset the category filter to browse all official handbook chapters."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setActiveCategory('all');
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((reg) => (
            <article
              key={reg.id}
              className="p-6 bg-[#20202A] border border-[#34313B] rounded-xl flex flex-col justify-between gap-5"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12px] font-mono text-[#7E7884] tabular-nums">
                    {reg.pageLabel} · {reg.sections.length} section
                    {reg.sections.length === 1 ? '' : 's'}
                    {reg.hasTable && (
                      <span className="inline-flex items-center gap-1 ml-2 text-[#A8A1AA]">
                        <Table2 className="w-3 h-3" aria-hidden="true" />
                        Tables
                      </span>
                    )}
                  </span>
                  <RegulationIcon name={reg.iconName} className="w-4 h-4 text-[#C98F9D] shrink-0" />
                </div>
                <h2 className="text-[17px] font-semibold text-[#F4F0F1] leading-snug">
                  {reg.title}
                </h2>
                <p className="text-[13.5px] text-[#A8A1AA] leading-relaxed">
                  {reg.summaryExcerpt || reg.description}
                </p>
                <p className="text-[12px] text-[#7E7884] leading-relaxed">
                  Includes: {reg.sections.slice(0, 4).map((s) => s.heading).join(', ')}
                  {reg.sections.length > 4 ? ` +${reg.sections.length - 4} more` : ''}
                </p>
              </div>

              <div className="pt-4 border-t border-[#34313B]/70 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSelectRegulation(reg.id)}
                  className="text-[13px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Read regulation</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onAskFromRegulation(reg)}
                  className="text-[13px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ask AI</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
