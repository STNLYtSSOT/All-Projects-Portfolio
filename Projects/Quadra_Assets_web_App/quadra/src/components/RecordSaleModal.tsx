import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { formatCurrency, getRate, isUsingFallbackRates } from '../lib/currency';
import { type Position, todayKey } from '../lib/investments';
import { getContainerBg } from '../lib/theme';

interface RecordSaleModalProps {
  position: Position;
  isDarkMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Records that some or all of an investment was sold, or that all of it was lost. */
export default function RecordSaleModal({ position, isDarkMode, onClose, onSaved }: RecordSaleModalProps) {
  const held = position.units == null ? null : Number(position.units);
  const [isLoss, setIsLoss] = useState(false);
  const [date, setDate] = useState('');
  const [units, setUnits] = useState(held === null ? '' : String(held));
  const [received, setReceived] = useState('');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currency = position.invested_base_currency;
  const rate = currency === 'GHS' ? 1 : getRate(currency);
  const parsedUnits = Number(units);
  const parsedReceived = isLoss ? 0 : Number(received);
  const sellsAll = isLoss || held === null || parsedUnits === held;
  const isValid = (isLoss || (received.trim() !== '' && parsedReceived > 0))
    && (sellsAll || (parsedUnits > 0 && parsedUnits < (held ?? 0)));
  const needsLiveRate = !isLoss && currency !== 'GHS' && isUsingFallbackRates();
  const costGhs = Number(position.invested_amount_ghs) * (sellsAll ? 1 : parsedUnits / (held ?? 1));
  const receivedGhs = parsedReceived * rate;
  const result = receivedGhs - costGhs;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    setIsSaving(true);
    setError(null);
    try {
      const { error: saveError } = await supabase.rpc('sell_investment', {
        p_id: position.id, p_sold_on: date, p_units: sellsAll ? null : parsedUnits,
        p_proceeds: parsedReceived, p_note: note, p_fx_rate: rate,
      });
      if (saveError) throw saveError;
      onSaved(isLoss ? 'Loss recorded.' : 'Sale recorded.');
    } catch (err) {
      setError((err as { message?: string })?.message || 'Something went wrong. Please try again.');
      setIsSaving(false);
    }
  };

  const inputStyle = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;
  const labelStyle = 'text-2xs font-semibold text-slate-400';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const ghs = (amount: number) => formatCurrency(amount, 'GHS');
  const choice = (selected: boolean) => `flex-1 px-3 py-2 rounded-xl border text-xs font-semibold text-center cursor-pointer has-focus-visible:ring-2 ring-indigo-500 ${selected
    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-400' : isDarkMode ? 'border-slate-800 text-slate-400' : 'border-slate-300 text-slate-600'}`;

  const rows: [string, string][] = [
    [sellsAll ? 'Paid for it' : 'Paid for this part', ghs(costGhs)],
    ['Received', isValid ? ghs(receivedGhs) : '—'],
    [result < 0 ? 'Loss' : 'Gain', isValid ? ghs(Math.abs(result)) : '—'],
  ];

  return (
    <div className="m-0! fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
      <div className="flex min-h-full items-center justify-center p-4" onClick={onClose}>
        <form onSubmit={handleSubmit} role="dialog" aria-modal="true" aria-labelledby="sale-modal-title" className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${getContainerBg(isDarkMode)}`} onClick={e => e.stopPropagation()}>
          <div>
            <h3 id="sale-modal-title" className="text-base font-bold">Record a sale or loss</h3>
            <p className="text-2xs text-slate-500 mt-1 wrap-break-word">{position.vehicle_name}{held !== null && `, ${held.toLocaleString()} shares held`}</p>
          </div>

          <fieldset className="flex gap-2">
            <legend className="sr-only">What happened</legend>
            <label className={choice(!isLoss)}><input type="radio" name="sale-kind" className="sr-only" checked={!isLoss} onChange={() => setIsLoss(false)} />It was sold</label>
            <label className={choice(isLoss)}><input type="radio" name="sale-kind" className="sr-only" checked={isLoss} onChange={() => setIsLoss(true)} />All of it was lost</label>
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="sale-date" className={labelStyle}>{isLoss ? 'Date of the loss' : 'Date sold'}</label>
              <input id="sale-date" type="date" min={position.purchased_on ?? '2000-01-01'} max={todayKey()} value={date} onChange={e => setDate(e.target.value)} className={inputStyle} required />
            </div>
            {!isLoss && held !== null && (
              <div className="space-y-1">
                <label htmlFor="sale-units" className={labelStyle}>Shares sold</label>
                <input id="sale-units" type="number" step="any" min="0" max={held} value={units} onChange={e => setUnits(e.target.value)} className={inputStyle} required />
              </div>
            )}
          </div>
          {!isLoss && (
            <div className="space-y-1">
              <label htmlFor="sale-received" className={labelStyle}>Received after charges, in total ({currency})</label>
              <input id="sale-received" type="number" step="any" min="0" value={received} onChange={e => setReceived(e.target.value)} className={inputStyle} required />
            </div>
          )}

          <dl className={`rounded-xl p-3 text-2xs space-y-1 ${isDarkMode ? 'bg-raised' : 'bg-slate-50'}`} aria-live="polite">
            {rows.map(([label, text]) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-3">
                <dt className="text-slate-500">{label}</dt>
                <dd className={`font-semibold ${strongText}`}>{text}</dd>
              </div>
            ))}
            {!isLoss && currency !== 'GHS' && <p className="text-slate-500">Uses today's exchange rate: 1 {currency} = {ghs(rate)}</p>}
          </dl>

          <div className="space-y-1">
            <label htmlFor="sale-note" className={labelStyle}>Note (kept in the audit log)</label>
            <input id="sale-note" type="text" value={note} onChange={e => setNote(e.target.value)} placeholder={isLoss ? 'e.g. Trading account closed at zero' : 'e.g. Contract note from the broker'} minLength={3} maxLength={500} className={inputStyle} required />
          </div>

          {needsLiveRate && <p className="text-2xs text-amber-500">Live exchange rates are not available right now. Please try again later.</p>}
          {error && <p role="alert" className="text-2xs text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
            <button type="submit" disabled={isSaving || needsLiveRate || !isValid} className={`px-4 py-1.5 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer ${isLoss ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>{isSaving ? 'Saving...' : isLoss ? 'Record loss' : 'Record sale'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
