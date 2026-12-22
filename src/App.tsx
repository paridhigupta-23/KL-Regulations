import { useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import { AuthLandingView } from './components/AuthLandingView';
import { FacultyPortal } from './components/facultyPortal/FacultyPortal';
import { NotificationPopover } from './components/NotificationPopover';
import { StudentSettingsModal } from './components/student/StudentSettingsModal';
import { AcademicJourneyView } from './components/studentPortal/AcademicJourneyView';
import { EvaluationDemoView } from './components/studentPortal/EvaluationDemoView';
import { RegulationsLibraryView } from './components/studentPortal/RegulationsLibraryView';
import { SavedAnswersView } from './components/studentPortal/SavedAnswersView';
import { StudentActivityView } from './components/studentPortal/StudentActivityView';
import { StudentAskView } from './components/studentPortal/StudentAskView';
import { StudentOverviewView } from './components/studentPortal/StudentOverviewView';
import { StudentSidebar, type StudentViewId } from './components/studentPortal/StudentSidebar';
import { hydrateRegulationsFromChunks, type HydratedRegulation } from './data/regulations';
import type { AuthUser, SavedAnswerRecord } from './types/platform';
import type {
  ChatMessage,
  ChunkRecord,
  ConversationTurn,
  RagResponse,
  SystemStatus,
  VerifiedCitation,
} from './types/rag';
import { apiFetch, apiJson, setAuthToken } from './utils/api';
import {
  createConversation,
  generateConversationTitle,
  type ConversationRecord,
  type RegulationContext,
} from './utils/conversations';

const SIDEBAR_COLLAPSE_KEY = 'klh_companion_sidebar_collapsed';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [chunks, setChunks] = useState<ChunkRecord[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(true);

  const [activeView, setActiveView] = useState<StudentViewId>('overview');
  const [selectedRegulationId, setSelectedRegulationId] = useState<string | null>(null);

  // Private per-user server-persisted workspace state (loaded after auth)
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [savedAnswers, setSavedAnswers] = useState<SavedAnswerRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [pendingContext, setPendingContext] = useState<RegulationContext | undefined>(undefined);

  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [activeSourceId, setActiveSourceId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(sidebarCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  // Public read-only handbook metadata & chunks
  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: SystemStatus) => setStatus(data))
      .catch(() => {
        // Leave status null gracefully if server is initializing
      });

    fetch('/api/document/chunks')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load indexed regulations');
        return res.json();
      })
      .then((payload: { chunks?: ChunkRecord[] }) => {
        if (Array.isArray(payload.chunks)) {
          setChunks(payload.chunks);
        }
      })
      .catch(() => {
        // Leave chunks empty gracefully
      })
      .finally(() => {
        setLoadingChunks(false);
      });
  }, []);

  // Load private student conversations & saved answers on sign-in
  useEffect(() => {
    if (!user || user.role !== 'student') {
      setConversations([]);
      setSavedAnswers([]);
      setActiveConvId(null);
      setSelectedMessageId(null);
      setActiveSourceId(null);
      return;
    }

    let active = true;
    apiJson<{ conversations: ConversationRecord[] }>('/api/student/conversations')
      .then((res) => {
        if (active && Array.isArray(res.conversations)) {
          setConversations(res.conversations);
        }
      })
      .catch(() => {
        // Start with empty list if fetch fails
      });

    apiJson<{ savedAnswers: SavedAnswerRecord[] }>('/api/student/saved-answers')
      .then((res) => {
        if (active && Array.isArray(res.savedAnswers)) {
          setSavedAnswers(res.savedAnswers);
        }
      })
      .catch(() => {
        // Ignore gracefully
      });

    return () => {
      active = false;
    };
  }, [user]);

  const regulations = useMemo(() => hydrateRegulationsFromChunks(chunks), [chunks]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [conversations, activeConvId]
  );

  const currentMessages = activeConversation?.messages ?? [];
  const currentRegContext = activeConversation?.regulationContext ?? pendingContext;

  const persistConversation = async (conv: ConversationRecord) => {
    if (!user || user.role !== 'student') return;
    try {
      await apiFetch('/api/student/conversations', {
        method: 'POST',
        body: JSON.stringify({
          id: conv.id,
          title: conv.title,
          createdAt: conv.createdAt,
          updatedAt: conv.updatedAt,
          messages: conv.messages.filter((m) => !m.isLoading),
          regulationContext: conv.regulationContext,
        }),
      });
    } catch {
      // Keep UI responsive even if background sync fails
    }
  };

  const handleAuthenticated = (authedUser: AuthUser, token: string) => {
    setAuthToken(token);
    setUser(authedUser);
    setActiveView('overview');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeView, user?.id]);

  const handleSignOut = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    setSettingsOpen(false);
    setMobileMenuOpen(false);
    setActiveConvId(null);
    setSelectedMessageId(null);
    setActiveSourceId(null);
    setSelectedRegulationId(null);
    setConversations([]);
    setSavedAnswers([]);
  };

  const executeQuery = async (
    targetConvId: string,
    question: string,
    history: ConversationTurn[],
    replaceAssistantId?: string
  ) => {
    const now = new Date().toISOString();
    const userMsgId = `u_${Date.now()}`;
    const assistantMsgId = replaceAssistantId ?? `a_${Date.now() + 1}`;

    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== targetConvId) return conv;
        if (replaceAssistantId) {
          return {
            ...conv,
            updatedAt: now,
            messages: conv.messages.map((m) =>
              m.id === replaceAssistantId
                ? { ...m, content: '', rag: undefined, error: undefined, isLoading: true, timestamp: now }
                : m
            ),
          };
        }
        const isFirstUserMessage = conv.messages.filter((m) => m.role === 'user').length === 0;
        const nextTitle = isFirstUserMessage ? generateConversationTitle(question) : conv.title;
        return {
          ...conv,
          title: nextTitle,
          updatedAt: now,
          messages: [
            ...conv.messages,
            { id: userMsgId, role: 'user', content: question, timestamp: now },
            { id: assistantMsgId, role: 'assistant', content: '', timestamp: now, isLoading: true },
          ],
        };
      })
    );

    setIsBusy(true);

    try {
      const response = await apiFetch('/api/ask', {
        method: 'POST',
        body: JSON.stringify({
          question,
          topK: 8,
          history,
          enableRerank: true,
        }),
      });

      const payload = (await response.json()) as RagResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || `Request failed with status ${response.status}`);
      }

      const doneTime = new Date().toISOString();
      let updatedConvToPersist: ConversationRecord | null = null;
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== targetConvId) return conv;
          const nextConv: ConversationRecord = {
            ...conv,
            updatedAt: doneTime,
            messages: conv.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: payload.answer,
                    rag: payload,
                    isLoading: false,
                    error: undefined,
                    timestamp: doneTime,
                  }
                : m
            ),
          };
          updatedConvToPersist = nextConv;
          return nextConv;
        })
      );

      if (updatedConvToPersist) {
        void persistConversation(updatedConvToPersist);
      }

      setSelectedMessageId(assistantMsgId);
      setActiveSourceId(payload.citations[0]?.sourceId ?? null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach the assistant server.';
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== targetConvId) return conv;
          return {
            ...conv,
            updatedAt: new Date().toISOString(),
            messages: conv.messages.map((m) =>
              m.id === assistantMsgId
                ? { ...m, isLoading: false, error: message }
                : m
            ),
          };
        })
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleAsk = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || isBusy) return;

    let conv = conversationsRef.current.find((c) => c.id === activeConvId) ?? null;
    if (!conv || activeView !== 'ask') {
      const fresh = createConversation(activeView === 'overview' ? undefined : pendingContext);
      setConversations((prev) => [fresh, ...prev]);
      setActiveConvId(fresh.id);
      setPendingContext(undefined);
      conv = fresh;
    }

    const history: ConversationTurn[] = conv.messages
      .filter((m) => !m.isLoading && !m.error && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, 500),
      }));

    setActiveView('ask');
    await executeQuery(conv.id, trimmed, history);
  };

  const handleRegenerate = async (assistantMessageId: string) => {
    if (isBusy || !activeConversation) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;
    const priorMessages = activeConversation.messages.slice(0, idx);
    const prevUser = [...priorMessages].reverse().find((m) => m.role === 'user');
    if (!prevUser) return;

    const history: ConversationTurn[] = priorMessages
      .slice(0, priorMessages.indexOf(prevUser))
      .filter((m) => !m.isLoading && !m.error && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 500) }));

    await executeQuery(activeConversation.id, prevUser.content, history, assistantMessageId);
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setPendingContext(undefined);
    setSelectedMessageId(null);
    setActiveSourceId(null);
    setActiveView('ask');
  };

  const handleSelectConversation = (id: string) => {
    setActiveConvId(id);
    setPendingContext(undefined);
    const target = conversations.find((c) => c.id === id);
    const lastRagMsg = target ? [...target.messages].reverse().find((m) => m.rag) : undefined;
    setSelectedMessageId(lastRagMsg?.id ?? null);
    setActiveSourceId(lastRagMsg?.rag?.citations[0]?.sourceId ?? null);
    setActiveView('ask');
  };

  const handleRenameConversation = (id: string, newTitle: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c))
    );
    void apiFetch(`/api/student/conversations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: newTitle }),
    });
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConvId === id) {
      setActiveConvId(null);
      setSelectedMessageId(null);
      setActiveSourceId(null);
    }
    void apiFetch(`/api/student/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  };

  const handleOpenRegulation = (id: string) => {
    setSelectedRegulationId(id);
    setActiveView('library');
  };

  const handleAskFromRegulation = async (reg: HydratedRegulation) => {
    if (isBusy) return;
    const context: RegulationContext = {
      id: reg.id,
      title: reg.title,
      pageLabel: reg.pageLabel,
      pdfPage: reg.firstPdfPage,
      suggestedQuestion: reg.suggestedQuestion,
    };
    const fresh = createConversation(context);
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setPendingContext(undefined);
    setSelectedMessageId(null);
    setActiveSourceId(null);
    setActiveView('ask');
    await executeQuery(fresh.id, reg.suggestedQuestion, []);
  };

  const handleSaveAnswer = async (
    question: string,
    answer: string,
    citations: VerifiedCitation[]
  ) => {
    const res = await apiJson<{ item: SavedAnswerRecord }>('/api/student/saved-answers', {
      method: 'POST',
      body: JSON.stringify({ question, answer, citations }),
    });
    setSavedAnswers((prev) => [res.item, ...prev]);
  };

  const handleDeleteSavedAnswer = (id: string) => {
    setSavedAnswers((prev) => prev.filter((i) => i.id !== id));
    void apiFetch(`/api/student/saved-answers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  };

  const handleSelectStudentView = (view: StudentViewId) => {
    if (view === 'ask' && !activeConvId) {
      setSelectedMessageId(null);
      setActiveSourceId(null);
    }
    if (view === 'library') {
      setSelectedRegulationId(null);
    }
    setActiveView(view);
  };

  // Unauthenticated → Split-screen Role Auth Screen
  if (!user) {
    return <AuthLandingView onAuthenticated={handleAuthenticated} />;
  }

  // Faculty Role → Dedicated Academic Intelligence & Review Console
  if (user.role === 'faculty') {
    return <FacultyPortal user={user} onSignOut={() => void handleSignOut()} />;
  }

  // Student Role → Dedicated Academic Companion Workspace
  const isFullHeightView = activeView === 'ask';

  return (
    <div className="min-h-screen flex bg-[#111116] text-[#F4F0F1]">
      <StudentSidebar
        activeView={activeView}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        savedCount={savedAnswers.length}
        user={user}
        onSelect={handleSelectStudentView}
        onNewChat={handleNewChat}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1 min-w-0 flex flex-col bg-[#111116] min-h-screen">
        {/* Clean editorial top header */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-[#111116]/90 backdrop-blur-sm border-b border-[#34313B] flex items-center justify-between gap-3 shrink-0 md:h-12 md:border-b-[#34313B]/60">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden w-9 h-9 rounded-lg text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveView('overview')}
              className="md:hidden text-[13.5px] font-semibold tracking-[0.06em] uppercase text-[#F4F0F1] cursor-pointer"
            >
              KLH Companion
            </button>

            <span className="hidden md:inline text-[12px] font-mono text-[#7E7884] truncate">
              KLH_Document.pdf · Y25 B.Tech. AI & Data Science · pp. 2–29
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationPopover />
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Start new chat"
              className="md:hidden w-9 h-9 rounded-lg bg-[#C98F9D] text-[#111116] inline-flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.2]" />
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main
          className={`flex-1 min-w-0 min-h-0 flex flex-col ${
            isFullHeightView ? 'h-[calc(100vh-56px)] md:h-[calc(100vh-48px)] overflow-hidden' : ''
          }`}
        >
          {activeView === 'overview' && (
            <StudentOverviewView
              user={user}
              regulations={regulations}
              loadingRegulations={loadingChunks}
              status={status}
              conversations={conversations}
              savedAnswers={savedAnswers}
              onAskQuestion={(q) => void handleAsk(q)}
              onSelectConversation={handleSelectConversation}
              onOpenRegulation={handleOpenRegulation}
              onOpenLibrary={() => {
                setSelectedRegulationId(null);
                setActiveView('library');
              }}
              onOpenJourney={() => setActiveView('journey')}
              onOpenSaved={() => setActiveView('saved')}
              onOpenActivity={() => setActiveView('activity')}
              onOpenEvaluation={() => setActiveView('evaluation')}
            />
          )}

          {activeView === 'ask' && (
            <StudentAskView
              messages={currentMessages}
              status={status}
              selectedMessageId={selectedMessageId}
              activeSourceId={activeSourceId}
              isBusy={isBusy}
              regulationContext={currentRegContext}
              onAsk={(q) => void handleAsk(q)}
              onRegenerate={(id) => void handleRegenerate(id)}
              onSelectMessage={(id) => {
                setSelectedMessageId(id);
                const target = currentMessages.find((m: ChatMessage) => m.id === id);
                if (target?.rag?.citations.length) {
                  setActiveSourceId(target.rag.citations[0].sourceId);
                }
              }}
              onSelectSource={(msgId, sourceId) => {
                setSelectedMessageId(msgId);
                setActiveSourceId(sourceId);
              }}
              onOpenRegulation={handleOpenRegulation}
              onSaveAnswer={handleSaveAnswer}
            />
          )}

          {activeView === 'library' && (
            <RegulationsLibraryView
              regulations={regulations}
              loading={loadingChunks}
              selectedRegulationId={selectedRegulationId}
              onSelectRegulation={setSelectedRegulationId}
              onAskFromRegulation={(reg) => void handleAskFromRegulation(reg)}
            />
          )}

          {activeView === 'journey' && (
            <AcademicJourneyView
              regulations={regulations}
              loading={loadingChunks}
              onOpenRegulation={handleOpenRegulation}
              onAskQuestion={(q) => void handleAsk(q)}
            />
          )}

          {activeView === 'saved' && (
            <SavedAnswersView
              items={savedAnswers}
              onDelete={handleDeleteSavedAnswer}
              onAskFollowUp={(q) => void handleAsk(q)}
              onGoToChat={() => handleNewChat()}
            />
          )}

          {activeView === 'activity' && (
            <StudentActivityView
              conversations={conversations}
              savedAnswers={savedAnswers}
              onSelectConversation={handleSelectConversation}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={handleDeleteConversation}
              onOpenSaved={() => setActiveView('saved')}
              onNewChat={handleNewChat}
            />
          )}

          {activeView === 'evaluation' && (
            <EvaluationDemoView onOpenInChat={(q) => void handleAsk(q)} />
          )}
        </main>
      </div>

      <StudentSettingsModal
        isOpen={settingsOpen}
        user={user}
        onClose={() => setSettingsOpen(false)}
        onUserUpdated={(updated) => setUser(updated)}
        onSignOut={() => void handleSignOut()}
      />
    </div>
  );
}
