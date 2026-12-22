import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { PS1_TEST_QUERIES, SAMPLE_UNSEEN_QUESTIONS } from '../../data/suggestedQuestions';
import type { ChatMessage, SystemStatus, VerifiedCitation } from '../../types/rag';
import type { RegulationContext } from '../../utils/conversations';
import { MarkdownContent } from '../MarkdownContent';
import { FeedbackInline } from '../student/FeedbackInline';
import { SourceEvidencePanel } from './SourceEvidencePanel';

interface StudentAskViewProps {
  messages: ChatMessage[];
  status: SystemStatus | null;
  selectedMessageId: string | null;
  activeSourceId: string | null;
  isBusy: boolean;
  regulationContext?: RegulationContext;
  onAsk: (question: string) => void;
  onRegenerate: (assistantMessageId: string) => void;
  onSelectMessage: (messageId: string) => void;
  onSelectSource: (messageId: string, sourceId: string) => void;
  onOpenRegulation: (id: string) => void;
  onSaveAnswer: (question: string, answer: string, citations: VerifiedCitation[]) => Promise<void>;
}

const SUGGESTION_CHIPS = [
  ...PS1_TEST_QUERIES.slice(0, 4),
  ...SAMPLE_UNSEEN_QUESTIONS.slice(0, 2),
];

