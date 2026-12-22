import React, { useState } from 'react';
import { LogOut, ShieldCheck, User, X } from 'lucide-react';
import type { AuthUser } from '../../types/platform';
import { apiJson } from '../../utils/api';

interface StudentSettingsModalProps {
  isOpen: boolean;
  user: AuthUser;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onSignOut: () => void;
}

export const StudentSettingsModal: React.FC<StudentSettingsModalProps> = ({
  isOpen,
  user,
  onClose,
  onUserUpdated,
  onSignOut,
}) => {
  const [shareTrace, setShareTrace] = useState(user.privacyShareAnonymizedTrace ?? true);
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const togglePrivacy = async () => {
    const next = !shareTrace;
    setShareTrace(next);
    setSaving(true);
    try {
      const payload = await apiJson<{ user: AuthUser }>('/api/auth/privacy', {
        method: 'PATCH',
        body: JSON.stringify({ shareAnonymizedTrace: next }),
      });
      onUserUpdated(payload.user);
    } catch {
      setShareTrace(!next);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profile and privacy settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] bg-[#20202A] border border-[#34313B] rounded-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#17171F] border border-[#34313B] flex items-center justify-center text-[#C98F9D]">
              <User className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-[17px] font-semibold text-[#F4F0F1]">{user.name}</h2>
              <p className="text-[12.5px] text-[#77717C]">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 text-[#77717C] hover:text-[#F4F0F1] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="pt-4 border-t border-[#34313B] space-y-3 text-[13px]">
          <div className="flex justify-between gap-2">
            <span className="text-[#77717C]">Role</span>
            <span className="font-mono text-[#F4F0F1] capitalize">{user.role}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#77717C]">Auth Mode</span>
            <span className="font-mono text-[#C98F9D]">Development / Demo</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#77717C]">Program</span>
            <span className="text-[#F4F0F1]">{user.department || 'Y25 B.Tech. AI & DS'}</span>
          </div>
        </div>

        {user.role === 'student' && (
          <div className="pt-4 border-t border-[#34313B] space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13.5px] font-medium text-[#F4F0F1] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#C98F9D]" />
                  <span>Anonymized retrieval quality trace</span>
                </p>
                <p className="text-[12px] text-[#A8A1AA] mt-0.5 leading-relaxed">
                  Allows faculty to inspect pipeline scores without ever sharing your name, email,
                  or private conversation history.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={shareTrace}
                disabled={saving}
                onClick={togglePrivacy}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                  shareTrace ? 'bg-[#C98F9D]' : 'bg-[#34313B]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-[#111116] transition-transform ${
                    shareTrace ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-[#34313B] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onSignOut}
            className="h-9 px-3.5 rounded-lg border border-[#C97878]/40 bg-[#C97878]/10 hover:bg-[#C97878]/20 text-[13px] font-medium text-[#F4F0F1] inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#C97878]" />
            <span>Sign out</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-[#282833] hover:bg-[#34313B] text-[13px] font-medium text-[#F4F0F1] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
