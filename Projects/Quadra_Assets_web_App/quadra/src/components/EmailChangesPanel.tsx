import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { readInvokeError } from '../lib/functionError';
import { getContainerBg } from '../lib/theme';

interface WaitingChange {
  id: string;
  user_id: string;
  old_email: string;
  new_email: string;
  started_by: string | null;
  two_factor: boolean;
  confirmed_at: string;
  name: string;
}

interface EmailChangesPanelProps {
  isDarkMode: boolean;
  currentUserId: string | null;
  refresh: number;
  triggerToast: (message: string, durationMs?: number) => void;
  onChanged: () => void;
}

/** Confirmed requests for a new sign-in email, for the Admin to decide on. */
export default function EmailChangesPanel({ isDarkMode, currentUserId, refresh, triggerToast, onChanged }: EmailChangesPanelProps) {
  const [changes, setChanges] = useState<WaitingChange[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [checkedId, setCheckedId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase
        .from('email_change_requests').select('id, user_id, old_email, new_email, started_by, two_factor, confirmed_at')
        .in('status', ['waiting', 'approved']).order('confirmed_at');
      const { data: people, error: peopleError } = data?.length
        ? await supabase.from('profiles').select('id, full_name').in('id', data.map(c => c.user_id))
        : { data: [], error: null };
      if (cancelled) return;
      if (error || peopleError) console.error('Loading email changes failed:', error ?? peopleError);
      setLoadFailed(!!(error || peopleError));
      setChanges((data ?? []).map(c => ({ ...c, name: people?.find(p => p.id === c.user_id)?.full_name || 'Member' })));
    };
    load();
    return () => { cancelled = true; };
  }, [refresh, reload]);

  const decide = async (change: WaitingChange, approve: boolean) => {
    setSavingId(change.id);
    try {
      if (approve) {
        const { data, error } = await supabase.functions.invoke('change-email', { body: { action: 'approve', id: change.id } });
        if (error) throw new Error(await readInvokeError(error));
        triggerToast(data?.emailed === false
          ? `${change.name}'s email was changed, but not every notice could be sent. Tell them yourself.`
          : `${change.name} now signs in with ${change.new_email}.`, 5000);
      } else {
        const { error } = await supabase.rpc('decline_email_change', { p_id: change.id });
        if (error) throw new Error(error.message);
        triggerToast(`Declined. ${change.name}'s email stays the same.`);
      }
      onChanged();
    } catch (err) {
      console.error('Deciding on an email change failed:', err);
      triggerToast(err instanceof Error ? err.message : 'That did not work. Try again.', 5000);
    }
    setCheckedId(null);
    setSavingId(null);
    setReload(n => n + 1);
  };

  if (!loadFailed && changes.length === 0) return null;

  return (
    <section className={`p-6 rounded-2xl border ${getContainerBg(isDarkMode)}`}>
      <h3 className="text-base font-bold text-ink">Email changes to approve</h3>
      {loadFailed ? (
        <p className="text-xs text-soft mt-1">
          The email changes could not be loaded.{' '}
          <button type="button" onClick={() => setReload(n => n + 1)} className="font-bold text-indigo-500 hover:underline cursor-pointer">Try again</button>
        </p>
      ) : (
        <>
          <p className="text-xs text-soft mt-1 mb-4">Whoever controls this address can reset the account's password. Call the member on a number you already know before you approve.</p>
          <ul className="space-y-3">
            {changes.map(change => {
              const isOwn = change.user_id === currentUserId;
              return (
                <li key={change.id} className="p-4 rounded-xl bg-raised flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">{change.name}{isOwn && ' (you)'}</p>
                    <p className="text-xs text-soft mt-0.5 break-all">From {change.old_email}</p>
                    <p className="text-xs text-ink mt-0.5 break-all">To <span className="font-semibold">{change.new_email}</span></p>
                    <p className="text-xs text-soft mt-0.5">
                      {change.started_by ? 'Started by an Admin' : change.two_factor ? 'Asked with password and two-factor' : 'Asked with password only, no two-factor on this account'}
                      {`, address confirmed ${new Date(change.confirmed_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                    <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                      <input type="checkbox" checked={checkedId === change.id} onChange={e => setCheckedId(e.target.checked ? change.id : null)} className="h-4 w-4 accent-indigo-500 cursor-pointer" />
                      {isOwn ? 'I asked for this myself' : 'I spoke to them and it was them'}
                    </label>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => decide(change, true)} disabled={checkedId !== change.id || savingId !== null} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl cursor-pointer transition-colors">
                        {savingId === change.id ? 'Saving...' : 'Approve'}
                      </button>
                      <button type="button" onClick={() => decide(change, false)} disabled={savingId !== null} className="px-4 py-2 bg-rose-600/10 text-rose-500 hover:bg-rose-600 hover:text-white disabled:opacity-50 text-xs font-bold rounded-xl cursor-pointer transition-colors">
                        Decline
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
