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
  profiles?: ProfileRecord | null; //Populated via relational join query selectors
}

export default function MessagesView({ isDarkMode }: { isDarkMode: boolean }) {
  const containerBg = getContainerBg(isDarkMode);
  //const chatItemBg = isDarkMode ? 'bg-[#161C2A]' : 'bg-slate-50';

  const [users, setUsers] = useState<ProfileRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [textReply, setTextReply] = useState('');
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const messageEndRef = useRef<HTMLDivElement>(null);

  // Fetch all workspace users for the left sidebar pane
useEffect(() => {
  const fetchWorkspaceMembers = async () => {
    try {
      setIsLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setCurrentUser(user.id);

      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_initials, avatar_url')
        .neq('id', user?.id || ''); // Exclude yourself from the direct message sidebar list
      if (data) setUsers(data);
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
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' });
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

    <div className={`grid grid-cols-1 lg:grid-cols-12 rounded-2xl border overflow-hidden h-137.5 ${containerBg}`}>
      
      {/* LEFT PANE: Live Workspace Profiles List */}
      <div className="lg:col-span-4 border-r border-inherit flex flex-col overflow-y-auto divide-y divide-slate-800/40">
        <div className={`w-full px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden ${
  isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`}>
          <input type="text" placeholder="Search conversations..." className={`w-full px-3 py-1.5 rounded-lg text-xs bg-[#161C2A] border border-slate-800 text-white placeholder-slate-500 focus:outline-hidden ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`} />
        </div>
        <div className="flex-1 overflow-y-auto space-y-0.5 p-2">
          {users.map((member) => (
            <div key={member.id} onClick={() => setSelectedUserId(member.id)} className={`p-3 rounded-xl flex gap-3 items-center cursor-pointer transition-colors ${selectedUserId === member.id ? (isDarkMode ? 'bg-slate-900' : 'bg-slate-100') : 'hover:bg-slate-500/5'}`}>
              <div className="w-8 h-8 rounded-full bg-linear-to-tr from-indigo-500 to-sky-400 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0">
                {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-bold truncate text-slate-200">{member.full_name || 'Anonymous Staff'}</h4>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT PANE: Selected Interactive Dynamic Chat Thread view Panel */}
      <div className="lg:col-span-8 flex flex-col h-full bg-slate-950/20">
        {selectedUserId ? (
          <>
            <div className="p-4 border-b border-inherit flex items-center gap-3">
              <h3 className="text-xs font-bold text-slate-200">Active Chat: {users.find(u => u.id === selectedUserId)?.full_name}</h3>
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-4 text-xs">
              {messages.map((msg) => {
                const isOutgoing = msg.sender_id === currentUser;
                return (
                  <div key={msg.id} className={`flex gap-3 max-w-[80%] ${isOutgoing ? 'ml-auto justify-end' : ''}`}>
                    <div className={`flex-1 px-4 py-2.5 rounded-xl text-xs border focus:outline-hidden ${
  isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`}>
                      <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                      <span className={`text-[9px] font-medium mt-1 block ${isOutgoing ? 'text-indigo-200 text-right' : 'text-slate-500 text-left'}`}>
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                );
              })}
              <div ref={messageEndRef} />
            </div>

            <form onSubmit={dispatchMessage} className="p-4 border-t border-inherit flex gap-2 items-center">
              <input type="text" value={textReply} onChange={(e) => setTextReply(e.target.value)} placeholder="Type your corporate log action review summary reply..." className={`flex-1 px-4 py-2.5 rounded-xl text-xs bg-[#161C2A] border border-slate-800 text-white focus:outline-hidden ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`} />
              <button type="submit" className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7" /></svg></button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-xs">
            <span>👤 Select a workspace team member from the list to start messaging securely.</span>
          </div>
        )}
      </div>

    </div>
  </div>
);
}
