import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ExternalLink,
  Info,
  MessageSquare,
} from 'lucide-react';
import type { HydratedRegulation } from '../../data/regulations';
import { buildAcademicJourneyStages } from '../../utils/academicJourney';
import { Button, SkeletonBlock } from '../ui/Primitives';

interface AcademicJourneyViewProps {
  regulations: HydratedRegulation[];
  loading: boolean;
  onOpenRegulation: (id: string) => void;
  onAskQuestion: (question: string) => void;
}

export const AcademicJourneyView: React.FC<AcademicJourneyViewProps> = ({
  regulations,
  loading,
  onOpenRegulation,
  onAskQuestion,
}) => {
  const stages = useMemo(() => buildAcademicJourneyStages(regulations), [regulations]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeStage = useMemo(
    () => stages.find((s) => s.id === selectedId) ?? stages[0] ?? null,
    [stages, selectedId]
  );

  return (
    <div className="w-full max-w-[1120px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-10 space-y-8">
      <header className="pb-6 border-b border-[#34313B] space-y-2">
        <p className="text-[12px] font-medium text-[#C98F9D]">
          Academic Journey · Step-by-Step Process Explorer
        </p>
        <h1 className="text-[clamp(1.75rem,3vw,2.35rem)] font-semibold tracking-[-0.025em] text-[#F4F0F1]">
          How a semester &amp; degree progress
        </h1>
        <p className="text-[14.5px] text-[#A8A1AA] max-w-[68ch] leading-relaxed">
          Move through each stage of your academic timeline. Official regulation excerpts are
          pulled directly from KLH_Document.pdf and separated clearly from reading guidance.
        </p>
      </header>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <SkeletonBlock className="lg:col-span-4 h-80" />
          <SkeletonBlock className="lg:col-span-8 h-80" />
        </div>
      ) : !activeStage ? (
        <p className="text-[14px] text-[#A8A1AA]">
          No indexed regulation stages available yet. Verify that KLH_Document.pdf is loaded.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Interactive Stepper Rail */}
          <nav aria-label="Academic journey stages" className="lg:col-span-4 space-y-1">
            {stages.map((stage) => {
              const isActive = stage.id === activeStage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setSelectedId(stage.id)}
                  aria-current={isActive ? 'step' : undefined}
                  className={`w-full p-4 rounded-xl text-left border transition-colors cursor-pointer flex items-start gap-3.5 ${
                    isActive
                      ? 'bg-[#20202A] border-[#C98F9D]/50 text-[#F4F0F1]'
                      : 'bg-transparent border-transparent hover:bg-[#17171F] text-[#A8A1AA]'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-md font-mono text-[12px] font-semibold inline-flex items-center justify-center shrink-0 tabular-nums mt-0.5 ${
                      isActive
                        ? 'bg-[#C98F9D] text-[#111116]'
                        : 'bg-[#20202A] text-[#7E7884] border border-[#34313B]'
                    }`}
                  >
                    {String(stage.order).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-[14px] font-semibold leading-snug ${
                        isActive ? 'text-[#F4F0F1]' : 'text-[#A8A1AA]'
                      }`}
                    >
                      {stage.title}
                    </p>
                    <p className="text-[12px] font-mono text-[#7E7884] mt-1 tabular-nums">
                      {stage.pageLabel} · {stage.sections.length} section
                      {stage.sections.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Active Stage Detail Panel */}
          <article className="lg:col-span-8 bg-[#20202A] border border-[#34313B] rounded-xl p-6 sm:p-8 space-y-7 min-w-0">
            <header className="pb-5 border-b border-[#34313B] space-y-2">
              <p className="text-[12px] font-mono text-[#C98F9D] tabular-nums">
                Stage {String(activeStage.order).padStart(2, '0')} of {stages.length} ·{' '}
                {activeStage.pageLabel}
              </p>
              <h2 className="text-[22px] font-semibold text-[#F4F0F1] tracking-[-0.02em]">
                {activeStage.title}
              </h2>
              <p className="text-[14.5px] text-[#A8A1AA] leading-relaxed">
                {activeStage.subtitle}
              </p>
            </header>

            {/* Clear Separation: Official PDF Rules */}
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold text-[#F4F0F1] inline-flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#C98F9D]" aria-hidden="true" />
                  <span>Official Rules (extracted from KLH_Document.pdf)</span>
                </h3>
                <a
                  href={`/api/source-pdf#page=${activeStage.firstPdfPage}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[12px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Open PDF</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>

              <div className="divide-y divide-[#34313B]/70">
                {activeStage.sections.map((sec) => (
                  <div key={sec.heading} className="py-3.5 first:pt-0 space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-[14px] font-semibold text-[#F4F0F1]">{sec.heading}</h4>
                      <a
                        href={`/api/source-pdf#page=${sec.pdfPage}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11.5px] font-mono text-[#7E7884] hover:text-[#C98F9D] tabular-nums"
                      >
                        {sec.pageLabel}
                      </a>
                    </div>
                    <p className="text-[13.5px] text-[#A8A1AA] leading-relaxed">{sec.excerpt}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Clear Separation: Explanatory Guidance */}
            <section className="p-4 rounded-lg bg-[#17171F] border border-[#34313B] flex items-start gap-3">
              <Info className="w-4 h-4 text-[#C98F9D] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-[13px]">
                <p className="font-semibold text-[#F4F0F1]">Explanatory Guidance (not a rule)</p>
                <p className="text-[#A8A1AA] leading-relaxed">{activeStage.guidanceNote}</p>
              </div>
            </section>

            {/* Stage Actions */}
            <footer className="pt-4 border-t border-[#34313B] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenRegulation(activeStage.regulationId)}
                className="text-[13px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Read full handbook chapter</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <Button
                variant="primary"
                size="sm"
                onClick={() => onAskQuestion(activeStage.askQuestion)}
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ask AI about this stage</span>
              </Button>
            </footer>
          </article>
        </div>
      )}
    </div>
  );
};
