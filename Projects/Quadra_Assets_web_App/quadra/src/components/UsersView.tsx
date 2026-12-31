import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { readInvokeError } from '../lib/functionError';
import { getContainerBg } from '../lib/theme';
import { PLATFORM_LAUNCH_MONTH_KEY, addMonthsToKey, currentMonthKey, formatMonthKey, monthKeysBetween } from '../lib/dues';
import Toast from './Toast';
import LoadError from './LoadError';
import { useToast } from './useToast';
import FlaggedEmailsPanel from './FlaggedEmailsPanel';
import InvitationsPanel from './InvitationsPanel';
import EmailChangesPanel from './EmailChangesPanel';
import ChangeEmailModal from './ChangeEmailModal';
import WaitingRoomPanel, { type WaitingStaff } from './WaitingRoomPanel';

interface UsersViewProps { isDarkMode: boolean; }
interface DBProfileMember { id: string; full_name: string | null; username: string | null; email: string | null; department: string | null; permission_tier: string | null; operational_status: string | null; avatar_initials: string | null; avatar_url: string | null; dues_start_month: string | null; }

const PAGE_SIZE = 20;
const MEMBER_COLUMNS = 'id, full_name, username, email, department, permission_tier, operational_status, avatar_initials, avatar_url, dues_start_month';

