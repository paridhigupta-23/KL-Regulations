import React from 'react';
import {
  Activity,
  BarChart3,
  Database,
  FileSearch,
  FlaskConical,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AuthUser } from '../../types/platform';

export type FacultyTab =
  | 'command_centre'
  | 'knowledge_base'
  | 'retrieval_inspector'
  | 'answer_audit'
  | 'evaluation_lab'
  | 'knowledge_gaps'
  | 'system_activity';

export const FACULTY_NAV_LABELS: Record<FacultyTab, string> = {
  command_centre: 'Command Centre',
  knowledge_base: 'Knowledge Base',
  retrieval_inspector: 'Retrieval Inspector',
  answer_audit: 'Answer & Citation Audit',
  evaluation_lab: 'Evaluation Lab',
  knowledge_gaps: 'Knowledge Gaps',
  system_activity: 'System Activity',
};

interface NavItem {
  id: FacultyTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: number;
}

interface FacultySidebarProps {
  user: AuthUser;
  activeTab: FacultyTab;
  onSelectTab: (tab: FacultyTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  openGapCount?: number;
  unreviewedFeedbackCount?: number;
  onSignOut: () => void;
}

export const FacultySidebar: React.FC<FacultySidebarProps> = ({
  user,
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  openGapCount = 0,
  unreviewedFeedbackCount = 0,
  onSignOut,
}) => {
  const navGroups: Array<{ label: string; items: NavItem[] }> = [
    {
      label: 'Operations',
      items: [
        { id: 'command_centre', label: 'Command Centre', icon: LayoutDashboard },
        { id: 'knowledge_base', label: 'Knowledge Base', icon: Database },
      ],
    },
    {
      label: 'Verification & QA',
      items: [
        { id: 'retrieval_inspector', label: 'Retrieval Inspector', icon: FileSearch },
        { id: 'answer_audit', label: 'Answer & Citation Audit', icon: ShieldCheck },
        { id: 'evaluation_lab', label: 'Evaluation Lab', icon: FlaskConical },
      ],
    },
    {
      label: 'Governance',
      items: [
        {
          id: 'knowledge_gaps',
          label: 'Knowledge Gaps',
          icon: HelpCircle,
          badge: openGapCount > 0 ? openGapCount : undefined,
        },
        {
          id: 'system_activity',
          label: 'System Activity',
          icon: Activity,
          badge: unreviewedFeedbackCount > 0 ? unreviewedFeedbackCount : undefined,
        },
      ],
    },
  ];

  const handleSelect = (tab: FacultyTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const renderContent = (isMobile: boolean) => {
    const compact = !isMobile && collapsed;
    return (
      <div className="flex flex-col h-full bg-[#17171F] border-r border-[#34313B]">
        {/* Header / Wordmark */}
        <div
          className={`h-14 border-b border-[#34313B] flex items-center shrink-0 ${
            compact ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!compact && (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#C98F9D] shrink-0" aria-hidden="true" />
                <span className="text-[13px] font-semibold tracking-[0.06em] text-[#F4F0F1] uppercase truncate">
                  KLH Companion
                </span>
              </div>
              <p className="text-[11px] text-[#7E7884] truncate mt-0.5 pl-6">
                Faculty Intelligence
              </p>
            </div>
          )}

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="w-9 h-9 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              className="w-8 h-8 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              {compact ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        <nav aria-label="Faculty console navigation" className="flex-1 overflow-y-auto py-3 px-2.5 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label}>
              {!compact && (
                <p className="px-2.5 mb-1.5 text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#7E7884]">
                  {group.label}
                </p>
              )}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        title={compact ? item.label : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full h-10 rounded-lg flex items-center transition-colors cursor-pointer ${
                          compact ? 'justify-center px-0' : 'justify-between px-2.5 gap-2.5'
                        } ${
                          active
                            ? 'bg-[#282833] text-[#F4F0F1]'
                            : 'text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-[#C98F9D]' : 'text-[#7E7884]'
                            }`}
                          />
                          {!compact && (
                            <span className="text-[13px] font-medium truncate">{item.label}</span>
                          )}
                        </span>
                        {!compact && item.badge !== undefined && (
                          <span className="text-[11px] font-mono tabular-nums text-[#C98F9D] shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom Reviewer Identity + Sign Out */}
        <div className="border-t border-[#34313B] p-3 shrink-0">
          {!compact && (
            <div className="px-2 pb-2.5 mb-2 border-b border-[#34313B]/70">
              <p className="text-[12.5px] font-medium text-[#F4F0F1] truncate">{user.name}</p>
              <p className="text-[11px] text-[#7E7884] truncate font-mono">{user.email}</p>
              <p className="text-[11px] text-[#C98F9D] mt-0.5">Faculty Reviewer</p>
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            title={compact ? 'Sign out' : undefined}
            className={`w-full h-9 rounded-lg flex items-center text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] transition-colors cursor-pointer ${
              compact ? 'justify-center px-0' : 'gap-2.5 px-2.5'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!compact && <span className="text-[13px] font-medium">Sign out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop rail */}
      <aside
        className={`hidden md:block shrink-0 h-screen sticky top-0 transition-[width] duration-150 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[268px] max-w-[85vw] h-full">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
