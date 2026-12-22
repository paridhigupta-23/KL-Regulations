import React, { useEffect, useState } from 'react';
import { Bell, Check, X } from 'lucide-react';
import { apiFetch, apiJson } from '../utils/api';

interface ClientNotification {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning';
  createdAt: string;
  read: boolean;
}

export const NotificationPopover: React.FC<{ align?: 'left' | 'right' }> = ({ align = 'right' }) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ClientNotification[]>([]);

  const loadNotifications = async () => {
    try {
      const data = await apiJson<{ notifications: ClientNotification[] }>('/api/notifications');
      setItems(data.notifications);
    } catch {
      // ignore silently
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const unreadCount = items.filter((n) => !n.read).length;

  const markRead = async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) loadNotifications();
        }}
        aria-label="Notifications"
        aria-expanded={open}
        className="h-9 px-2.5 rounded-lg border border-[#34313B] bg-[#20202A] hover:bg-[#282833] text-[#A8A1AA] hover:text-[#F4F0F1] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="font-mono text-[11px] text-[#C98F9D] tabular-nums">{unreadCount}</span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications list"
          className={`absolute top-11 ${
            align === 'right' ? 'right-0' : 'left-0'
          } w-[320px] max-w-[90vw] bg-[#20202A] border border-[#34313B] rounded-xl shadow-2xl z-50 overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-[#34313B] flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#F4F0F1]">Notifications</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close notifications"
              className="p-1 text-[#77717C] hover:text-[#F4F0F1] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-[320px] overflow-y-auto divide-y divide-[#34313B]/60">
            {items.length === 0 ? (
              <p className="p-4 text-[13px] text-[#77717C] text-center">No notifications yet.</p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  className={`p-3.5 text-[12.5px] ${n.read ? 'opacity-70' : 'bg-[#282833]/40'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-[#F4F0F1]">{n.title}</p>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        aria-label={`Mark ${n.title} read`}
                        className="text-[11px] text-[#C98F9D] hover:text-[#D9A6B1] inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Read
                      </button>
                    )}
                  </div>
                  <p className="text-[#A8A1AA] mt-1 leading-relaxed">{n.message}</p>
                  <p className="text-[11px] font-mono text-[#77717C] mt-1.5 tabular-nums">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