export default function UsersView({ isDarkMode }: UsersViewProps) {
  const [members, setMembers] = useState<DBProfileMember[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);

  const [editingUser, setEditingUser] = useState<DBProfileMember | null>(null);
  const [editStatus, setEditStatus] = useState('');
  const [editTier, setEditTier] = useState('');
  const [editDuesStart, setEditDuesStart] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [showRejectConfirm, setShowRejectConfirm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [activeSection, setActiveSection] = useState<'members' | 'invitations' | 'flagged'>('members');

  // Clear-2FA flow
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [showClear2faConfirm, setShowClear2faConfirm] = useState(false);
  const [isClearing2fa, setIsClearing2fa] = useState(false);
  const [clear2faReason, setClear2faReason] = useState('');
  const [clear2faVerified, setClear2faVerified] = useState(false);

  const { showToast, toastMessage, triggerToast } = useToast();

  useEffect(() => {
    const loadCurrentUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUserId(user?.id ?? null);
    };
    loadCurrentUser();
  }, []);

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
          .select(MEMBER_COLUMNS, { count: 'exact' })
          .order('full_name', { ascending: true })
          .range(from, to);

        const safeSearch = searchFilter.replace(/[,()"\\]/g, ' ').trim();
        if (safeSearch) {
          query = query.or(`full_name.ilike.%${safeSearch}%,username.ilike.%${safeSearch}%`);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        setMembers(data);
        setTotalCount(count || 0);
        setHasLoadError(false);
      } catch (err) { console.error(err); setHasLoadError(true); } finally { setIsLoading(false); }
    };
    downloadUserDirectory();
  }, [refresh, page, searchFilter]);

  const openMember = (member: DBProfileMember) => {
    setEditingUser(member);
    setEditStatus(member.operational_status || 'Under Review');
    setEditTier(member.permission_tier || 'General Member');
    setEditDuesStart(member.dues_start_month || '');
    setEditDepartment(member.department || '');
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      setIsUpdating(true);
      const { error } = await supabase.from('profiles').update({ operational_status: editStatus, permission_tier: editTier, dues_start_month: editDuesStart || null, department: editDepartment.trim() || null }).eq('id', editingUser.id);
      if (error) throw error;
      setEditingUser(null);
      setRefresh(p => p + 1);
    } catch (err) { console.error(err); triggerToast('Could not save these changes.', 4000); } finally { setIsUpdating(false); }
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

      if (error) throw new Error(await readInvokeError(error));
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

  const closeClear2faModal = () => {
    setShowClear2faConfirm(false);
    setClear2faReason('');
    setClear2faVerified(false);
  };

  // Opens the Clear 2FA step for someone in the waiting room whose
  // authenticator was not set up by them.
  const handleNotThem = async (waiting: WaitingStaff) => {
    const { data, error } = await supabase
      .from('profiles')
      .select(MEMBER_COLUMNS)
      .eq('id', waiting.user_id)
      .single();
    if (error || !data) {
      triggerToast('Could not open this member. Please try again.', 4000);
      return;
    }
    openMember(data);
    setClear2faReason('Set up by someone else');
    setShowClear2faConfirm(true);
  };

  // Removes every authenticator from a member who has lost their device.
  // The real enforcement lives in the clear-member-2fa Edge Function
  // (Admin-only, requires a fully verified 2FA session, refuses to target
  // yourself, writes the audit entry, and emails the member) — this UI is
  // only the front door to it.
  const confirmClearMember2fa = async () => {
    if (!editingUser) return;

    try {
      setIsClearing2fa(true);
      const { data, error } = await supabase.functions.invoke('clear-member-2fa', {
        body: { targetUserId: editingUser.id, reason: clear2faReason.trim() || undefined },
      });

      if (error) throw new Error(await readInvokeError(error));
      if (data?.error) throw new Error(data.error);

      const name = editingUser.full_name || 'Member';
      const warnings: string[] = [];
      if (data?.emailSent === false) warnings.push('the notification email failed to send');
      if (data?.auditLogged === false) warnings.push('the audit log entry could not be saved');

      if (warnings.length > 0) {
        triggerToast(`${name}'s 2FA was cleared, but ${warnings.join(' and ')}.`, 6000);
      } else {
        triggerToast(`Two-factor authentication cleared for ${name}.`);
      }

      closeClear2faModal();
      setEditingUser(null);
      setRefresh(p => p + 1);
    } catch (err) {
      console.error('Clear 2FA failed:', err);
      triggerToast(`Failed to clear 2FA: ${err instanceof Error ? err.message : 'Unknown error'}`, 5000);
    } finally {
      setIsClearing2fa(false);
    }
  };

  const containerBg = getContainerBg(isDarkMode);
  const itemBg = isDarkMode ? 'bg-raised text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200';
  const inputBgStyle = `px-3 py-1.5 rounded-lg text-xs border focus:outline-hidden transition-colors w-full sm:w-64 ${isDarkMode ? 'bg-raised border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`;
  const duesStartOptions = (() => {
    const keys = monthKeysBetween(PLATFORM_LAUNCH_MONTH_KEY, addMonthsToKey(currentMonthKey(), 12));
    return editDuesStart && !keys.includes(editDuesStart) ? [...keys, editDuesStart].sort() : keys;
  })();

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {/* Typography Fixed for Dark Mode */}
          <h2 className={`text-2xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Members</h2>
          <p className="text-sm text-soft mt-1">Approve applications and set what each member can do.</p>
        </div>
      </div>
      <div className={`inline-flex p-1 rounded-xl border ${isDarkMode ? 'bg-raised border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
        {([['members', 'Members'], ['invitations', 'Invitations'], ['flagged', 'Flagged Emails']] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveSection(key)}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeSection === key
                ? 'bg-indigo-600 text-white shadow-xs'
                : isDarkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeSection === 'invitations' && <InvitationsPanel isDarkMode={isDarkMode} />}

      {activeSection === 'flagged' && <FlaggedEmailsPanel isDarkMode={isDarkMode} />}

      {activeSection === 'members' && (
        <>
          <WaitingRoomPanel isDarkMode={isDarkMode} refresh={refresh} triggerToast={triggerToast} onNotThem={handleNotThem} />
          <EmailChangesPanel isDarkMode={isDarkMode} currentUserId={currentUserId} refresh={refresh} triggerToast={triggerToast} onChanged={() => setRefresh(p => p + 1)} />
        </>
      )}

      {activeSection === 'members' && (
        <div className={`p-6 rounded-2xl border overflow-hidden ${containerBg}`}>
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>All members</h3>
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

          {hasLoadError && <LoadError message="The member list could not be loaded." onRetry={() => setRefresh(p => p + 1)} />}

          <div className={hasLoadError ? 'hidden' : 'hidden md:block overflow-x-auto'}>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className={`border-b text-2xs font-bold text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                  <th className="pb-3 pl-2">Member Profile</th><th className="pb-3">Permission Tier</th><th className="pb-3">Operational Status</th><th className="pb-3 pr-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
                {!isLoading && members.length === 0 && (
                  <tr><td colSpan={4} className="py-8 text-center text-xs text-slate-500">No members found.</td></tr>
                )}
                {isLoading && members.length === 0 && (
                  <tr><td colSpan={4} className="py-8 text-center text-xs text-slate-500">Loading members...</td></tr>
                )}
                {members.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-500/5 transition-colors group">
                    <td className="py-3.5 pl-2"><div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shrink-0 overflow-hidden shadow-xs">
                        {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
                      </div>
                      <div>
                        <div className={`font-semibold transition-colors ${isDarkMode ? 'text-slate-200 group-hover:text-white' : 'text-slate-800 group-hover:text-slate-900'}`}>{member.full_name || 'Pending Application'}</div>
                        <div className="text-2xs text-slate-500 font-medium">@{member.username || 'no_handle'}</div>
                      </div></div>
                    </td>
                    <td className="py-3.5"><span className={`px-2.5 py-0.5 rounded-md text-2xs font-semibold border ${itemBg}`}>{member.permission_tier || 'General Member'}</span></td>
                    <td className="py-3.5">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-2xs font-semibold ${member.operational_status === 'Active' ? 'bg-emerald-500/10 text-emerald-500' : member.operational_status === 'Under Review' ? 'bg-amber-500/10 text-amber-500' : (member.operational_status === 'Pending' || member.operational_status === 'Deactivated') ? 'bg-slate-500/10 text-slate-400' : 'bg-rose-500/10 text-rose-500'}`}>
                        {member.operational_status || 'Pending'}
                      </span>
                      {member.operational_status === 'Active' && !member.dues_start_month && (
                        <div className="mt-1 text-2xs font-medium text-amber-500">Dues start not set</div>
                      )}
                    </td>
                    <td className="py-3.5 pr-2 text-right">
                      <button onClick={() => openMember(member)} className="px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-2xs font-bold rounded-lg transition-colors cursor-pointer">Manage Access</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Phone cards: the table above is hidden below the md breakpoint. */}
          <div className={hasLoadError ? 'hidden' : 'md:hidden space-y-3'}>
            {!isLoading && members.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">No members found.</p>
            )}
            {isLoading && members.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">Loading members...</p>
            )}
            {members.map((member) => (
              <div key={member.id} className={`rounded-xl border p-4 space-y-3 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shrink-0 overflow-hidden shadow-xs">
                    {member.avatar_url ? <img src={member.avatar_url} className="w-full h-full object-cover" /> : <span>{member.avatar_initials || '??'}</span>}
                  </div>
                  <div className="min-w-0">
                    <div className={`font-semibold text-sm wrap-break-word ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{member.full_name || 'Pending Application'}</div>
                    <div className="text-2xs text-slate-500 font-medium break-all">@{member.username || 'no_handle'}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-md text-2xs font-semibold border ${itemBg}`}>{member.permission_tier || 'General Member'}</span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold ${member.operational_status === 'Active' ? 'bg-emerald-500/10 text-emerald-500' : member.operational_status === 'Under Review' ? 'bg-amber-500/10 text-amber-500' : (member.operational_status === 'Pending' || member.operational_status === 'Deactivated') ? 'bg-slate-500/10 text-slate-400' : 'bg-rose-500/10 text-rose-500'}`}>
                    {member.operational_status || 'Pending'}
                  </span>
                  {member.operational_status === 'Active' && !member.dues_start_month && (
                    <span className="text-2xs font-medium text-amber-500">Dues start not set</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openMember(member)}
                  className="w-full px-3 py-2 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-2xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Manage Access
                </button>
              </div>
            ))}
          </div>


          <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-800/40 text-xs">
            <span className="text-slate-500">
              {isLoading ? 'Loading…' : hasLoadError ? '' : totalCount === 0 ? 'No members found' : `Page ${page + 1} of ${totalPages} · ${totalCount} member${totalCount === 1 ? '' : 's'}`}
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
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
          <div className="flex min-h-full items-center justify-center p-4" onClick={() => setEditingUser(null)}>
            <form onSubmit={handleUpdateUser} className={`w-full max-w-sm p-6 rounded-2xl border space-y-4 ${containerBg}`} onClick={e => e.stopPropagation()}>
              <h3 className="text-base font-bold">Manage access</h3>
              <p className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{editingUser.full_name}</p>
              
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-400">Account Status</label>
                <select value={editStatus} onChange={e => { setEditStatus(e.target.value); if (e.target.value === 'Active' && !editDuesStart) setEditDuesStart(currentMonthKey()); }} className={`${inputBgStyle} w-full py-2`} required>
                  <option value="Pending">Pending (Awaiting Profile Setup)</option>
                  <option value="Under Review">Under Review (Waiting Room)</option><option value="Active">Active (Approved)</option><option value="Deactivated">Deactivated (admin must reactivate)</option><option value="Suspended">Suspended (admin only)</option>
                </select>

                <label className="block text-xs font-semibold text-slate-400 pt-2">Permission Tier</label>
                <select value={editTier} onChange={e => setEditTier(e.target.value)} className={`${inputBgStyle} w-full py-2`} required>
                  <option value="General Member">General Member (Read-Only)</option>
                  <option value="Venture Capitalist">Venture Capitalist (No Billing)</option>
                  <option value="Financial Analyst">Financial Analyst (Full Staff)</option>
                  <option value="Admin">Admin</option>
                </select>

                <label htmlFor="edit-department" className="block text-xs font-semibold text-slate-400 pt-2">Corporate department</label>
                <input id="edit-department" type="text" maxLength={80} value={editDepartment} onChange={e => setEditDepartment(e.target.value)} placeholder="e.g. Administration" className={`${inputBgStyle} sm:w-full! py-2`} />

                <label className="block text-xs font-semibold text-slate-400 pt-2">Dues start month</label>
                <select value={editDuesStart} onChange={e => setEditDuesStart(e.target.value)} className={`${inputBgStyle} w-full py-2`}>
                  <option value="">Not set (nothing owed yet)</option>
                  {duesStartOptions.map(key => (
                    <option key={key} value={key}>{formatMonthKey(key, 'long')}</option>
                  ))}
                </select>
                <p className="text-2xs text-slate-500">The first month this member owes dues. Earlier months are never counted against them.</p>
                {editingUser.dues_start_month && editDuesStart !== editingUser.dues_start_month && (
                  <p className="text-2xs text-amber-500">Changing this recalculates what this member owes.</p>
                )}
              </div>

              <div className={`pt-3 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <p className="text-xs font-semibold text-slate-400">Sign-in email</p>
                <p className="text-xs text-ink mt-1 break-all">{editingUser.email || 'None on file'}</p>
                {editingUser.id === currentUserId ? (
                  <p className="text-2xs text-slate-500 mt-1">Change your own under Settings → Profile.</p>
                ) : (
                  <button type="button" onClick={() => setIsChangingEmail(true)} disabled={isUpdating || isRejecting} className="mt-2 px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white font-bold rounded-xl cursor-pointer text-2xs disabled:opacity-50 transition-colors">
                    Change email…
                  </button>
                )}
              </div>

              {/* Two-factor recovery — for members who have lost their authenticator */}
              <div className={`pt-3 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <label className="block text-xs font-semibold text-slate-400">Two-Factor Authentication</label>
                {editingUser.id === currentUserId ? (
                  <p className="text-2xs text-slate-500 mt-1">Manage your own authenticators under Settings → Account.</p>
                ) : (
                  <>
                    <p className="text-2xs text-slate-500 mt-1">Removes every authenticator from this account. Use only after you have verified the member's identity.</p>
                    <button
                      type="button"
                      onClick={() => setShowClear2faConfirm(true)}
                      disabled={isUpdating || isRejecting}
                      className="mt-2 px-3 py-1.5 bg-amber-500/10 text-amber-500 hover:bg-amber-500 hover:text-white font-bold rounded-xl cursor-pointer text-2xs disabled:opacity-50 transition-colors"
                    >
                      Clear 2FA…
                    </button>
                  </>
                )}
              </div>
              
              <div className="flex justify-between items-center gap-2 pt-4">
                <button type="button" onClick={() => setShowRejectConfirm(true)} disabled={isRejecting} className="px-3 py-1.5 bg-rose-600/10 text-rose-500 hover:bg-rose-600 hover:text-white font-bold rounded-xl cursor-pointer text-2xs disabled:opacity-50 transition-colors">
                  {isRejecting ? 'Removing...' : 'Reject & Remove'}
                </button>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditingUser(null)} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
                  <button type="submit" disabled={isUpdating} className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isUpdating ? 'Saving...' : 'Save Permissions'}</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {isChangingEmail && editingUser && (
        <ChangeEmailModal
          currentEmail={editingUser.email || ''}
          member={{ id: editingUser.id, name: editingUser.full_name || 'this member' }}
          onClose={() => setIsChangingEmail(false)}
          onStarted={() => setRefresh(p => p + 1)}
        />
      )}

      {/* Custom reject-confirmation modal, styled to match the auth
          modals on the homepage — replaces the native window.confirm()
          + window.prompt() browser dialogs. */}
      {showRejectConfirm && editingUser && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
          onClick={() => !isRejecting && setShowRejectConfirm(false)}
        >
          <div
            className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-surface border border-line text-ink p-8 flex flex-col items-center text-center animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowRejectConfirm(false)}
              disabled={isRejecting}
              className="absolute top-4 right-4 p-2 rounded-full bg-raised hover:bg-line text-soft hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="w-20 h-20 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-6 relative">
              <svg className="w-9 h-9 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </div>

            <h2 className="text-2xl font-extrabold tracking-tight mb-2">Reject & Remove Member</h2>
            <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-1">This will permanently delete the account for</p>
            <p className="text-rose-400 font-semibold text-sm mb-6 break-all">{editingUser.full_name || 'this member'}</p>

            <div className="w-full border-t border-line mb-6" />

            <p className="text-xs text-ink leading-relaxed text-left w-full mb-6">
              Their account will be deleted entirely and their email flagged so they cannot sign up again until an admin clears the flag under Members, Flagged Emails. This cannot be undone.
            </p>

            <div className="w-full space-y-1.5 text-left mb-8">
              <label className="text-xs font-medium text-ink">Reason (optional, visible only to admins)</label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={2}
                placeholder="e.g. Suspicious email, failed verification..."
                className="w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-rose-500/80 transition-colors text-sm bg-raised border-line text-ink resize-none"
              />
            </div>

            <div className="w-full flex gap-3">
              <button
                onClick={() => setShowRejectConfirm(false)}
                disabled={isRejecting}
                className="flex-1 py-3 rounded-xl border border-line hover:bg-raised text-ink font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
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

      {/* Clear-2FA confirmation modal — same visual language as the
          reject modal above, in amber since it is recoverable (the
          member can enroll again) rather than destructive. */}
      {showClear2faConfirm && editingUser && (
        <div className="fixed inset-0 z-60 overflow-y-auto bg-black/70 backdrop-blur-md">
          <div className="flex min-h-full items-center justify-center p-4" onClick={() => !isClearing2fa && closeClear2faModal()}>
            <div
              className="relative w-full max-w-md rounded-3xl shadow-2xl bg-surface border border-line text-ink p-6 sm:p-8 flex flex-col items-center text-center animate-fade-in"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={closeClear2faModal}
                disabled={isClearing2fa}
                className="absolute top-4 right-4 p-2 rounded-full bg-raised hover:bg-line text-soft hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              <div className="w-20 h-20 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-6 relative">
                <svg className="w-9 h-9 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 119 0v3.75M3.75 21.75h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
              </div>

              <h2 className="text-2xl font-extrabold tracking-tight mb-2">Clear Two-Factor Authentication</h2>
              <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-1">This removes every authenticator from</p>
              <p className="text-amber-400 font-semibold text-sm mb-6 break-all">{editingUser.full_name || 'this member'}</p>

              <div className="w-full border-t border-line mb-6" />

              <p className="text-xs text-ink leading-relaxed text-left w-full mb-5">
                They are emailed straight away. Until they turn 2FA on again, the account is protected by its password and email alone. Staff accounts go back to the waiting room until they set it up again and you confirm it. If someone else got in, ask the member to reset their password too.
              </p>

              <label className="w-full flex items-start gap-3 text-left cursor-pointer mb-5">
                <input
                  type="checkbox"
                  checked={clear2faVerified}
                  onChange={(e) => setClear2faVerified(e.target.checked)}
                  disabled={isClearing2fa}
                  className="mt-0.5 h-4 w-4 accent-amber-500 cursor-pointer"
                />
                <span className="text-xs text-ink leading-relaxed">I have verified this member's identity outside the app.</span>
              </label>

              <div className="w-full space-y-1.5 text-left mb-8">
                <label className="text-xs font-medium text-ink">Reason (optional, saved in the audit log)</label>
                <textarea
                  value={clear2faReason}
                  onChange={(e) => setClear2faReason(e.target.value)}
                  rows={2}
                  maxLength={500}
                  disabled={isClearing2fa}
                  placeholder="e.g. Lost phone, confirmed by video call..."
                  className="w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-amber-500/80 transition-colors text-sm bg-raised border-line text-ink resize-none"
                />
              </div>

              <div className="w-full flex gap-3">
                <button
                  onClick={closeClear2faModal}
                  disabled={isClearing2fa}
                  className="flex-1 py-3 rounded-xl border border-line hover:bg-raised text-ink font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmClearMember2fa}
                  disabled={isClearing2fa || !clear2faVerified}
                  className="flex-1 py-3 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-amber-500/20 active:scale-95"
                >
                  {isClearing2fa ? 'Clearing...' : 'Clear 2FA'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}