import { useState, useEffect, useRef } from 'react';
import { announceNotificationsChanged } from './useNotifications';
import LoadError from './LoadError';
import { supabase } from '../supabaseClient';
import LoadingSpinner from './LoadingSpinner';
import { getContainerBg } from '../lib/theme';

interface ProfileRecord {
  id: string;
  full_name: string | null;
  avatar_initials: string | null;
  avatar_url: string | null;
}

interface MessageRecord {
  id: string;
  sender_id: string;
  receiver_id: string | null;
  content: string;
  created_at: string;
}

/** The open conversation. Kept with its member, so one never shows under another's name. */
interface Thread {
  userId: string;
  status: 'loading' | 'ready' | 'error';
  messages: MessageRecord[];
}

const MESSAGE_COLUMNS = 'id, sender_id, receiver_id, content, created_at';

const mergeMessages = (current: MessageRecord[], added: MessageRecord[]) =>
  [...new Map([...current, ...added].map(m => [m.id, m])).values()]
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

const withMessages = (thread: Thread | null, userId: string, added: MessageRecord[], loaded = false): Thread => {
  const current = thread?.userId === userId ? thread : { userId, status: 'loading' as const, messages: [] };
  return { userId, status: loaded ? 'ready' : current.status, messages: mergeMessages(current.messages, added) };
};

