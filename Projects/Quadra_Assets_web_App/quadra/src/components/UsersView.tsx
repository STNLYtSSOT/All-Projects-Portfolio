import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';
import Toast from './Toast';
import { useToast } from './useToast';

interface UsersViewProps { isDarkMode: boolean; }
interface DBProfileMember { id: string; full_name: string | null; username: string | null; permission_tier: string | null; operational_status: string | null; avatar_initials: string | null; avatar_url: string | null; }

const PAGE_SIZE = 20;

export default function UsersView({ isDarkMode }: UsersViewProps) {
  const [members, setMembers] = useState<DBProfileMember[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);

  const [editingUser, setEditingUser] = useState<DBProfileMember | null>(null);
  const [editStatus, setEditStatus] = useState('');
  const [editTier, setEditTier] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [showRejectConfirm, setShowRejectConfirm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const { showToast, toastMessage, triggerToast } = useToast();

  

  useEffect(() => {
    const downloadUserDirectory = async () => {
      try {
        setIsLoading(true);
        const from = page * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;

        // Previously this pulled every profile in the organization in
        // one shot regardless of how many members exist. Now paginated
        // server-side (PAGE_SIZE at a time), with search also applied
        // server-side rather than filtering an already-downloaded list.
        let query = supabase
          .from('profiles')
          .select('id, full_name, username, permission_tier, operational_status, avatar_initials, avatar_url', { count: 'exact' })
          .order('full_name', { ascending: true })
          .range(from, to);

        if (searchFilter.trim()) {
          query = query.or(`full_name.ilike.%${searchFilter.trim()}%,username.ilike.%${searchFilter.trim()}%`);
        }

        const { data, error, count } = await query;
        if (data && !error) {
          setMembers(data);
          setTotalCount(count || 0);
        }
      } catch (err) { console.error(err); } finally { setIsLoading(false); }
    };
    downloadUserDirectory();
  }, [refresh, page, searchFilter]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      setIsUpdating(true);
      const { error } = await supabase.from('profiles').update({ operational_status: editStatus, permission_tier: editTier }).eq('id', editingUser.id);
      if (error) throw error;
      setEditingUser(null);
      setRefresh(p => p + 1);
    } catch (err) { console.error(err); } finally { setIsUpdating(false); }
  };

  // Full removal: deletes the auth user (cascading profile/messages/dues),
  // flags their email so they can't sign up again, and emails them via
  // the reject-member Edge Function — the only place in the app that
  // runs with the service role key.
  //
  // The confirmation + reason capture previously used native
  // window.confirm() / window.prompt() browser dialogs — replaced with
  // a custom modal (below, matching the Home.tsx auth-modal style) so
  // this destructive action gets the same polish as the rest of the app
  // instead of a generic unstyled browser popup.
  const confirmRejectMember = async () => {
    if (!editingUser) return;

    try {
      setIsRejecting(true);
      const { data, error } = await supabase.functions.invoke('reject-member', {
        body: { userId: editingUser.id, reason: rejectReason.trim() || undefined },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.emailSent === false) {
        triggerToast('Member removed and email flagged, but the rejection email failed to send. You may want to notify them another way.', 5000);
      } else {
        triggerToast(`${editingUser.full_name || 'Member'} has been removed and their email flagged.`);
      }

      setShowRejectConfirm(false);
      setRejectReason('');
      setEditingUser(null);
      setRefresh(p => p + 1);
    } catch (err) {
      console.error('Rejection failed:', err);
      triggerToast(`Failed to reject member: ${err instanceof Error ? err.message : 'Unknown error'}`, 5000);
    } finally {
      setIsRejecting(false);
    }
  };

  const containerBg = getContainerBg(isDarkMode);
  const itemBg = isDarkMode ? 'bg-[#161C2A] text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200';
  const inputBgStyle = `px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden transition-colors w-full sm:w-64 ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`;

  if (isLoading) return <div className="text-center py-12 text-xs text-slate-500">Syncing active institutional user registry...</div>;

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {/* Typography Fixed for Dark Mode */}
          <h2 className={`text-xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>User Directories</h2>
          <p className="text-xs text-slate-400 mt-0.5">Manage access control levels, and approve waiting room applications.</p>
        </div>
      </div>

      <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Workspace Access Logs</h3>
          <input 
            type="text" 
            placeholder="Filter members by name..." 
            value={searchFilter} 
            onChange={(e) => {
              setSearchFilter(e.target.value);
              setPage(0); // Synchronously resets the page alongside the search filter
            }} 
            className={inputBgStyle} 
          />
          </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <th className="pb-3 pl-2">Member Profile</th><th className="pb-3">Permission Tier</th><th className="pb-3">Operational Status</th><th className="pb-3 pr-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
              {members.map((member) => (
                <tr key={member.id} className="hover:bg-slate-500/5 transition-colors group">
                  <td className="py-3.5 pl-2 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-linear-to-tr from-indigo-500 to-sky-400 flex items-center justify-center text-xs font-bold text-white shrink-0 overflow-hidden shadow-xs">
                      {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
                    </div>
                    <div>
                      <div className={`font-semibold transition-colors ${isDarkMode ? 'text-slate-200 group-hover:text-white' : 'text-slate-800 group-hover:text-slate-900'}`}>{member.full_name || 'Pending Application'}</div>
                      <div className="text-[10px] text-slate-500 font-medium">@{member.username || 'no_handle'}</div>
                    </div>
                  </td>
                  <td className="py-3.5"><span className={`px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${itemBg}`}>{member.permission_tier || 'General Member'}</span></td>
                  <td className="py-3.5">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${member.operational_status === 'Active' ? 'bg-emerald-500/10 text-emerald-500' : member.operational_status === 'Under Review' ? 'bg-amber-500/10 text-amber-500' : member.operational_status === 'Pending' ? 'bg-slate-500/10 text-slate-400' : 'bg-rose-500/10 text-rose-500'}`}>
                      {member.operational_status || 'Pending'}
                    </span>
                  </td>
                  <td className="py-3.5 pr-2 text-right">
                    <button onClick={() => { setEditingUser(member); setEditStatus(member.operational_status || 'Under Review'); setEditTier(member.permission_tier || 'General Member'); }} className="px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-[10px] font-bold rounded-lg transition-colors cursor-pointer">Manage Access</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-800/40 text-xs">
          <span className="text-slate-500">
            {totalCount === 0 ? 'No members found' : `Page ${page + 1} of ${totalPages} · ${totalCount} member${totalCount === 1 ? '' : 's'}`}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage(p => Math.max(0, p - 1))}
              disabled={page === 0 || isLoading}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1 || isLoading}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setEditingUser(null)}>
          <form onSubmit={handleUpdateUser} className={`w-full max-w-sm p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
            <h3 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Modify User Clearance</h3>
            <p className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{editingUser.full_name}</p>
            
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-400">Account Status</label>
              <select value={editStatus} onChange={e => setEditStatus(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                <option value="Pending">Pending (Awaiting Profile Setup)</option>
                <option value="Under Review">Under Review (Waiting Room)</option><option value="Active">Active (Approved)</option><option value="Suspended">Suspended</option>
              </select>

              <label className="block text-xs font-semibold text-slate-400 pt-2">Permission Tier</label>
              <select value={editTier} onChange={e => setEditTier(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                <option value="General Member">General Member (Read-Only)</option>
                <option value="Venture Capitalist">Venture Capitalist (No Billing)</option>
                <option value="Financial Analyst">Financial Analyst (Full Staff)</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
            
            <div className="flex justify-between items-center gap-2 pt-4">
              <button type="button" onClick={() => setShowRejectConfirm(true)} disabled={isRejecting} className="px-3 py-1.5 bg-rose-600/10 text-rose-500 hover:bg-rose-600 hover:text-white font-bold rounded-xl cursor-pointer text-[10px] disabled:opacity-50 transition-colors">
                {isRejecting ? 'Removing...' : 'Reject & Remove'}
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditingUser(null)} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-[10px] ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
                <button type="submit" disabled={isUpdating} className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isUpdating ? 'Saving...' : 'Save Permissions'}</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Custom reject-confirmation modal, styled to match the auth
          modals on the homepage — replaces the native window.confirm()
          + window.prompt() browser dialogs. */}
      {showRejectConfirm && editingUser && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
          onClick={() => !isRejecting && setShowRejectConfirm(false)}
        >
          <div
            className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-[#0B0F19] border border-slate-800 text-white p-8 flex flex-col items-center text-center animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowRejectConfirm(false)}
              disabled={isRejecting}
              className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/60 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="w-20 h-20 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-6 relative">
              <svg className="w-9 h-9 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
              <span className="absolute inset-0 rounded-2xl border border-rose-400/30 animate-ping opacity-40" />
            </div>

            <h2 className="text-2xl font-extrabold tracking-tight mb-2">Reject & Remove Member</h2>
            <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-1">This will permanently delete the account for</p>
            <p className="text-rose-400 font-semibold text-sm mb-6 break-all">{editingUser.full_name || 'this member'}</p>

            <div className="w-full border-t border-slate-800 mb-6" />

            <p className="text-xs text-slate-300 leading-relaxed text-left w-full mb-6">
              Their account will be deleted entirely and their email flagged so they cannot sign up again until an admin manually clears the flag. This cannot be undone.
            </p>

            <div className="w-full space-y-1.5 text-left mb-8">
              <label className="text-xs font-medium text-slate-300">Reason (optional, visible only to admins)</label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={2}
                placeholder="e.g. Suspicious email, failed verification..."
                className="w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-rose-500/80 transition-colors text-sm bg-[#161C2A] border-slate-800 text-white resize-none"
              />
            </div>

            <div className="w-full flex gap-3">
              <button
                onClick={() => setShowRejectConfirm(false)}
                disabled={isRejecting}
                className="flex-1 py-3 rounded-xl border border-slate-800 hover:bg-slate-900 text-slate-300 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmRejectMember}
                disabled={isRejecting}
                className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-rose-500/20 active:scale-95"
              >
                {isRejecting ? 'Removing...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}