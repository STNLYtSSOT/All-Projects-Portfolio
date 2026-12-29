import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';

export interface NotificationRow {
  id: string;
  category: string;
  message: string;
  related_id: string | null;
  is_read: boolean;
  created_at: string;
}

/** Tells the bell that notifications were marked read somewhere else in the app. */
const CHANGED_EVENT = 'quadra:notifications-changed';
export const announceNotificationsChanged = () => window.dispatchEvent(new Event(CHANGED_EVENT));

export function useNotifications() {
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  const unreadCount = notifications.filter(n => !n.is_read).length;

  const fetchNotifications = useCallback(async (uid: string) => {
    const { data } = await supabase
      .from('notifications')
      .select('id, category, message, related_id, is_read, created_at')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(50);
    if (data) setNotifications(data);
  }, []);

  useEffect(() => {
    // `cancelled` guards against the race where cleanup runs while init()
    // is still awaiting (Strict Mode double-mount, fast unmount, slow
    // network). A stale init() exits before it ever creates a channel.
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;

      if (!user) {
        setIsLoading(false);
        return;
      }
      setUserId(user.id);

      await fetchNotifications(user.id);
      if (cancelled) return;
      setIsLoading(false);

      // Realtime subscription (enabled on the notifications table in
      // the Section L migration) — new notifications appear instantly
      // without needing to poll or refresh.
      // Listeners are attached BEFORE .subscribe(); never add them after.
      channel = supabase
        .channel(`notifications-${user.id}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
          (payload) => {
            const added = payload.new as NotificationRow;
            // A refetch may already have brought it in, possibly as read.
            setNotifications(prev => (prev.some(n => n.id === added.id) ? prev : [added, ...prev]));
          }
        )
        .subscribe();
    };
    init();

    // A phone pauses the live connection in the background, so catch up
    // whenever the app comes back to the front.
    const refetch = async () => {
      if (document.visibilityState !== 'visible') return;
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user && !cancelled) await fetchNotifications(session.user.id);
    };
    document.addEventListener('visibilitychange', refetch);
    window.addEventListener(CHANGED_EVENT, refetch);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', refetch);
      window.removeEventListener(CHANGED_EVENT, refetch);
      if (channel) supabase.removeChannel(channel);
    };
  }, [fetchNotifications]);

  const markAsRead = async (id: string) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, is_read: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  };

  const markAllAsRead = async () => {
    if (!userId) return;
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', userId).eq('is_read', false);
  };

  return { notifications, unreadCount, isLoading, markAsRead, markAllAsRead };
}
