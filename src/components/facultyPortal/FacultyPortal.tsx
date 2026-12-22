import React, { useCallback, useEffect, useState } from 'react';
import { ChevronRight, ExternalLink, FileText, Menu } from 'lucide-react';
import type { AuthUser, FacultyOverviewPayload } from '../../types/platform';
import { apiJson } from '../../utils/api';
import { NotificationPopover } from '../NotificationPopover';
import { AnswerAuditView } from './AnswerAuditView';
import { CommandCentreView } from './CommandCentreView';
import { EvaluationLabView } from './EvaluationLabView';
import { FACULTY_NAV_LABELS, FacultySidebar, type FacultyTab } from './FacultySidebar';
import { KnowledgeBaseView } from './KnowledgeBaseView';
import { KnowledgeGapsView } from './KnowledgeGapsView';
import { RetrievalInspectorView } from './RetrievalInspectorView';
import { SystemActivityView } from './SystemActivityView';

interface FacultyPortalProps {
  user: AuthUser;
  onSignOut: () => void;
}

export const FacultyPortal: React.FC<FacultyPortalProps> = ({ user, onSignOut }) => {
  const [activeTab, setActiveTab] = useState<FacultyTab>('command_centre');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [overview, setOverview] = useState<FacultyOverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Cross-view handoff context
  const [inspectorTraceId, setInspectorTraceId] = useState<string | null>(null);
  const [inspectorQuery, setInspectorQuery] = useState<string | null>(null);
  const [auditTraceId, setAuditTraceId] = useState<string | null>(null);

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await apiJson<FacultyOverviewPayload>('/api/faculty/overview');
      setOverview(data);
    } catch (err) {
      setOverviewError(
        err instanceof Error ? err.message : 'Unable to load faculty overview data.'
      );
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const handleInspectTrace = (traceId: string) => {
    setInspectorQuery(null);
    setInspectorTraceId(traceId);
    setActiveTab('retrieval_inspector');
  };

  const handleRunQueryInInspector = (question: string) => {
    setInspectorTraceId(null);
    setInspectorQuery(question);
    setActiveTab('retrieval_inspector');
  };

  const handleOpenAuditForTrace = (traceId: string) => {
    setAuditTraceId(traceId);
    setActiveTab('answer_audit');
  };

  const clearInspectorInitial = useCallback(() => {
    setInspectorTraceId(null);
    setInspectorQuery(null);
  }, []);

  const clearAuditInitial = useCallback(() => {
    setAuditTraceId(null);
  }, []);

  return (
    <div className="min-h-screen flex bg-[#111116] text-[#F4F0F1]">
      <FacultySidebar
        user={user}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        openGapCount={overview?.counts.openKnowledgeGaps ?? 0}
        unreviewedFeedbackCount={overview?.counts.unreviewedFeedbackCount ?? 0}
        onSignOut={onSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Crisp analytical breadcrumb header */}
        <header className="h-14 sticky top-0 z-30 bg-[#111116]/90 backdrop-blur-sm border-b border-[#34313B] px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open faculty navigation"
              className="md:hidden w-9 h-9 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-[12.5px] min-w-0">
              <span className="text-[#7E7884] hidden sm:inline">Faculty Intelligence</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#7E7884] hidden sm:inline shrink-0" aria-hidden="true" />
              <span className="text-[#F4F0F1] font-medium truncate">
                {FACULTY_NAV_LABELS[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/api/source-pdf"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 text-[12px] font-mono text-[#A8A1AA] hover:text-[#C98F9D] transition-colors"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              KLH_Document.pdf
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <NotificationPopover />
          </div>
        </header>

        {/* Main workspace canvas */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'command_centre' && (
            <CommandCentreView
              overview={overview}
              loading={overviewLoading}
              error={overviewError}
              onRetry={fetchOverview}
              onNavigate={setActiveTab}
              onInspectTrace={handleInspectTrace}
            />
          )}
          {activeTab === 'knowledge_base' && <KnowledgeBaseView />}
          {activeTab === 'retrieval_inspector' && (
            <RetrievalInspectorView
              initialTraceId={inspectorTraceId}
              initialQuery={inspectorQuery}
              onClearInitial={clearInspectorInitial}
              onOpenAudit={handleOpenAuditForTrace}
            />
          )}
          {activeTab === 'answer_audit' && (
            <AnswerAuditView
              initialTraceId={auditTraceId}
              onClearInitial={clearAuditInitial}
              onOpenInspector={handleInspectTrace}
            />
          )}
          {activeTab === 'evaluation_lab' && (
            <EvaluationLabView onRunInInspector={handleRunQueryInInspector} />
          )}
          {activeTab === 'knowledge_gaps' && <KnowledgeGapsView />}
          {activeTab === 'system_activity' && <SystemActivityView overview={overview} />}
        </main>
      </div>
    </div>
  );
};
