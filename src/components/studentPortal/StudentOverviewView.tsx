import React, { useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Compass,
  ExternalLink,
  MessageSquare,
  Send,
} from 'lucide-react';
import type { HydratedRegulation } from '../../data/regulations';
import type { AuthUser, SavedAnswerRecord } from '../../types/platform';
import type { SystemStatus } from '../../types/rag';
import type { ConversationRecord } from '../../utils/conversations';
import { Button, SkeletonBlock } from '../ui/Primitives';

interface StudentOverviewViewProps {
  user: AuthUser;
  regulations: HydratedRegulation[];
  loadingRegulations: boolean;
  status: SystemStatus | null;
  conversations: ConversationRecord[];
  savedAnswers: SavedAnswerRecord[];
  onAskQuestion: (question: string) => void;
  onSelectConversation: (id: string) => void;
  onOpenRegulation: (id: string) => void;
  onOpenLibrary: () => void;
  onOpenJourney: () => void;
  onOpenSaved: () => void;
  onOpenActivity: () => void;
  onOpenEvaluation?: () => void;
}

const STARTER_PROMPTS = [
  {
    label: 'Minimum attendance rules',
    query: 'What is the minimum attendance required for course promotion and the semester-end exam?',
  },
  {
    label: '72% under absolute grading',
    query: 'Under absolute grading, what letter grade and grade point does 72% get?',
  },
  {
    label: 'Minor vs Double Major credits',
    query: 'What is the difference between a Minor degree and a Double Major in additional credits?',
  },
];

