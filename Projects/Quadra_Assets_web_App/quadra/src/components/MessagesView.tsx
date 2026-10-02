import { useState, useEffect, useRef } from 'react';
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

interface MessagesViewProps {
  isDarkMode: boolean;
  /** Opens this member's conversation straight away (used by notification links). */
  initialUserId?: string | null;
}

export default function MessagesView({ isDarkMode, initialUserId = null }: MessagesViewProps) {
  const containerBg = getContainerBg(isDarkMode);
  const inputTone = isDarkMode
    ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500'
    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400';

  const [users, setUsers] = useState<ProfileRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  // Starts from initialUserId; DashboardLayout remounts this view (via key)
  // whenever a notification asks for a different conversation.
  const [selectedUserId, setSelectedUserId] = useState<string | null>(initialUserId);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [textReply, setTextReply] = useState('');
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const messageEndRef = useRef<HTMLDivElement>(null);

  const selectedUser = users.find(u => u.id === selectedUserId) || null;
  const visibleUsers = users.filter(u =>
    (u.full_name || 'Anonymous Staff').toLowerCase().includes(searchTerm.trim().toLowerCase())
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
        if (user) setCurrentUser(user.id);

        const { data, error } = await supabase.rpc('get_messageable_members');
        if (error) {
          console.error('get_messageable_members failed (has 02_messageable_members.sql been run?):', error.message);
          // Fallback for admins while the function isn't installed yet.
          const fallback = await supabase
            .from('profiles')
            .select('id, full_name, avatar_initials, avatar_url')
            .neq('id', user?.id || '');
          if (fallback.data) setUsers(fallback.data);
          return;
        }
        if (data) setUsers(data as ProfileRecord[]);
      } catch (err) {
        console.error('Failed loading workspace members:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchWorkspaceMembers();
  }, []);

  useEffect(() => {
    if (!selectedUserId || !currentUser) return;

    // Step A: Fetch historical direct messages between both parties
    const loadMessageStream = async () => {
      const { data } = await supabase
        .from('messages')
        .select('id, sender_id, receiver_id, content, created_at')
        .or(`and(sender_id.eq.${currentUser},receiver_id.eq.${selectedUserId}),and(sender_id.eq.${selectedUserId},receiver_id.eq.${currentUser})`)
        .order('created_at', { ascending: true });
      if (data) setMessages(data);
      setTimeout(() => messageEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    };
    loadMessageStream();

    // Step B: Listen to real-time database insertions live
    const realtimeChannel = supabase
      .channel(`dm-${selectedUserId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const newMsg = payload.new as MessageRecord;
        // Append if the message belongs to this active private chat thread context
        if ((newMsg.sender_id === currentUser && newMsg.receiver_id === selectedUserId) ||
            (newMsg.sender_id === selectedUserId && newMsg.receiver_id === currentUser)) {
          setMessages(prev => [...prev, newMsg]);
          setTimeout(() => messageEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(realtimeChannel); };
  }, [selectedUserId, currentUser]);

  const dispatchMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textReply.trim() || !selectedUserId || !currentUser) return;

    try {
      const { error } = await supabase
        .from('messages')
        .insert({
          sender_id: currentUser,
          receiver_id: selectedUserId,
          content: textReply.trim()
        });
      if (error) throw error;
      setTextReply('');
    } catch (err) {
      console.error('Failed sending out communication payload message block:', err);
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
        <h2 className="text-xl font-bold tracking-tight">Workspace Messages</h2>
        <p className="text-xs text-slate-400 mt-0.5">Communicate securely with your corporate financial team members.</p>
      </div>

      {/* Phones show the contact list OR the open conversation (with a back
          button); from lg up both panes sit side by side. */}
      <div className={`grid grid-cols-1 lg:grid-cols-12 rounded-2xl border overflow-hidden h-[calc(100dvh-15rem)] min-h-112 lg:h-137.5 ${containerBg}`}>

        {/* LEFT PANE: contact list */}
        <div className={`lg:col-span-4 border-r border-inherit flex-col min-h-0 ${selectedUserId ? 'hidden lg:flex' : 'flex'}`}>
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
            {users.length === 0 && (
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
                <div className="w-8 h-8 rounded-full bg-linear-to-tr from-indigo-500 to-sky-400 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0">
                  {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className={`text-xs font-bold truncate ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{member.full_name || 'Anonymous Staff'}</h4>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT PANE: selected conversation */}
        <div className={`lg:col-span-8 flex-col min-h-0 h-full ${isDarkMode ? 'bg-slate-950/20' : 'bg-slate-100/60'} ${selectedUserId ? 'flex' : 'hidden lg:flex'}`}>
          {selectedUserId ? (
            <>
              <div className="p-4 border-b border-inherit flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedUserId(null)}
                  aria-label="Back to conversations"
                  className="lg:hidden p-1.5 -ml-1 rounded-lg text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                </button>
                <h3 className={`text-xs font-bold truncate ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                  {selectedUser?.full_name || 'Conversation'}
                </h3>
              </div>

              <div className="flex-1 min-h-0 p-4 overflow-y-auto space-y-4 text-xs">
                {messages.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-8">No messages yet. Say hello.</p>
                )}
                {messages.map((msg) => {
                  const isOutgoing = msg.sender_id === currentUser;
                  return (
                    <div key={msg.id} className={`flex gap-3 max-w-[85%] sm:max-w-[80%] ${isOutgoing ? 'ml-auto justify-end' : ''}`}>
                      <div className={`flex-1 px-4 py-2.5 rounded-xl text-xs border focus:outline-hidden ${
                        isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                        <p className="leading-relaxed whitespace-pre-wrap wrap-break-word">{msg.content}</p>
                        <span className={`text-[9px] font-medium mt-1 block ${isOutgoing ? (isDarkMode ? 'text-indigo-200 text-right' : 'text-indigo-500 text-right') : 'text-slate-500 text-left'}`}>
                          {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  );
                })}
                <div ref={messageEndRef} />
              </div>

              <form onSubmit={dispatchMessage} className="p-4 border-t border-inherit flex gap-2 items-center shrink-0">
                <input
                  type="text"
                  value={textReply}
                  onChange={(e) => setTextReply(e.target.value)}
                  placeholder="Type a message..."
                  className={`flex-1 min-w-0 px-4 py-2.5 rounded-xl text-xs border focus:outline-hidden ${inputTone}`}
                />
                <button type="submit" aria-label="Send message" className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shrink-0"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7" /></svg></button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-xs px-6 text-center">
              <span>👤 Select a workspace team member from the list to start messaging securely.</span>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
