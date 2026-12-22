import React from 'react';
import {
  Activity,
  Bookmark,
  BookOpen,
  ClipboardCheck,
  Compass,
  Home,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import type { AuthUser } from '../../types/platform';

export type StudentViewId =
  | 'overview'
  | 'ask'
  | 'library'
  | 'journey'
  | 'saved'
  | 'activity'
  | 'evaluation';

export const STUDENT_NAV_ITEMS: Array<{
  id: StudentViewId;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'ask', label: 'Ask KLH AI', icon: MessageSquare },
  { id: 'library', label: 'Regulations Library', icon: BookOpen },
  { id: 'journey', label: 'Academic Journey', icon: Compass },
  { id: 'saved', label: 'Saved Answers', icon: Bookmark },
  { id: 'activity', label: 'My Activity', icon: Activity },
  { id: 'evaluation', label: 'Evaluation Demo', icon: ClipboardCheck },
];

interface StudentSidebarProps {
  activeView: StudentViewId;
  collapsed: boolean;
  mobileOpen: boolean;
  savedCount: number;
  user: AuthUser;
  onSelect: (view: StudentViewId) => void;
  onNewChat: () => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export const StudentSidebar: React.FC<StudentSidebarProps> = ({
  activeView,
  collapsed,
  mobileOpen,
  savedCount,
  user,
  onSelect,
  onNewChat,
  onToggleCollapse,
  onCloseMobile,
  onOpenSettings,
  onSignOut,
}) => {
  const handleSelect = (id: StudentViewId) => {
    onSelect(id);
    onCloseMobile();
  };

  const renderInner = (isMobile: boolean) => {
    const narrow = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-[#17171F] border-r border-[#34313B]">
        {/* Brand Header */}
        <div
          className={`h-16 px-4 flex items-center shrink-0 border-b border-[#34313B]/70 ${
            narrow ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!narrow && (
            <button
              type="button"
              onClick={() => handleSelect('overview')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="w-7 h-7 rounded-md bg-[#282833] border border-[#34313B] inline-flex items-center justify-center text-[#C98F9D] font-mono text-[11px] font-semibold shrink-0"
              >
                KC
              </span>
              <div className="min-w-0 leading-tight">
                <p className="text-[13px] font-semibold tracking-[0.04em] text-[#F4F0F1] truncate">
                  KLH COMPANION
                </p>
                <p className="text-[11px] text-[#7E7884] truncate">Student Workspace</p>
              </div>
            </button>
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
              aria-label={narrow ? 'Expand sidebar' : 'Collapse sidebar'}
              className="w-8 h-8 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              {narrow ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Primary Quick Action */}
        <div className="px-3 pt-4 pb-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            aria-label="New conversation"
            title={narrow ? 'New conversation' : undefined}
            className={`w-full h-10 rounded-lg bg-[#C98F9D] hover:bg-[#D9A6B1] text-[#111116] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              narrow ? 'px-0' : 'px-3.5'
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.2] shrink-0" />
            {!narrow && <span>Ask a Question</span>}
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Student navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {STUDENT_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                title={narrow ? item.label : undefined}
                className={`w-full h-10 rounded-lg inline-flex items-center transition-colors cursor-pointer ${
                  narrow ? 'justify-center px-0' : 'justify-between px-3 gap-2.5'
                } ${
                  active
                    ? 'bg-[#282833] text-[#F4F0F1] font-medium'
                    : 'text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-[#C98F9D]' : 'text-[#7E7884]'}`}
                  />
                  {!narrow && <span className="text-[13.5px] truncate">{item.label}</span>}
                </span>
                {!narrow && item.id === 'saved' && savedCount > 0 && (
                  <span className="font-mono text-[11px] text-[#7E7884] tabular-nums">
                    {savedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Profile & Controls */}
        <div className="p-3 border-t border-[#34313B]/70 space-y-1 shrink-0">
          {!narrow && (
            <div className="px-2.5 py-2 mb-1">
              <p className="text-[13px] font-medium text-[#F4F0F1] truncate">{user.name}</p>
              <p className="text-[11.5px] text-[#7E7884] truncate">
                Student · {user.department || 'Y25 B.Tech. AI & DS'}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            title={narrow ? 'Privacy & settings' : undefined}
            className={`w-full h-9 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] inline-flex items-center text-[12.5px] transition-colors cursor-pointer ${
              narrow ? 'justify-center px-0' : 'px-2.5 gap-2.5'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {!narrow && <span>Privacy &amp; Settings</span>}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title={narrow ? 'Sign out' : undefined}
            className={`w-full h-9 rounded-lg text-[#A8A1AA] hover:text-[#C97878] hover:bg-[#20202A] inline-flex items-center text-[12.5px] transition-colors cursor-pointer ${
              narrow ? 'justify-center px-0' : 'px-2.5 gap-2.5'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!narrow && <span>Sign out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden md:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        {renderInner(false)}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Student navigation"
        >
          <div className="fixed inset-0 bg-black/65 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative w-[272px] max-w-[82vw] h-full">{renderInner(true)}</div>
        </div>
      )}
    </>
  );
};
