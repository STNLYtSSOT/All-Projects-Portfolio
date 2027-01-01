import { useState } from 'react';
import Icon, { type IconName } from './Icon';
import type { NotificationRow } from './useNotifications';

interface NotificationPanelProps {
  isDarkMode: boolean;
  notifications: NotificationRow[];
  isLoading: boolean;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  /** Routes to the page the notification is about. */
  onNavigate: (notification: NotificationRow) => void;
  onClose: () => void;
}

const CATEGORY_META: Record<string, { icon: IconName; color: string; action: string }> = {
  dues_logged: { icon: 'card', color: 'text-emerald-400', action: 'View dues' },
  dues_removed: { icon: 'undo', color: 'text-amber-400', action: 'View dues' },
  portfolio_logged: { icon: 'trend', color: 'text-sky-400', action: 'View portfolio' },
  price_alert: { icon: 'trend', color: 'text-amber-400', action: 'View portfolio' },
  document_uploaded: { icon: 'document', color: 'text-indigo-400', action: 'View document' },
  document_deleted: { icon: 'trash', color: 'text-rose-400', action: 'View archive' },
  ledger_updated: { icon: 'bars', color: 'text-sky-400', action: 'View ledger' },
  member_removed: { icon: 'remove', color: 'text-rose-400', action: 'View members' },
  staff_two_factor: { icon: 'lock', color: 'text-amber-400', action: 'Open waiting room' },
  member_applied: { icon: 'person', color: 'text-emerald-400', action: 'View members' },
  account_approved: { icon: 'person', color: 'text-emerald-400', action: 'Open dashboard' },
  email_failed: { icon: 'mail', color: 'text-rose-400', action: 'Open dashboard' },
  backup_failed: { icon: 'undo', color: 'text-rose-400', action: 'View backups' },
  backup_late: { icon: 'undo', color: 'text-amber-400', action: 'View backups' },
  test: { icon: 'bell', color: 'text-indigo-400', action: 'Notification settings' },
  new_message: { icon: 'message', color: 'text-cyan-400', action: 'Open conversation' },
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
  isDarkMode, notifications, isLoading, onMarkAsRead, onMarkAllAsRead, onNavigate, onClose,
}: NotificationPanelProps) {
  // Captured exactly once when the panel opens using a lazy initial state.
  // This correctly avoids the "impure function during render" issue.
  const [nowMs] = useState(() => Date.now());

  const handleSelect = (n: NotificationRow) => {
    if (!n.is_read) onMarkAsRead(n.id);
    onClose();
    onNavigate(n);
  };

  return (
    // Phones: spans the screen under the sticky header (the bell wrapper is
    // not positioned there, so "top-full" and left/right insets resolve
    // against the header). From sm up: a dropdown anchored to the bell.
    <div
      className={`absolute left-3 right-3 top-full mt-2 sm:left-auto sm:right-0 sm:w-96 max-h-[75vh] overflow-hidden rounded-2xl border shadow-2xl z-50 flex flex-col ${isDarkMode ? 'bg-surface border-slate-800' : 'bg-white border-slate-200'}`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-inherit shrink-0">
        <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Notifications</h3>
        <div className="flex items-center gap-3">
          {notifications.some(n => !n.is_read) && (
            <button type="button" onClick={onMarkAllAsRead} className="text-2xs font-semibold text-indigo-400 hover:underline cursor-pointer">
              Mark all read
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close notifications" className="text-slate-500 hover:text-ink cursor-pointer">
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
          <div className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
            {notifications.map((n) => {
              const meta = CATEGORY_META[n.category] || { icon: 'bell' as const, color: 'text-slate-400', action: 'View' };
              return (
                <button
                  type="button"
                  key={n.id}
                  onClick={() => handleSelect(n)}
                  className={`w-full text-left flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${!n.is_read ? (isDarkMode ? 'bg-indigo-500/5 hover:bg-indigo-500/10' : 'bg-indigo-50 hover:bg-indigo-100') : 'hover:bg-slate-500/5'}`}
                >
                  <span className={`w-8 h-8 rounded-xl bg-raised grid place-items-center shrink-0 ${meta.color}`}><Icon name={meta.icon} /></span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs leading-relaxed wrap-break-word ${isDarkMode ? 'text-slate-200' : 'text-slate-800'} ${!n.is_read ? 'font-semibold' : ''}`}>{n.message}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-2xs text-slate-500">{formatRelativeTime(n.created_at, nowMs)}</span>
                      <span className="text-2xs font-semibold text-indigo-400">{meta.action}</span>
                    </div>
                  </div>
                  {!n.is_read && <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0 mt-1" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