/** Today's messages show the time; older ones show the date too. */
function formatSentAt(iso: string): string {
  const sent = new Date(iso);
  const now = new Date();
  const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  if (sent.toDateString() === now.toDateString()) return sent.toLocaleTimeString([], time);
  return sent.toLocaleString([], {
    ...time, day: 'numeric', month: 'short',
    ...(sent.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
  });
}

/** Reading a conversation also reads its alerts, so the bell stops counting them. */
async function markThreadRead(userId: string, messages: MessageRecord[]) {
  if (document.visibilityState !== 'visible') return;
  const { data } = await supabase
    .from('notifications')
    .select('id, related_id')
    .eq('user_id', userId)
    .eq('category', 'new_message')
    .eq('is_read', false)
    .limit(100);
  const shown = new Set(messages.map(m => m.id));
  const ids = (data ?? []).filter(n => n.related_id && shown.has(n.related_id)).map(n => n.id);
  if (ids.length === 0) return;
  const { error } = await supabase.from('notifications').update({ is_read: true }).in('id', ids);
  if (!error) announceNotificationsChanged();
}

interface MessagesViewProps {
  isDarkMode: boolean;
  /** Opens this member's conversation straight away (used by notification links). */
  initialUserId?: string | null;
}

export default function MessagesView({ isDarkMode, initialUserId = null }: MessagesViewProps) {
  const containerBg = getContainerBg(isDarkMode);
  const inputTone = isDarkMode
    ? 'bg-raised border-slate-800 text-white placeholder-slate-500'
    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400';

  const [users, setUsers] = useState<ProfileRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  // Starts from initialUserId; DashboardLayout remounts this view (via key)
  // whenever a notification asks for a different conversation.
  const [selectedUserId, setSelectedUserId] = useState<string | null>(initialUserId);
  const [thread, setThread] = useState<Thread | null>(null);
  // One draft per member, so half-typed text never goes to someone else.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [failedTo, setFailedTo] = useState<string | null>(null);
  const [listError, setListError] = useState(false);
  const [listAttempt, setListAttempt] = useState(0);
  const [threadAttempt, setThreadAttempt] = useState(0);
  // Set at once, unlike state, so a double press cannot send twice.
  const isSendingRef = useRef(false);
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const messageEndRef = useRef<HTMLDivElement>(null);

  const selectedUser = users.find(u => u.id === selectedUserId) || null;
  const openThread = thread && thread.userId === selectedUserId ? thread : null;
  const messages = openThread?.messages ?? [];
  const textReply = selectedUserId ? drafts[selectedUserId] ?? '' : '';
  const visibleUsers = users.filter(u =>
    (u.full_name || 'Unnamed member').toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  // Contact list. Goes through get_messageable_members(), which returns only
  // id, name, initials and avatar of active members. Reading the profiles
  // table directly only works for admins (members can only read their own row),
  // which is why non-admins used to see an empty list.
  useEffect(() => {
    const fetchWorkspaceMembers = async () => {
      try {
        setIsLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('No active session.');
        setCurrentUser(user.id);

        const { data, error } = await supabase.rpc('get_messageable_members');
        if (error) throw error;
        setUsers(data as ProfileRecord[]);
        setListError(false);
      } catch (err) {
        console.error('Failed loading workspace members:', err);
        setListError(true);
      } finally {
        setIsLoading(false);
      }
    };
    fetchWorkspaceMembers();
  }, [listAttempt]);

  useEffect(() => {
    if (!selectedUserId || !currentUser) return;

    let cancelled = false;
    const scrollToEnd = () => setTimeout(() => messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);

    const loadThread = async () => {
      const { data, error } = await supabase
        .from('messages')
        .select(MESSAGE_COLUMNS)
        .or(`and(sender_id.eq.${currentUser},receiver_id.eq.${selectedUserId}),and(sender_id.eq.${selectedUserId},receiver_id.eq.${currentUser})`)
        .order('created_at', { ascending: true });
      if (cancelled) return;
      if (error) {
        console.error('Conversation could not be loaded:', error.message);
        // Messages already on screen stay there.
        setThread(prev => (prev?.userId === selectedUserId && prev.status === 'ready' ? prev : { userId: selectedUserId, status: 'error', messages: [] }));
        return;
      }
      setThread(prev => withMessages(prev, selectedUserId, data, true));
      void markThreadRead(currentUser, data);
      scrollToEnd();
    };
    loadThread();

    const channel = supabase
      .channel(`dm-${selectedUserId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const added = payload.new as MessageRecord;
        const isIncoming = added.sender_id === selectedUserId && added.receiver_id === currentUser;
        const isOutgoing = added.sender_id === currentUser && added.receiver_id === selectedUserId;
        if (!isIncoming && !isOutgoing) return;
        setThread(prev => withMessages(prev, selectedUserId, [added]));
        if (isIncoming) void markThreadRead(currentUser, [added]);
        scrollToEnd();
      })
      .subscribe();

    // A phone pauses the live connection in the background, so catch up on return.
    const onVisible = () => { if (document.visibilityState === 'visible') void loadThread(); };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [selectedUserId, currentUser, threadAttempt]);

  const dispatchMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = textReply.trim();
    if (!content || !selectedUserId || !currentUser || isSendingRef.current) return;

    const receiverId = selectedUserId;
    try {
      isSendingRef.current = true;
      setSendingTo(receiverId);
      setFailedTo(null);
      const { data, error } = await supabase
        .from('messages')
        .insert({ sender_id: currentUser, receiver_id: receiverId, content })
        .select(MESSAGE_COLUMNS)
        .single();
      if (error) throw error;
      setDrafts(prev => ({ ...prev, [receiverId]: '' }));
      // Shown straight away; the live connection's copy is merged into this one.
      setThread(prev => (prev?.userId === receiverId ? withMessages(prev, receiverId, [data as MessageRecord]) : prev));
      setTimeout(() => messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    } catch (err) {
      console.error('Message could not be sent:', err);
      setFailedTo(receiverId);
    } finally {
      isSendingRef.current = false;
      setSendingTo(null);
    }
  };

  if (isLoading) {
    return (
      <div className={`p-12 rounded-2xl border text-center ${containerBg}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Loading workspace team members..." />
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Messages</h2>
        <p className="text-sm text-soft mt-1">Private messages between members.</p>
      </div>

      {/* Phones show the contact list OR the open conversation (with a back
          button); from lg up both panes sit side by side. */}
      <div className={`grid grid-cols-1 lg:grid-cols-12 rounded-2xl border overflow-hidden h-[calc(100dvh-15rem)] min-h-112 lg:h-137.5 ${containerBg}`}>

        {/* LEFT PANE: contact list */}
        <div className={`lg:col-span-4 border-r border-line flex-col min-h-0 ${selectedUserId ? 'hidden lg:flex' : 'flex'}`}>
          <div className="p-2 shrink-0">
            <input
              type="text"
              placeholder="Search conversations..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`w-full px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden ${inputTone}`}
            />
          </div>
          <div className={`flex-1 min-h-0 overflow-y-auto space-y-0.5 p-2 border-t ${isDarkMode ? 'border-slate-800/40' : 'border-slate-200'}`}>
            {listError && <LoadError message="Your contacts could not be loaded." onRetry={() => setListAttempt(n => n + 1)} />}
            {!listError && users.length === 0 && (
              <p className="text-xs text-slate-500 text-center py-8 px-4">No other active members to message yet.</p>
            )}
            {users.length > 0 && visibleUsers.length === 0 && (
              <p className="text-xs text-slate-500 text-center py-8 px-4">No one matches that search.</p>
            )}
            {visibleUsers.map((member) => (
              <div
                key={member.id}
                onClick={() => setSelectedUserId(member.id)}
                className={`p-3 rounded-xl flex gap-3 items-center cursor-pointer transition-colors ${selectedUserId === member.id ? (isDarkMode ? 'bg-slate-900' : 'bg-slate-100') : 'hover:bg-slate-500/5'}`}
              >
                <div className="w-8 h-8 rounded-full bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0">
                  {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className={`text-xs font-bold truncate ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{member.full_name || 'Unnamed member'}</h4>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT PANE: selected conversation */}
        <div className={`lg:col-span-8 flex-col min-h-0 h-full ${isDarkMode ? 'bg-slate-950/20' : 'bg-slate-100/60'} ${selectedUserId ? 'flex' : 'hidden lg:flex'}`}>
          {selectedUserId ? (
            <>
              <div className="p-4 border-b border-line flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedUserId(null)}
                  aria-label="Back to conversations"
                  className="lg:hidden p-1.5 -ml-1 rounded-lg text-slate-400 hover:text-ink cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                </button>
                <h3 className={`text-xs font-bold truncate ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                  {selectedUser?.full_name || 'Conversation'}
                </h3>
              </div>

              <div className="flex-1 min-h-0 p-4 overflow-y-auto space-y-4 text-xs">
                {!openThread || openThread.status === 'loading' ? (
                  <p className="text-xs text-slate-500 text-center py-8">Loading messages...</p>
                ) : openThread.status === 'error' ? (
                  <LoadError message="This conversation could not be loaded." onRetry={() => setThreadAttempt(n => n + 1)} />
                ) : messages.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-8">No messages yet. Say hello.</p>
                )}
                {messages.map((msg) => {
                  const isOutgoing = msg.sender_id === currentUser;
                  return (
                    <div key={msg.id} className={`flex gap-3 max-w-[85%] sm:max-w-[80%] ${isOutgoing ? 'ml-auto justify-end' : ''}`}>
                      <div className={`flex-1 px-4 py-2.5 rounded-xl text-xs border focus:outline-hidden ${
                        isOutgoing ? 'bg-indigo-600 border-transparent text-white' : 'bg-surface border-line text-ink'}`}>
                        <p className="leading-relaxed whitespace-pre-wrap wrap-break-word">{msg.content}</p>
                        <span className={`text-2xs font-medium mt-1 block ${isOutgoing ? 'text-white/85 text-right' : 'text-slate-500 text-left'}`}>
                          {formatSentAt(msg.created_at)}
                        </span>
                      </div>
                    </div>
                  );
                })}
                <div ref={messageEndRef} />
              </div>

              {failedTo === selectedUserId && (
                <p role="alert" className="px-4 pt-3 text-xs font-medium text-rose-500">Your message was not sent. Check your connection and send it again.</p>
              )}

              <form onSubmit={dispatchMessage} className="p-4 border-t border-line flex gap-2 items-center shrink-0">
                <input
                  type="text"
                  value={textReply}
                  onChange={(e) => setDrafts(prev => ({ ...prev, [selectedUserId]: e.target.value }))}
                  readOnly={sendingTo === selectedUserId}
                  placeholder="Type a message..."
                  className={`flex-1 min-w-0 px-4 py-2.5 rounded-xl text-xs border focus:outline-hidden ${inputTone}`}
                />
                <button type="submit" aria-label="Send message" disabled={sendingTo !== null} className="disabled:opacity-50 p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shrink-0"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7" /></svg></button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-xs px-6 text-center">
              <p>Choose someone from the list to start a conversation.</p>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
