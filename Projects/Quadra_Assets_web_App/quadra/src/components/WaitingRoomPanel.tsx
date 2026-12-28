import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';

export interface WaitingStaff {
  user_id: string;
  full_name: string | null;
  email: string | null;
  permission_tier: string;
  factor_id: string | null;
  device_name: string | null;
  set_up_at: string | null;
}

interface WaitingRoomPanelProps {
  isDarkMode: boolean;
  /** Changes whenever the member list was reloaded. */
  refresh: number;
  triggerToast: (message: string, durationMs?: number) => void;
  /** The Admin says the member did not set this up. */
  onNotThem: (member: WaitingStaff) => void;
}

/** Staff accounts that cannot enter yet, with the Admin's confirm step. */
export default function WaitingRoomPanel({ isDarkMode, refresh, triggerToast, onNotThem }: WaitingRoomPanelProps) {
  const [waiting, setWaiting] = useState<WaitingStaff[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [checkedId, setCheckedId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase.rpc('admin_list_waiting_staff');
      if (cancelled) return;
      if (error) console.error('Loading the waiting room failed:', error);
      setLoadFailed(!!error);
      setWaiting(error ? [] : (data as WaitingStaff[]) ?? []);
    };
    load();
    return () => { cancelled = true; };
  }, [refresh, reload]);

  const letIn = async (member: WaitingStaff) => {
    setSavingId(member.user_id);
    const { error } = await supabase.rpc('admin_confirm_staff_two_factor', { p_user: member.user_id, p_factor: member.factor_id });
    if (error) {
      console.error('Letting a member in failed:', error);
      triggerToast(error.message, 5000);
    } else {
      triggerToast(`${member.full_name || 'Member'} can now go in.`);
    }
    setCheckedId(null);
    setSavingId(null);
    setReload(n => n + 1);
  };

  if (!loadFailed && waiting.length === 0) return null;

  return (
    <section className={`p-6 rounded-2xl border ${getContainerBg(isDarkMode)}`}>
      <h3 className="text-base font-bold text-ink">Waiting room</h3>
      {loadFailed ? (
        <p className="text-xs text-soft mt-1">
          The waiting room could not be loaded.{' '}
          <button type="button" onClick={() => setReload(n => n + 1)} className="font-bold text-indigo-500 hover:underline cursor-pointer">Try again</button>
        </p>
      ) : (
        <>
          <p className="text-xs text-soft mt-1 mb-4">These accounts can see company records, so they stay out until two-factor is on and you confirm it was them. Call or meet the member first, because a stolen password is enough to get this far.</p>
          <ul className="space-y-3">
            {waiting.map(member => (
              <li key={member.user_id} className="p-4 rounded-xl bg-raised flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink truncate">{member.full_name || 'No name yet'}</p>
                  <p className="text-xs text-soft mt-0.5 break-words">{member.permission_tier} · {member.email}</p>
                  <p className="text-xs text-soft mt-0.5">
                    {member.factor_id && member.set_up_at
                      ? `Set up two-factor on ${new Date(member.set_up_at).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                      : 'Has not set up two-factor yet'}
                  </p>
                </div>
                {member.factor_id && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                    <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checkedId === member.user_id}
                        onChange={e => setCheckedId(e.target.checked ? member.user_id : null)}
                        className="h-4 w-4 accent-indigo-500 cursor-pointer"
                      />
                      I spoke to them and it was them
                    </label>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => letIn(member)} disabled={checkedId !== member.user_id || savingId !== null} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl cursor-pointer transition-colors">
                        {savingId === member.user_id ? 'Saving...' : 'Let them in'}
                      </button>
                      <button type="button" onClick={() => onNotThem(member)} disabled={savingId !== null} className="px-4 py-2 bg-rose-600/10 text-rose-500 hover:bg-rose-600 hover:text-white disabled:opacity-50 text-xs font-bold rounded-xl cursor-pointer transition-colors">
                        Not them
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
