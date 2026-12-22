import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  MessageSquare,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { SavedAnswerRecord } from '../../types/platform';
import { groupConversationsByDate, type ConversationRecord } from '../../utils/conversations';
import { Button, ConfirmDialog, EmptyState, Input, SegmentedTabs } from '../ui/Primitives';

interface StudentActivityViewProps {
  conversations: ConversationRecord[];
  savedAnswers: SavedAnswerRecord[];
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenSaved: () => void;
  onNewChat: () => void;
}

export const StudentActivityView: React.FC<StudentActivityViewProps> = ({
  conversations,
  savedAnswers,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onOpenSaved,
  onNewChat,
}) => {
  const [tab, setTab] = useState<'conversations' | 'saved'>('conversations');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ConversationRecord | null>(null);

  const filteredConvs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, query]);

  const buckets = useMemo(() => groupConversationsByDate(filteredConvs), [filteredConvs]);

  const filteredSaved = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return savedAnswers;
    return savedAnswers.filter(
      (s) =>
        s.question.toLowerCase().includes(q) ||
        s.answer.toLowerCase().includes(q)
    );
  }, [savedAnswers, query]);

  const commitRename = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) onRenameConversation(id, trimmed);
    setEditingId(null);
    setDraftTitle('');
  };

  return (
    <div className="w-full max-w-[1000px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-10 space-y-8">
      <header className="pb-6 border-b border-[#34313B] flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-[12px] font-medium text-[#C98F9D]">
            My Activity · Private to your account
          </p>
          <h1 className="text-[clamp(1.75rem,3vw,2.3rem)] font-semibold tracking-[-0.025em] text-[#F4F0F1]">
            Recent questions &amp; saved items
          </h1>
          <p className="text-[14.5px] text-[#A8A1AA] max-w-[60ch]">
            Manage your conversation history privately. Other students cannot see your activity, and
            faculty never have access to your private chat transcripts.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={onNewChat}>
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New conversation</span>
        </Button>
      </header>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SegmentedTabs
          ariaLabel="Activity section"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'conversations', label: 'Conversations', count: conversations.length },
            { value: 'saved', label: 'Saved answers', count: savedAnswers.length },
          ]}
        />

        <div className="relative w-full sm:w-[300px]">
          <Search
            className="w-4 h-4 text-[#7E7884] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="activity-search" className="sr-only">
            Search your activity
          </label>
          <Input
            id="activity-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter activity…"
            className="pl-9 h-9"
          />
        </div>
      </div>

      {tab === 'conversations' ? (
        filteredConvs.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="w-6 h-6" />}
            title={conversations.length === 0 ? 'No conversations yet' : 'No matching conversations'}
            description={
              conversations.length === 0
                ? 'Start asking questions about KLH academic regulations and they will appear here privately.'
                : 'Try clearing your search filter.'
            }
            action={
              <Button variant="primary" size="sm" onClick={onNewChat}>
                Ask your first question
              </Button>
            }
          />
        ) : (
          <div className="space-y-8">
            {buckets.map((bucket) => (
              <section key={bucket.label} className="space-y-2">
                <h2 className="text-[12px] font-medium text-[#7E7884] pb-1.5 border-b border-[#34313B]">
                  {bucket.label}
                </h2>
                <div className="divide-y divide-[#34313B]/60">
                  {bucket.items.map((conv) => {
                    const userMsgs = conv.messages.filter((m) => m.role === 'user').length;
                    const isEditing = editingId === conv.id;
                    return (
                      <div
                        key={conv.id}
                        className="py-3.5 flex items-center justify-between gap-3"
                      >
                        {isEditing ? (
                          <div className="flex-1 flex items-center gap-2">
                            <Input
                              type="text"
                              value={draftTitle}
                              autoFocus
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename(conv.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="h-9"
                            />
                            <button
                              type="button"
                              onClick={() => commitRename(conv.id)}
                              aria-label="Save conversation title"
                              className="w-9 h-9 rounded-lg bg-[#C98F9D] text-[#111116] inline-flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel rename"
                              className="w-9 h-9 rounded-lg bg-[#20202A] border border-[#34313B] text-[#A8A1AA] inline-flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onSelectConversation(conv.id)}
                              className="flex-1 min-w-0 text-left cursor-pointer group"
                            >
                              <p className="text-[14.5px] font-medium text-[#F4F0F1] group-hover:text-[#C98F9D] truncate transition-colors">
                                {conv.title}
                              </p>
                              <p className="text-[12px] text-[#7E7884] mt-0.5 tabular-nums">
                                {userMsgs} question{userMsgs === 1 ? '' : 's'} · Updated{' '}
                                {new Date(conv.updatedAt).toLocaleString()}
                              </p>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(conv.id);
                                  setDraftTitle(conv.title);
                                }}
                                aria-label={`Rename ${conv.title}`}
                                className="w-8 h-8 rounded-lg text-[#7E7884] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(conv)}
                                aria-label={`Delete ${conv.title}`}
                                className="w-8 h-8 rounded-lg text-[#7E7884] hover:text-[#C97878] hover:bg-[#20202A] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )
      ) : filteredSaved.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="w-6 h-6" />}
          title="No saved answers"
          description="Save helpful answers in Ask KLH AI to review them here along with their exact PDF citations."
          action={
            <Button variant="secondary" size="sm" onClick={onOpenSaved}>
              Open Saved Answers
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-[#34313B]/60">
          {filteredSaved.map((item) => {
            const pages = Array.from(new Set(item.citations.map((c) => c.pageNumber))).sort(
              (a, b) => a - b
            );
            return (
              <button
                key={item.id}
                type="button"
                onClick={onOpenSaved}
                className="w-full py-3.5 text-left flex items-center justify-between gap-4 hover:text-[#C98F9D] transition-colors cursor-pointer group"
              >
                <div className="min-w-0">
                  <p className="text-[14.5px] font-medium text-[#F4F0F1] group-hover:text-[#C98F9D] truncate">
                    {item.question}
                  </p>
                  <p className="text-[12px] text-[#7E7884] mt-0.5 tabular-nums">
                    {pages.length ? `Pages ${pages.join(', ')}` : 'No pages'} · Saved{' '}
                    {new Date(item.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <Bookmark className="w-4 h-4 text-[#C98F9D] shrink-0" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete conversation?"
        description={
          deleteTarget
            ? `Permanently remove "${deleteTarget.title}" from your private conversation history? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteConversation(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
