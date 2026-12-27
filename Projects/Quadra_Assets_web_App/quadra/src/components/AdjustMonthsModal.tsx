import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { formatCurrency } from '../lib/currency';
import { formatMonthKey } from '../lib/dues';
import { getContainerBg } from '../lib/theme';

type AdjustAction = 'clear' | 'top_up' | 'restore';

interface AdjustedMember {
  name: string;
  months: string[];
  owed_before: number;
  owed_after: number;
  top_up_after: number;
  credit_before: number;
  credit_after: number;
}

interface AdjustMonthsModalProps {
  isDarkMode: boolean;
  members: { id: string; name: string }[];
  /** Months that have already fallen due, oldest first. */
  monthOptions: string[];
  onClose: () => void;
  onSaved: () => void;
}

const ACTIONS: { value: AdjustAction; label: string; hint: string }[] = [
  { value: 'clear', label: 'Clear them', hint: 'What is still unpaid for these months is no longer owed.' },
  { value: 'top_up', label: 'Turn into a top-up', hint: 'Still owed, but payable later, by a date you choose.' },
  { value: 'restore', label: 'Undo an earlier change', hint: 'Cleared or top-up months go back to being owed as normal.' },
];

const EVERYONE = 'everyone';

const errorText = (err: unknown) => (err as { message?: string })?.message || 'Something went wrong. Please try again.';