export const StudentAskView: React.FC<StudentAskViewProps> = ({
  messages,
  status,
  selectedMessageId,
  activeSourceId,
  isBusy,
  regulationContext,
  onAsk,
  onRegenerate,
  onSelectMessage,
  onSelectSource,
  onOpenRegulation,
  onSaveAnswer,
}) => {
  const [input, setInput] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [saveError, setSaveError] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isBusy]);

  const selectedMessage =
    messages.find((m) => m.id === selectedMessageId && m.rag) ??
    [...messages].reverse().find((m) => m.rag) ??
    null;

  const showSidePanel = Boolean(selectedMessage?.rag) && drawerOpen;

  const submitPrompt = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    setInput('');
    onAsk(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitPrompt(input);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSave = async (msg: ChatMessage, question: string) => {
    if (!msg.rag || savedIds.has(msg.id)) return;
    setSaveError(null);
    try {
      await onSaveAnswer(question, msg.content, msg.rag.citations);
      setSavedIds((prev) => new Set(prev).add(msg.id));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save answer.');
    }
  };

  const handleCitationClick = (msgId: string, sourceId: string) => {
    onSelectSource(msgId, sourceId);
    setDrawerOpen(true);
  };

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden relative">
      {/* Main Conversational Column */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#111116]">
        {/* Optional Regulation Reading Context Bar */}
        {regulationContext && (
          <div className="px-5 py-2.5 bg-[#17171F] border-b border-[#34313B] flex flex-wrap items-center justify-between gap-2 text-[12.5px] shrink-0">
            <span className="text-[#A8A1AA]">
              Focused on{' '}
              <strong className="text-[#F4F0F1] font-medium">{regulationContext.title}</strong> ·{' '}
              <span className="font-mono text-[#7E7884]">{regulationContext.pageLabel}</span>
            </span>
            <button
              type="button"
              onClick={() => onOpenRegulation(regulationContext.id)}
              className="text-[#C98F9D] hover:text-[#D9A6B1] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open handbook text</span>
            </button>
          </div>
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="w-full max-w-[780px] mx-auto space-y-8">
            {saveError && (
              <div
                role="alert"
                className="px-4 py-2.5 rounded-lg bg-[#C97878]/10 border border-[#C97878]/35 text-[13px] text-[#F4F0F1] flex items-center justify-between gap-2"
              >
                <span>{saveError}</span>
                <button
                  type="button"
                  onClick={() => setSaveError(null)}
                  aria-label="Dismiss save error"
                  className="text-[#A8A1AA] hover:text-[#F4F0F1] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Empty State */}
            {messages.length === 0 && (
              <div className="py-10 sm:py-16 space-y-8">
                <div className="text-center space-y-2.5 max-w-[560px] mx-auto">
                  <p className="text-[12px] font-medium text-[#C98F9D]">
                    Ask KLH AI · Grounded exclusively in {status?.sourceDocument ?? 'KLH_Document.pdf'}
                  </p>
                  <h1 className="text-[clamp(1.6rem,2.8vw,2.2rem)] font-semibold tracking-[-0.025em] text-[#F4F0F1] text-balance">
                    What regulation can I clarify for you?
                  </h1>
                  <p className="text-[14.5px] text-[#A8A1AA] leading-relaxed">
                    Every response retrieves matching handbook passages first and attaches clickable
                    page citations. Questions outside the document are politely declined.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SUGGESTION_CHIPS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => submitPrompt(item.question)}
                      className="p-4 rounded-xl bg-[#20202A] hover:bg-[#282833] border border-[#34313B] text-left transition-colors cursor-pointer group"
                    >
                      <p className="text-[11.5px] font-mono text-[#7E7884] mb-1">{item.category}</p>
                      <p className="text-[13.5px] font-medium text-[#F4F0F1] group-hover:text-[#D9A6B1] leading-snug">
                        {item.label}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Thread Messages */}
            {messages.map((msg, idx) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[75%] px-4 py-3 rounded-2xl bg-[#282833] border border-[#34313B] text-[14.5px] leading-relaxed text-[#F4F0F1]">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              const precedingUser = [...messages.slice(0, idx)]
                .reverse()
                .find((m) => m.role === 'user');
              const questionText = precedingUser?.content ?? msg.rag?.question ?? '';

              if (msg.isLoading) {
                return (
                  <div key={msg.id} className="space-y-2.5 max-w-[680px]">
                    <p className="text-[12.5px] font-medium text-[#C98F9D]">KLH Companion</p>
                    <div className="p-5 rounded-xl bg-[#17171F] border border-[#34313B] space-y-3">
                      <p className="text-[13.5px] text-[#A8A1AA]">
                        Searching indexed passages from KLH_Document.pdf and verifying citations…
                      </p>
                      <div className="space-y-2 animate-pulse" aria-hidden="true">
                        <div className="h-3.5 bg-[#20202A] rounded w-11/12" />
                        <div className="h-3.5 bg-[#20202A] rounded w-4/5" />
                        <div className="h-3.5 bg-[#20202A] rounded w-2/3" />
                      </div>
                      <p className="text-[11.5px] text-[#7E7884]">
                        Responses return once all citations are verified server-side.
                      </p>
                    </div>
                  </div>
                );
              }

              if (msg.error) {
                return (
                  <div key={msg.id} className="space-y-2 max-w-[680px]">
                    <p className="text-[12.5px] font-medium text-[#C97878]">Request failed</p>
                    <div
                      role="alert"
                      className="p-4 rounded-xl bg-[#C97878]/10 border border-[#C97878]/35 text-[13.5px] text-[#F4F0F1] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertCircle className="w-4 h-4 text-[#C97878] shrink-0 mt-0.5" />
                        <span>{msg.error}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRegenerate(msg.id)}
                        className="h-8 px-3 rounded-lg bg-[#20202A] border border-[#34313B] text-[12.5px] text-[#F4F0F1] hover:bg-[#282833] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    </div>
                  </div>
                );
              }

              const rag = msg.rag;
              const isInsufficient = Boolean(rag?.insufficientInfo);
              const isSaved = savedIds.has(msg.id);

              return (
                <article key={msg.id} className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-[#C98F9D]">KLH Companion</span>
                    {rag && (
                      <span className="font-mono text-[#7E7884] tabular-nums">
                        {isInsufficient
                          ? 'Not found in handbook'
                          : `${rag.citations.length} source${
                              rag.citations.length === 1 ? '' : 's'
                            } · ${(rag.totalMs / 1000).toFixed(1)}s`}
                      </span>
                    )}
                  </div>

                  {/* Insufficient-evidence callout distinction (no thick left stripe) */}
                  {isInsufficient && (
                    <div className="px-4 py-3 rounded-lg bg-[#20202A] border border-[#C8A26A]/35 flex items-start gap-2.5 text-[13px] text-[#A8A1AA]">
                      <ShieldAlert className="w-4 h-4 text-[#C8A26A] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong className="text-[#F4F0F1] font-medium">Insufficient evidence in handbook.</strong>{' '}
                        This answer reflects only what could be verified in KLH_Document.pdf.
                      </span>
                    </div>
                  )}

                  {/* Grounded Markdown Body */}
                  <div className="text-[#F4F0F1]">
                    <MarkdownContent
                      content={msg.content}
                      activeSourceId={selectedMessageId === msg.id ? activeSourceId : null}
                      onCitationClick={(sid) => handleCitationClick(msg.id, sid)}
                    />
                  </div>

                  {/* Meaningful Source Citation Cards (never tiny decorative badges) */}
                  {rag && rag.citations.length > 0 && (
                    <div className="pt-2 space-y-2">
                      <p className="text-[12px] font-medium text-[#A8A1AA]">
                        Supporting sources from KLH_Document.pdf
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {rag.citations.map((cite) => {
                          const isSelected =
                            selectedMessageId === msg.id &&
                            activeSourceId?.toUpperCase() === cite.sourceId.toUpperCase();
                          return (
                            <div
                              key={cite.chunkId}
                              className={`p-3 rounded-xl border transition-colors ${
                                isSelected
                                  ? 'bg-[#282833] border-[#C98F9D]/60'
                                  : 'bg-[#17171F] border-[#34313B] hover:border-[#4B4655]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleCitationClick(msg.id, cite.sourceId)}
                                className="w-full text-left cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2 text-[11.5px] font-mono tabular-nums mb-1">
                                  <span className="font-semibold text-[#C98F9D]">
                                    {cite.sourceId} · Printed p.{cite.pageNumber}
                                  </span>
                                  <span className="text-[#7E7884]">PDF p.{cite.pdfPage}</span>
                                </div>
                                <p className="text-[13px] font-medium text-[#F4F0F1] leading-snug line-clamp-1">
                                  {cite.subsection
                                    ? `${cite.section} — ${cite.subsection}`
                                    : cite.section}
                                </p>
                                {cite.relevanceNote && (
                                  <p className="text-[12px] text-[#A8A1AA] mt-0.5 line-clamp-1">
                                    {cite.relevanceNote}
                                  </p>
                                )}
                              </button>
                              <div className="mt-2 pt-2 border-t border-[#34313B]/60 flex items-center justify-between text-[11.5px]">
                                <button
                                  type="button"
                                  onClick={() => handleCitationClick(msg.id, cite.sourceId)}
                                  className="text-[#C98F9D] hover:text-[#D9A6B1] font-medium cursor-pointer"
                                >
                                  Inspect passage
                                </button>
                                <a
                                  href={`/api/source-pdf#page=${cite.pdfPage}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#A8A1AA] hover:text-[#F4F0F1] inline-flex items-center gap-1"
                                >
                                  <span>Open PDF</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Message Actions Row */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {rag && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectMessage(msg.id);
                          setDrawerOpen(true);
                        }}
                        className="h-8 px-2.5 rounded-lg text-[12px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>View evidence ({rag.retrieved.length})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="h-8 px-2.5 rounded-lg text-[12px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#7FA88C]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    {rag && !isInsufficient && (
                      <button
                        type="button"
                        onClick={() => handleSave(msg, questionText)}
                        disabled={isSaved}
                        className="h-8 px-2.5 rounded-lg text-[12px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] disabled:text-[#7FA88C] inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-default"
                      >
                        <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isSaved ? 'Saved' : 'Save answer'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onRegenerate(msg.id)}
                      className="h-8 px-2.5 rounded-lg text-[12px] font-medium text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Regenerate</span>
                    </button>

                    {rag && (
                      <FeedbackInline
                        question={questionText}
                        citedPages={Array.from(new Set(rag.citations.map((c) => c.pageNumber)))}
                        insufficientInfo={isInsufficient}
                      />
                    )}
                  </div>

                  {/* Follow-up Suggestions */}
                  {rag && rag.suggestedFollowUps && rag.suggestedFollowUps.length > 0 && (
                    <div className="pt-2 space-y-1.5">
                      <p className="text-[11.5px] text-[#7E7884]">Suggested follow-ups</p>
                      <div className="flex flex-wrap gap-2">
                        {rag.suggestedFollowUps.slice(0, 3).map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            disabled={isBusy}
                            onClick={() => submitPrompt(fq)}
                            className="px-3 py-1.5 rounded-lg bg-[#17171F] hover:bg-[#20202A] border border-[#34313B] text-[12.5px] text-[#A8A1AA] hover:text-[#F4F0F1] transition-colors text-left cursor-pointer"
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* Sticky Composer Footer */}
        <div className="px-4 sm:px-8 pt-3 pb-4 bg-[#111116] border-t border-[#34313B]/60 shrink-0">
          <div className="w-full max-w-[780px] mx-auto space-y-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitPrompt(input);
              }}
              className="bg-[#20202A] border border-[#34313B] focus-within:border-[#C98F9D]/70 rounded-xl p-2 flex items-end gap-2 transition-colors"
            >
              <label htmlFor="chat-composer" className="sr-only">
                Message KLH Companion
              </label>
              <textarea
                id="chat-composer"
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a question about KLH academic regulations…"
                className="flex-1 min-w-0 max-h-36 resize-none bg-transparent px-3 py-2 text-[14.5px] leading-relaxed text-[#F4F0F1] placeholder:text-[#7E7884] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isBusy || !input.trim()}
                aria-label="Send message"
                className="w-10 h-10 rounded-lg bg-[#C98F9D] hover:bg-[#D9A6B1] disabled:bg-[#282833] disabled:text-[#7E7884] text-[#111116] inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.2]" />
              </button>
            </form>
            <p className="text-[11.5px] text-[#7E7884] text-center">
              Answers are grounded strictly in KLH_Document.pdf (pp. 2–29). Always verify official
              academic decisions with the Dean of Academics.
            </p>
          </div>
        </div>
      </div>

      {/* Desktop Right-Side Evidence Panel */}
      {showSidePanel && (
        <div className="hidden lg:block w-[360px] xl:w-[390px] shrink-0 h-full">
          <SourceEvidencePanel
            rag={selectedMessage?.rag ?? null}
            activeSourceId={activeSourceId}
            onSelectSource={(sid) => {
              if (selectedMessage) onSelectSource(selectedMessage.id, sid);
            }}
            onClose={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Mobile / Tablet Evidence Drawer */}
      {showSidePanel && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Source evidence drawer"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative w-[360px] max-w-[92vw] h-full">
            <SourceEvidencePanel
              rag={selectedMessage?.rag ?? null}
              activeSourceId={activeSourceId}
              onSelectSource={(sid) => {
                if (selectedMessage) onSelectSource(selectedMessage.id, sid);
              }}
              onClose={() => setDrawerOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
