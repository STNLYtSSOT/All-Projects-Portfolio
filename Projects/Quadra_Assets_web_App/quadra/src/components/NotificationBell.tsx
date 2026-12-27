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
        className="relative h-10 w-10 grid place-items-center rounded-xl text-soft hover:bg-raised hover:text-ink transition-colors cursor-pointer"
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4" /></svg>
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-4.5 h-4.5 px-1 rounded-full bg-rose-500 text-white text-2xs font-bold flex items-center justify-center">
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
