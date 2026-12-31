import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';
import { readInvokeError } from '../lib/functionError';
import Toast from './Toast';
import { useToast } from './useToast';

interface Invitation {
  email: string;
  invited_at: string;
}

/** The database stops accepting an invitation after this many minutes. */
const INVITE_MINUTES = 60;
const MINUTE_MS = 60_000;

export default function InvitationsPanel({ isDarkMode }: { isDarkMode: boolean }) {
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [newEmail, setNewEmail] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const { showToast, toastMessage, triggerToast } = useToast();

  useEffect(() => {
    const loadInvitations = async () => {
      const { data, error } = await supabase
        .from('member_invites').select('email, invited_at').order('invited_at', { ascending: false });
      if (error) console.error('Failed loading invitations:', error);
      setLoadError(Boolean(error));
      setNowMs(Date.now());
      if (data) setInvitations(data);
    };
    loadInvitations();
  }, [refresh]);

  // Keeps the minutes left up to date while the page is open.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), MINUTE_MS / 2);
    return () => clearInterval(timer);
  }, []);

  const invite = async (email: string) => {
    setBusyEmail(email);
    setInviteError(null);
    const { data, error } = await supabase.functions.invoke('invite-member', { body: { email } });
    if (error) {
      setInviteError(await readInvokeError(error));
    } else {
      setNewEmail('');
      if (data?.emailed) triggerToast(`Invitation sent to ${email}.`);
      else setInviteError(`${email} can now sign up, but the email could not be sent. Send them this link and code yourself: ${window.location.origin}/?signup, code ${data?.code}`);
    }
    setBusyEmail(null);
    setRefresh(r => r + 1);
  };

  const cancel = async (email: string) => {
    setBusyEmail(email);
    setInviteError(null);
    const { error } = await supabase.rpc('admin_cancel_invite', { p_email: email });
    if (error) setInviteError(`Could not cancel the invitation: ${error.message}`);
    else triggerToast(`The invitation for ${email} is cancelled.`);
    setBusyEmail(null);
    setRefresh(r => r + 1);
  };

  const describeExpiry = (invitedAt: string) => {
    const minutesLeft = Math.ceil((new Date(invitedAt).getTime() + INVITE_MINUTES * MINUTE_MS - nowMs) / MINUTE_MS);
    if (minutesLeft <= 0) return 'Expired. Send it again to renew it.';
    return minutesLeft === 1 ? 'Ends within a minute' : `Ends in ${Math.min(minutesLeft, INVITE_MINUTES)} minutes`;
  };

  const containerBg = getContainerBg(isDarkMode);
  const heading = `text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`;
  const secondaryBtn = `px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`;

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className={`p-4 sm:p-6 rounded-2xl border ${containerBg}`}>
        <h3 className={heading}>Invite a member</h3>
        <p className="text-xs text-soft mt-1 mb-4">
          Only people you invite can create an account. The email gives them a code that lasts one hour, and they still need your approval before they see anything.
        </p>
        <form onSubmit={(e) => { e.preventDefault(); invite(newEmail.trim().toLowerCase()); }} className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            required
            aria-label="Email address to invite"
            placeholder="person@example.com"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            disabled={busyEmail !== null}
            className={`flex-1 min-w-0 px-4 py-2.5 rounded-xl text-sm border focus:outline-hidden focus:border-indigo-500 transition-colors ${isDarkMode ? 'bg-raised border-slate-800 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'}`}
          />
          <button type="submit" disabled={busyEmail !== null} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors">
            {busyEmail !== null && busyEmail === newEmail.trim().toLowerCase() ? 'Sending...' : 'Send invitation'}
          </button>
        </form>
        {inviteError && (
          <p role="alert" className="mt-3 p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-500 rounded-xl font-medium wrap-break-word">{inviteError}</p>
        )}
      </div>

      <div className={`p-4 sm:p-6 rounded-2xl border ${containerBg}`}>
        <h3 className={heading}>Waiting to sign up</h3>
        {loadError ? (
          <p className="text-xs text-rose-500 py-6 text-center">
            The invitations could not be loaded.{' '}
            <button type="button" onClick={() => setRefresh(r => r + 1)} className="underline font-semibold cursor-pointer">Try again</button>
          </p>
        ) : invitations === null ? (
          <p className="text-xs text-slate-500 py-6 text-center">Loading invitations...</p>
        ) : invitations.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No open invitations. People leave this list once they create their account.</p>
        ) : (
          <ul className={`mt-3 divide-y ${isDarkMode ? 'divide-slate-800/60' : 'divide-slate-200'}`}>
            {invitations.map(({ email, invited_at }) => (
              <li key={email} className="py-3 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-semibold break-all ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{email}</p>
                  <p className="text-xs text-soft mt-0.5">{describeExpiry(invited_at)}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => invite(email)} disabled={busyEmail !== null} className={secondaryBtn}>Send again</button>
                  <button type="button" onClick={() => cancel(email)} disabled={busyEmail !== null} className={secondaryBtn}>Cancel invitation</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