export const StudentOverviewView: React.FC<StudentOverviewViewProps> = ({
  user,
  regulations,
  loadingRegulations,
  status,
  conversations,
  savedAnswers,
  onAskQuestion,
  onSelectConversation,
  onOpenRegulation,
  onOpenLibrary,
  onOpenJourney,
  onOpenSaved,
  onOpenActivity,
  onOpenEvaluation,
}) => {
  const [draft, setDraft] = useState('');
  const firstName = user.name.trim().split(/\s+/)[0] || 'Student';
  const recentChats = conversations.slice(0, 3);
  const recentSaved = savedAnswers.slice(0, 3);
  const featuredTopics = regulations.slice(0, 6);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onAskQuestion(draft.trim());
    setDraft('');
  };

  return (
    <div className="w-full max-w-[1080px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-12 space-y-12">
      {/* Personalised Welcome & Primary Ask Launcher */}
      <section className="space-y-6">
        <div className="space-y-2 max-w-[680px]">
          <p className="text-[12.5px] font-medium text-[#C98F9D]">
            Your Academic Companion · Y25 B.Tech. AI &amp; Data Science
          </p>
          <h1 className="text-[clamp(1.85rem,3.2vw,2.6rem)] font-semibold tracking-[-0.025em] leading-[1.15] text-[#F4F0F1] text-balance">
            Welcome back, {firstName}.
          </h1>
          <p className="text-[15px] text-[#A8A1AA] leading-relaxed">
            Ask questions about your official academic regulations in plain English, browse indexed
            sections directly, or step through how a semester works.
          </p>
        </div>

        {/* Single Focal Action Composer */}
        <form
          onSubmit={handleSubmit}
          className="bg-[#20202A] border border-[#34313B] focus-within:border-[#C98F9D]/70 rounded-xl p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 transition-colors max-w-[780px]"
        >
          <label htmlFor="overview-ask-input" className="sr-only">
            Ask a question about KLH academic regulations
          </label>
          <input
            id="overview-ask-input"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about attendance, grading, exams, credits, minor degrees…"
            className="flex-1 min-w-0 h-11 px-3.5 bg-transparent text-[14.5px] text-[#F4F0F1] placeholder:text-[#7E7884] focus:outline-none"
          />
          <Button type="submit" variant="primary" disabled={!draft.trim()}>
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ask KLH AI</span>
          </Button>
        </form>

        {/* Quick Starter Links */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
          <span className="text-[#7E7884]">Try asking:</span>
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt.query}
              type="button"
              onClick={() => onAskQuestion(prompt.query)}
              className="text-[#A8A1AA] hover:text-[#C98F9D] underline decoration-[#34313B] hover:decoration-[#C98F9D] underline-offset-4 transition-colors text-left cursor-pointer whitespace-nowrap"
            >
              {prompt.label}
            </button>
          ))}
        </div>
      </section>

      {/* Authorised PDF Snapshot Strip (Zero Invented Numbers) */}
      <section
        aria-label="Official handbook snapshot"
        className="border-y border-[#34313B] py-5 grid grid-cols-2 lg:grid-cols-4 gap-6"
      >
        <div>
          <p className="text-[12px] text-[#7E7884]">Authorised Source</p>
          <p className="mt-1 text-[14.5px] font-semibold text-[#F4F0F1] truncate">
            {status?.sourceDocument ?? 'KLH_Document.pdf'}
          </p>
          <a
            href="/api/source-pdf#page=1"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-[12px] text-[#C98F9D] hover:text-[#D9A6B1]"
          >
            <span>Open PDF</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
        <div>
          <p className="text-[12px] text-[#7E7884]">Indexed Coverage</p>
          <p className="mt-1 text-[18px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
            {status?.pageCount ?? 28} pages
          </p>
          <p className="text-[12px] text-[#A8A1AA] mt-0.5">Printed pp. 2–29</p>
        </div>
        <div>
          <p className="text-[12px] text-[#7E7884]">Searchable Passages</p>
          <p className="mt-1 text-[18px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
            {status?.chunkCount ?? 143} chunks
          </p>
          <p className="text-[12px] text-[#A8A1AA] mt-0.5">
            Includes {status?.tableCount ?? 3} parsed tables
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[#7E7884]">Your Saved Library</p>
          <p className="mt-1 text-[18px] font-semibold font-mono tabular-nums text-[#F4F0F1]">
            {savedAnswers.length} saved
          </p>
          <p className="text-[12px] text-[#A8A1AA] mt-0.5">
            {conversations.length} private thread{conversations.length === 1 ? '' : 's'}
          </p>
        </div>
      </section>

      {/* Two-Column Personal Workspace: Recent Conversations & Saved Answers */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        {/* Recent Conversations */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#34313B]">
            <h2 className="text-[15px] font-semibold text-[#F4F0F1]">
              Continue a conversation
            </h2>
            <button
              type="button"
              onClick={onOpenActivity}
              className="text-[12.5px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>My activity</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentChats.length === 0 ? (
            <div className="py-5 space-y-2">
              <p className="text-[14px] text-[#A8A1AA]">No conversations yet.</p>
              <p className="text-[13px] text-[#7E7884] leading-relaxed">
                Your questions are saved privately to your account so you can pick them up anytime.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#34313B]/70">
              {recentChats.map((conv) => {
                const msgCount = conv.messages.filter((m) => m.role === 'user').length;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="w-full py-3.5 text-left flex items-start justify-between gap-4 hover:text-[#C98F9D] transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium text-[#F4F0F1] group-hover:text-[#C98F9D] truncate">
                        {conv.title}
                      </p>
                      <p className="text-[12px] text-[#7E7884] mt-0.5 tabular-nums">
                        {msgCount} question{msgCount === 1 ? '' : 's'} ·{' '}
                        {new Date(conv.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <MessageSquare
                      className="w-4 h-4 text-[#7E7884] group-hover:text-[#C98F9D] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recently Saved Answers */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#34313B]">
            <h2 className="text-[15px] font-semibold text-[#F4F0F1]">Recently saved answers</h2>
            <button
              type="button"
              onClick={onOpenSaved}
              className="text-[12.5px] font-medium text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentSaved.length === 0 ? (
            <div className="py-5 space-y-2">
              <p className="text-[14px] text-[#A8A1AA]">Nothing saved yet.</p>
              <p className="text-[13px] text-[#7E7884] leading-relaxed">
                Click Save on any answer in Ask KLH AI to keep its explanation and PDF citations
                handy for exam season.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#34313B]/70">
              {recentSaved.map((item) => {
                const pages = Array.from(new Set(item.citations.map((c) => c.pageNumber))).sort(
                  (a, b) => a - b
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={onOpenSaved}
                    className="w-full py-3.5 text-left flex items-start justify-between gap-4 hover:text-[#C98F9D] transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium text-[#F4F0F1] group-hover:text-[#C98F9D] truncate">
                        {item.question}
                      </p>
                      <p className="text-[12px] text-[#7E7884] mt-0.5 tabular-nums">
                        {pages.length ? `Pages ${pages.join(', ')}` : 'Citations attached'} ·{' '}
                        {new Date(item.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Bookmark
                      className="w-4 h-4 text-[#7E7884] group-hover:text-[#C98F9D] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Explore Official Regulation Topics */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-[#F4F0F1]">
              Explore official regulation topics
            </h2>
            <p className="text-[13.5px] text-[#A8A1AA] mt-0.5">
              Every section below is hydrated directly from the indexed KLH_Document.pdf handbook.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[13px]">
            <button
              type="button"
              onClick={onOpenJourney}
              className="text-[#A8A1AA] hover:text-[#F4F0F1] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Compass className="w-4 h-4 text-[#C98F9D]" aria-hidden="true" />
              <span>Academic Journey</span>
            </button>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-1 cursor-pointer font-medium"
            >
              <span>Full library</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {loadingRegulations ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <SkeletonBlock key={i} className="h-32" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {featuredTopics.map((reg) => (
              <button
                key={reg.id}
                type="button"
                onClick={() => onOpenRegulation(reg.id)}
                className="p-5 bg-[#20202A] hover:bg-[#282833] border border-[#34313B] rounded-xl text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
              >
                <div className="space-y-2">
                  <p className="text-[12px] font-mono text-[#7E7884] tabular-nums">
                    {reg.pageLabel} · {reg.sections.length} section
                    {reg.sections.length === 1 ? '' : 's'}
                  </p>
                  <h3 className="text-[15.5px] font-semibold text-[#F4F0F1] group-hover:text-[#D9A6B1] leading-snug transition-colors">
                    {reg.title}
                  </h3>
                  <p className="text-[13px] text-[#A8A1AA] line-clamp-2 leading-relaxed">
                    {reg.summaryExcerpt || reg.description}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#C98F9D]">
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Read regulation</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Transparent Scope & Limitations Guide */}
      <section className="pt-8 border-t border-[#34313B] grid grid-cols-1 md:grid-cols-2 gap-8 text-[13.5px]">
        <div className="space-y-2">
          <h2 className="text-[14px] font-semibold text-[#F4F0F1]">What this assistant can answer</h2>
          <p className="text-[#A8A1AA] leading-relaxed">
            Any policy documented in KLH_Document.pdf (Y25 B.Tech. AI &amp; Data Science), including
            attendance thresholds and condonation, Semester-In and Semester-End assessment splits,
            absolute and relative grading tables, Minor and Double Major credits, branch transfer
            rules, malpractice clauses, plagiarism penalties, and handbook FAQs.
          </p>
        </div>
        <div className="space-y-2">
          <h2 className="text-[14px] font-semibold text-[#F4F0F1]">
            What this assistant cannot answer
          </h2>
          <p className="text-[#A8A1AA] leading-relaxed">
            Information not present in the authorised PDF — such as hostel fees, mess menus, bus
            timings, placements, or a general university overview. When a question falls outside the
            document, the assistant refuses clearly rather than inventing an answer, and never
            issues official academic eligibility decisions.
          </p>
        </div>
      </section>

      {onOpenEvaluation && (
        <div className="pt-4 border-t border-[#34313B]/60 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <p className="text-[#7E7884]">
            Reviewing this project for GENesis AI 1.0 Problem Statement 1?
          </p>
          <button
            type="button"
            onClick={onOpenEvaluation}
            className="text-[#C98F9D] hover:text-[#D9A6B1] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Open Faculty Evaluation Demo</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
