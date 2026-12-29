import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, CURRENCY_LIST, formatCurrency, getRate, isUsingFallbackRates } from '../lib/currency';
import { getContainerBg } from '../lib/theme';

export interface EditableLedgerEntry {
  id: string;
  description: string;
  category: string;
  base_currency: CurrencyCode;
  input_amount: number;
  amount_in_ghs: number;
  fx_rate_used?: number | null;
  status: 'Completed' | 'Pending';
}

interface LedgerEntryModalProps {
  mode: 'correct' | 'remove';
  entry: EditableLedgerEntry;
  isDarkMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Corrects or removes one capital or liability entry. The audit log keeps the old figures. */
export default function LedgerEntryModal({ mode, entry, isDarkMode, onClose, onSaved }: LedgerEntryModalProps) {
  const [description, setDescription] = useState(entry.description);
  const [category, setCategory] = useState(entry.category);
  const [amount, setAmount] = useState(String(entry.input_amount));
  const [currency, setCurrency] = useState<CurrencyCode>(entry.base_currency);
  const [status, setStatus] = useState(entry.status);
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRemoving = mode === 'remove';
  const parsedAmount = Number(amount);
  const sameCurrency = currency === entry.base_currency;
  // The database works this out the same way: the original day's rate stays
  // unless the currency itself was wrong.
  const rate = currency === 'GHS' ? 1
    : sameCurrency ? Number(entry.fx_rate_used) || Number(entry.amount_in_ghs) / Number(entry.input_amount) || getRate(currency)
    : getRate(currency);
  const newGhs = sameCurrency && parsedAmount === Number(entry.input_amount) ? Number(entry.amount_in_ghs) : parsedAmount * rate;
  const needsLiveRate = !isRemoving && !sameCurrency && currency !== 'GHS' && isUsingFallbackRates();
  const isUnchanged = description.trim() === entry.description && category.trim() === entry.category
    && sameCurrency && parsedAmount === Number(entry.input_amount) && status === entry.status;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      const { error: saveError } = isRemoving
        ? await supabase.rpc('remove_ledger_entry', { p_id: entry.id, p_reason: reason })
        : await supabase.rpc('correct_ledger_entry', {
            p_id: entry.id, p_description: description, p_category: category, p_currency: currency,
            p_amount: parsedAmount, p_status: status, p_reason: reason, p_fx_rate: getRate(currency),
          });
      if (saveError) throw saveError;
      onSaved(isRemoving ? 'Entry removed.' : 'Entry corrected.');
    } catch (err) {
      setError((err as { message?: string })?.message || 'Something went wrong. Please try again.');
      setIsSaving(false);
    }
  };

  const inputStyle = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;
  const labelStyle = 'text-2xs font-semibold text-slate-400';
  const rowBg = isDarkMode ? 'bg-raised' : 'bg-slate-50';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const ghs = (value: number) => formatCurrency(Number(value), 'GHS');

  return (
    <div className="m-0! fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
      <div className="flex min-h-full items-center justify-center p-4" onClick={onClose}>
        <form onSubmit={handleSubmit} role="dialog" aria-modal="true" aria-labelledby="ledger-modal-title" className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${getContainerBg(isDarkMode)}`} onClick={e => e.stopPropagation()}>
          <div>
            <h3 id="ledger-modal-title" className="text-base font-bold">{isRemoving ? 'Remove this entry?' : 'Correct this entry'}</h3>
            <p className="text-2xs text-slate-500 mt-1">
              {isRemoving ? 'It will no longer count in any total. The audit log keeps a copy.' : 'All totals follow the correction. The audit log keeps the old details.'}
            </p>
          </div>

          {isRemoving ? (
            <div className={`rounded-xl p-3 text-xs flex justify-between gap-3 ${rowBg}`}>
              <div className="min-w-0">
                <p className={`font-semibold wrap-break-word ${strongText}`}>{entry.description}</p>
                <p className="text-2xs text-slate-500 wrap-break-word">{entry.category}</p>
              </div>
              <span className={`font-bold shrink-0 ${strongText}`}>{ghs(entry.amount_in_ghs)}</span>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <label htmlFor="ledger-description" className={labelStyle}>Source or description</label>
                <input id="ledger-description" type="text" value={description} onChange={e => setDescription(e.target.value)} maxLength={300} className={inputStyle} required />
              </div>
              <div className="space-y-1">
                <label htmlFor="ledger-category" className={labelStyle}>Category</label>
                <input id="ledger-category" type="text" value={category} onChange={e => setCategory(e.target.value)} maxLength={100} className={inputStyle} required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="ledger-amount" className={labelStyle}>Amount</label>
                  <input id="ledger-amount" type="number" step="any" min="0" value={amount} onChange={e => setAmount(e.target.value)} className={inputStyle} required />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ledger-currency" className={labelStyle}>Currency</label>
                  <select id="ledger-currency" value={currency} onChange={e => setCurrency(e.target.value as CurrencyCode)} className={inputStyle}>
                    {CURRENCY_LIST.map(code => <option key={code} value={code}>{code}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="ledger-status" className={labelStyle}>Status</label>
                <select id="ledger-status" value={status} onChange={e => setStatus(e.target.value as 'Completed' | 'Pending')} className={inputStyle}>
                  <option value="Completed">Completed</option><option value="Pending">Pending</option>
                </select>
              </div>
              <div className={`rounded-xl p-3 text-2xs ${rowBg}`} aria-live="polite">
                <div className="flex flex-wrap justify-between gap-x-3">
                  <span className="text-slate-500">Counts as</span>
                  <span className={`font-semibold ${strongText}`}>
                    {parsedAmount > 0 && newGhs !== Number(entry.amount_in_ghs) ? `${ghs(entry.amount_in_ghs)} → ${ghs(newGhs)}` : ghs(entry.amount_in_ghs)}
                  </span>
                </div>
                {currency !== 'GHS' && <p className="text-slate-500 mt-1">{sameCurrency ? 'Keeps the exchange rate from when it was entered' : "Uses today's exchange rate"}: 1 {currency} = {ghs(rate)}</p>}
              </div>
            </>
          )}

          <div className="space-y-1">
            <label htmlFor="ledger-reason" className={labelStyle}>Reason (kept in the audit log)</label>
            <input id="ledger-reason" type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder={isRemoving ? 'e.g. Entered twice' : 'e.g. Amount was typed wrong'} minLength={3} maxLength={500} className={inputStyle} required />
          </div>

          {needsLiveRate && <p className="text-2xs text-amber-500">Live exchange rates are not available right now, so the currency cannot be changed yet.</p>}
          {error && <p role="alert" className="text-2xs text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
            <button type="submit" disabled={isSaving || needsLiveRate || (!isRemoving && (isUnchanged || !(parsedAmount > 0)))} className={`px-4 py-1.5 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer ${isRemoving ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
              {isSaving ? 'Saving...' : isRemoving ? 'Remove entry' : 'Save correction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
