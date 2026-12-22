import React, { useState } from 'react';
import { Check, Flag, X } from 'lucide-react';
import type { FeedbackType } from '../../types/platform';
import { apiJson } from '../../utils/api';

interface FeedbackInlineProps {
  question: string;
  citedPages: number[];
  insufficientInfo: boolean;
}

const FEEDBACK_OPTIONS: Array<{ id: FeedbackType; label: string }> = [
  { id: 'helpful', label: 'Answer was helpful' },
  { id: 'unclear', label: 'Answer was unclear' },
  { id: 'incorrect_citation', label: 'Citation was incorrect' },
  { id: 'did_not_address', label: 'Did not address the question' },
  { id: 'other', label: 'Other feedback' },
];

export const FeedbackInline: React.FC<FeedbackInlineProps> = ({
  question,
  citedPages,
  insufficientInfo,
}) => {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>('helpful');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiJson('/api/student/feedback', {
        method: 'POST',
        body: JSON.stringify({
          type,
          comment: comment.trim(),
          questionSnippet: question.slice(0, 260),
          citedPages,
          insufficientInfo,
        }),
      });
      setSubmitted(true);
      setOpen(false);
    } catch {
      // ignore silently
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <span className="h-8 px-2.5 text-[12px] text-[#7FA88C] inline-flex items-center gap-1.5">
        <Check className="w-3.5 h-3.5" />
        <span>Feedback sent</span>
      </span>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="h-8 px-2.5 rounded-lg text-[12px] text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <Flag className="w-3.5 h-3.5" />
        <span>Feedback</span>
      </button>

      {open && (
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-10 left-0 z-40 w-[290px] max-w-[85vw] bg-[#20202A] border border-[#34313B] rounded-xl p-3.5 shadow-2xl space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-[#F4F0F1]">Send feedback</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close feedback"
              className="p-0.5 text-[#77717C] hover:text-[#F4F0F1] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <label htmlFor="fb-type" className="sr-only">
            Feedback category
          </label>
          <select
            id="fb-type"
            value={type}
            onChange={(e) => setType(e.target.value as FeedbackType)}
            className="w-full h-9 px-2.5 rounded-lg bg-[#14141B] border border-[#34313B] text-[12.5px] text-[#F4F0F1] focus:border-[#C98F9D] focus:outline-none"
          >
            {FEEDBACK_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional note (kept anonymous)…"
            className="w-full resize-none rounded-lg bg-[#14141B] border border-[#34313B] p-2 text-[12.5px] text-[#F4F0F1] placeholder:text-[#77717C] focus:border-[#C98F9D] focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full h-8 rounded-lg bg-[#C98F9D] hover:bg-[#D9A6B1] text-[#111116] text-[12px] font-medium cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Sending…' : 'Submit anonymous feedback'}
          </button>
        </form>
      )}
    </div>
  );
};
