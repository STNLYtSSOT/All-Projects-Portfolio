import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, formatCurrency, getRate, isUsingFallbackRates } from '../lib/currency';
import { getContainerBg } from '../lib/theme';

interface UpdateValueModalProps {
  position: {
    id: string;
    vehicle_name: string;
    invested_base_currency: CurrencyCode;
    input_current_valuation: number;
    invested_amount_ghs: number;
    current_valuation_ghs: number;
  };
  isDarkMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Records what an investment is worth now. What was paid for it never changes. */
export default function UpdateValueModal({ position, isDarkMode, onClose, onSaved }: UpdateValueModalProps) {
  const [value, setValue] = useState('');
  const [source, setSource] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currency = position.invested_base_currency;
  const rate = currency === 'GHS' ? 1 : getRate(currency);
  const needsLiveRate = currency !== 'GHS' && isUsingFallbackRates();
  const parsedValue = Number(value);
  const isValid = value.trim() !== '' && parsedValue >= 0;
  const cost = Number(position.invested_amount_ghs);
  const oldGhs = Number(position.current_valuation_ghs);
  const newGhs = parsedValue * rate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    setIsSaving(true);
    setError(null);
    try {
      const { error: saveError } = await supabase.rpc('update_investment_value', {
        p_id: position.id, p_value: parsedValue, p_source: source, p_fx_rate: rate,
      });
      if (saveError) throw saveError;
      onSaved('Value updated.');
    } catch (err) {
      setError((err as { message?: string })?.message || 'Something went wrong. Please try again.');
      setIsSaving(false);
    }
  };

  const inputStyle = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;
  const labelStyle = 'text-2xs font-semibold text-slate-400';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const ghs = (amount: number) => formatCurrency(amount, 'GHS');
  const signed = (amount: number) => `${amount > 0 ? '+' : amount < 0 ? '-' : ''}${ghs(Math.abs(amount))}`;

  const rows: [string, string][] = [
    ['Paid for it', ghs(cost)],
    ['Current value', isValid ? `${ghs(oldGhs)} → ${ghs(newGhs)}` : ghs(oldGhs)],
    ['Gain or loss', isValid ? `${signed(oldGhs - cost)} → ${signed(newGhs - cost)}` : signed(oldGhs - cost)],
  ];

  return (
    <div className="m-0! fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
      <div className="flex min-h-full items-center justify-center p-4" onClick={onClose}>
        <form onSubmit={handleSubmit} role="dialog" aria-modal="true" aria-labelledby="value-modal-title" className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${getContainerBg(isDarkMode)}`} onClick={e => e.stopPropagation()}>
          <div>
            <h3 id="value-modal-title" className="text-base font-bold">Update current value</h3>
            <p className="text-2xs text-slate-500 mt-1 wrap-break-word">{position.vehicle_name}. What was paid for it stays the same.</p>
          </div>

          <div className="space-y-1">
            <label htmlFor="value-amount" className={labelStyle}>Worth now, in total ({currency})</label>
            <input id="value-amount" type="number" step="any" min="0" value={value} onChange={e => setValue(e.target.value)} placeholder={`Was ${Number(position.input_current_valuation).toLocaleString()}`} className={inputStyle} required autoFocus />
          </div>

          <dl className={`rounded-xl p-3 text-2xs space-y-1 ${isDarkMode ? 'bg-raised' : 'bg-slate-50'}`} aria-live="polite">
            {rows.map(([label, text]) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-3">
                <dt className="text-slate-500">{label}</dt>
                <dd className={`font-semibold ${strongText}`}>{text}</dd>
              </div>
            ))}
            {currency !== 'GHS' && <p className="text-slate-500">Uses today's exchange rate: 1 {currency} = {ghs(rate)}</p>}
          </dl>

          <div className="space-y-1">
            <label htmlFor="value-source" className={labelStyle}>Where the new value comes from (kept in the audit log)</label>
            <input id="value-source" type="text" value={source} onChange={e => setSource(e.target.value)} placeholder="e.g. Broker statement, 31 December" minLength={3} maxLength={500} className={inputStyle} required />
          </div>

          {needsLiveRate && <p className="text-2xs text-amber-500">Live exchange rates are not available right now. Please try again later.</p>}
          {error && <p role="alert" className="text-2xs text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
            <button type="submit" disabled={isSaving || needsLiveRate || !isValid} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isSaving ? 'Saving...' : 'Save new value'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