/** Admin only: clear past months, turn them into a top-up, or undo either. */
export default function AdjustMonthsModal({ isDarkMode, members, monthOptions, onClose, onSaved }: AdjustMonthsModalProps) {
  // Starts empty so that nothing is ever changed for everyone by default.
  const [who, setWho] = useState('');
  const [action, setAction] = useState<AdjustAction>('clear');
  const [from, setFrom] = useState(monthOptions[monthOptions.length - 1] ?? '');
  const [to, setTo] = useState(monthOptions[monthOptions.length - 1] ?? '');
  const [payBy, setPayBy] = useState('');
  const [reason, setReason] = useState('');
  // The preview is kept with the choices it was made for, so a stale one is
  // never shown or saved against.
  const [preview, setPreview] = useState<{ key: string; rows: AdjustedMember[] | null; error: string | null } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const missing = !who ? 'Choose who this is for to see the new balances.'
    : action === 'top_up' && !payBy ? 'Choose the date to see the new balances.'
    : null;
  const choiceKey = [who, action, from, to, action === 'top_up' ? payBy : ''].join('|');
  const current = preview?.key === choiceKey ? preview : null;
  const rows = current?.rows ?? null;

  useEffect(() => {
    if (missing || !from || !to) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      // The database makes the change, measures it and undoes it, so the
      // preview is exactly what saving will do.
      const { data, error } = await supabase.rpc('adjust_dues_months', {
        p_user: who === EVERYONE ? null : who, p_action: action, p_from: from, p_to: to,
        p_pay_by: action === 'top_up' ? payBy : null, p_reason: null, p_preview: true,
      });
      if (!cancelled) setPreview({ key: choiceKey, rows: error ? null : (data as AdjustedMember[]), error: error ? errorText(error) : null });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [choiceKey, missing, who, action, from, to, payBy]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rows) return;
    try {
      setIsSaving(true);
      setSaveError(null);
      const { error } = await supabase.rpc('adjust_dues_months', {
        p_user: who === EVERYONE ? null : who, p_action: action, p_from: from, p_to: to,
        p_pay_by: action === 'top_up' ? payBy : null, p_reason: reason, p_preview: false,
      });
      if (error) throw error;
      onSaved();
    } catch (err) {
      setSaveError(errorText(err));
    } finally {
      setIsSaving(false);
    }
  };

  const ghs = (amount: number) => formatCurrency(Number(amount), 'GHS');
  const inputStyle = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;
  const labelStyle = 'text-2xs font-semibold text-slate-400';
  const rowBg = isDarkMode ? 'bg-raised' : 'bg-slate-50';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const describeMonths = (months: string[]) =>
    months.length === 1 ? formatMonthKey(months[0]) : `${months.length} months, ${formatMonthKey(months[0])} to ${formatMonthKey(months[months.length - 1])}`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
      <div className="flex min-h-full items-center justify-center p-4" onClick={onClose}>
        <form onSubmit={handleSave} className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${getContainerBg(isDarkMode)}`} onClick={e => e.stopPropagation()}>
          <div>
            <h3 className="text-base font-bold">Adjust past months</h3>
            <p className="text-2xs text-slate-500 mt-1">Recorded payments and fully paid months never change.</p>
          </div>

          <div className="space-y-1">
            <label htmlFor="adjust-member" className={labelStyle}>Who</label>
            <select id="adjust-member" value={who} onChange={e => setWho(e.target.value)} className={inputStyle} required>
              <option value="">Choose who</option>
              <option value={EVERYONE}>Everyone who pays dues</option>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="adjust-from" className={labelStyle}>First month</label>
              <select id="adjust-from" value={from} onChange={e => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} className={inputStyle}>
                {monthOptions.map(key => <option key={key} value={key}>{formatMonthKey(key, 'long')}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="adjust-to" className={labelStyle}>Last month</label>
              <select id="adjust-to" value={to} onChange={e => { setTo(e.target.value); if (e.target.value < from) setFrom(e.target.value); }} className={inputStyle}>
                {monthOptions.map(key => <option key={key} value={key}>{formatMonthKey(key, 'long')}</option>)}
              </select>
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className={`${labelStyle} mb-1`}>What to do with unpaid months</legend>
            {ACTIONS.map(option => (
              <label key={option.value} className={`flex items-start gap-3 rounded-xl px-3 py-2 cursor-pointer ${rowBg}`}>
                <input type="radio" name="adjust-action" checked={action === option.value} onChange={() => setAction(option.value)} className="mt-0.5 accent-indigo-600" />
                <span>
                  <span className={`block text-xs font-semibold ${strongText}`}>{option.label}</span>
                  <span className="block text-2xs text-slate-500">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {action === 'top_up' && (
            <div className="space-y-1">
              <label htmlFor="adjust-pay-by" className={labelStyle}>To be paid by</label>
              <input id="adjust-pay-by" type="date" min={new Date().toLocaleDateString('en-CA')} value={payBy} onChange={e => setPayBy(e.target.value)} className={inputStyle} required />
            </div>
          )}

          <div className={`rounded-xl p-3 text-2xs space-y-2 ${rowBg}`} aria-live="polite">
            <p className={`font-bold ${strongText}`}>What will change</p>
            {missing && <p className="text-slate-500">{missing}</p>}
            {!missing && !current && <p className="text-slate-500">Working it out...</p>}
            {current?.error && <p className="text-amber-500">{current.error}</p>}
            {rows?.map(row => (
              <div key={row.name}>
                <div className="flex flex-wrap justify-between gap-x-3">
                  <span className={`font-semibold ${strongText}`}>{row.name}</span>
                  <span className={`font-semibold ${strongText}`}>Owes {ghs(row.owed_before)} → {ghs(row.owed_after)}</span>
                </div>
                <p className="text-slate-500">
                  {describeMonths(row.months)}
                  {Number(row.top_up_after) > 0 && ` · includes top-up of ${ghs(row.top_up_after)}`}
                </p>
                {Number(row.credit_after) > Number(row.credit_before) && <p className="text-emerald-500">{ghs(row.credit_after)} kept as credit</p>}
              </div>
            ))}
          </div>

          <div className="space-y-1">
            <label htmlFor="adjust-reason" className={labelStyle}>Reason (kept in the audit log)</label>
            <input id="adjust-reason" type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Agreed at the December meeting" minLength={3} maxLength={500} className={inputStyle} required />
          </div>

          {saveError && <p className="text-2xs text-rose-400">{saveError}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
            <button type="submit" disabled={isSaving || !rows} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isSaving ? 'Saving...' : 'Save change'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
