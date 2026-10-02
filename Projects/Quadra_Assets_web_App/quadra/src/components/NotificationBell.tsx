import { useState, useRef, useEffect } from 'react';
import { useNotifications, type NotificationRow } from './useNotifications';
import NotificationPanel from './NotificationPanel';

interface NotificationBellProps {
  isDarkMode: boolean;
  /** Called when a notification is clicked; the dashboard routes to where it came from. */
  onNavigate: (notification: NotificationRow) => void;
}

export default function NotificationBell({ isDarkMode, onNavigate }: NotificationBellProps) {
  const { notifications, unreadCount, isLoading, markAsRead, markAllAsRead } = useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    // Not "relative" on phones: the panel then positions against the
    // sticky header instead of the bell, so it can span the screen width.
    // From the sm breakpoint up it anchors to the bell as a dropdown.
    <div ref={wrapperRef} className="sm:relative">
      <button
        onClick={() => setIsOpen(prev => !prev)}
        aria-label="Notifications"
        className={`relative p-2 rounded-full border transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'}`}
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <NotificationPanel
          isDarkMode={isDarkMode}
          notifications={notifications}
          isLoading={isLoading}
          onMarkAsRead={markAsRead}
          onMarkAllAsRead={markAllAsRead}
          onNavigate={onNavigate}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
}
