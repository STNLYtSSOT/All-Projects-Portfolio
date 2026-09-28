import { useState } from 'react';
import type { NotificationRow } from './useNotifications';

interface NotificationPanelProps {
  isDarkMode: boolean;
  notifications: NotificationRow[];
  isLoading: boolean;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onClose: () => void;
}

const CATEGORY_META: Record<string, { icon: string; color: string }> = {
  dues_logged: { icon: '💰', color: 'text-emerald-400' },
  dues_removed: { icon: '↩️', color: 'text-amber-400' },
  portfolio_logged: { icon: '📈', color: 'text-sky-400' },
  document_uploaded: { icon: '📄', color: 'text-indigo-400' },
  ledger_updated: { icon: '📊', color: 'text-purple-400' },
  member_removed: { icon: '🚫', color: 'text-rose-400' },
  new_message: { icon: '💬', color: 'text-cyan-400' },
};

function formatRelativeTime(isoDate: string, nowMs: number): string {
  const diffMins = Math.floor((nowMs - new Date(isoDate).getTime()) / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

export default function NotificationPanel({
  isDarkMode, notifications, isLoading, onMarkAsRead, onMarkAllAsRead, onClose,
}: NotificationPanelProps) {
  // Captured exactly once when the panel opens using a lazy initial state.
  // This correctly avoids the "impure function during render" issue.
  const [nowMs] = useState(() => Date.now());

  return (
    <div
      className={`absolute right-0 top-full mt-2 w-80 sm:w-96 max-h-[70vh] overflow-hidden rounded-2xl border shadow-2xl z-50 flex flex-col ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-inherit shrink-0">
        <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Notifications</h3>
        <div className="flex items-center gap-3">
          {notifications.some(n => !n.is_read) && (
            <button type="button" onClick={onMarkAllAsRead} className="text-[10px] font-semibold text-indigo-400 hover:underline cursor-pointer">
              Mark all read
            </button>
          )}
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-300 cursor-pointer">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      </div>

      <div className="overflow-y-auto flex-1">
        {isLoading ? (
          <p className="text-xs text-slate-500 text-center py-8">Loading...</p>
        ) : notifications.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-8">You're all caught up.</p>
        ) : (
          <div className="divide-y divide-slate-800/40">
            {notifications.map((n) => {
              const meta = CATEGORY_META[n.category] || { icon: '🔔', color: 'text-slate-400' };
              return (
                <div
                  key={n.id}
                  onClick={() => !n.is_read && onMarkAsRead(n.id)}
                  className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${!n.is_read ? (isDarkMode ? 'bg-indigo-500/5 hover:bg-indigo-500/10' : 'bg-indigo-50 hover:bg-indigo-100') : 'hover:bg-slate-500/5'}`}
                >
                  <span className={`text-base shrink-0 ${meta.color}`}>{meta.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-800'} ${!n.is_read ? 'font-semibold' : ''}`}>{n.message}</p>
                    <p className="text-[10px] text-slate-500 mt-1">{formatRelativeTime(n.created_at, nowMs)}</p>
                  </div>
                  {!n.is_read && <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0 mt-1" />}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}