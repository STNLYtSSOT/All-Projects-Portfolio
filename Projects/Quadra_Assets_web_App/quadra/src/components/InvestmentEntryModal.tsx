import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, CURRENCY_LIST, formatCurrency, getRate, isUsingFallbackRates } from '../lib/currency';
import { ASSET_CLASSES, type AssetClass, type Position, type Sale, todayKey } from '../lib/investments';
import { formatDateKey } from '../lib/dues';
import { getContainerBg } from '../lib/theme';

export type InvestmentEntryAction =
  | { mode: 'correct' | 'remove'; position: Position }
  | { mode: 'undo'; position: Position; sale: Sale };

interface InvestmentEntryModalProps {
  action: InvestmentEntryAction;
  isDarkMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const TEXT = {
  correct: { title: 'Correct this investment', hint: 'All totals follow the correction. The audit log keeps the old details.', button: 'Save correction', done: 'Investment corrected.', example: 'e.g. Cost was typed wrong' },
  remove: { title: 'Remove this investment?', hint: 'Only for an entry made by mistake. If it was sold or lost, use "Sold or lost" instead.', button: 'Remove investment', done: 'Investment removed.', example: 'e.g. Entered twice' },
  undo: { title: 'Take this back?', hint: 'The investment goes back to how it was before this sale or loss.', button: 'Take it back', done: 'Sale or loss taken back.', example: 'e.g. Recorded on the wrong investment' },
};

/** Corrects or removes an investment, or takes back a recorded sale or loss. */
export default function InvestmentEntryModal({ action, isDarkMode, onClose, onSaved }: InvestmentEntryModalProps) {
  const { mode, position } = action;
  const text = TEXT[mode];
  const [name, setName] = useState(position.vehicle_name);
  const [assetClass, setAssetClass] = useState<AssetClass>(position.asset_class);
  const [currency, setCurrency] = useState<CurrencyCode>(position.invested_base_currency);
  const [cost, setCost] = useState(String(position.input_invested_amount));
  const [units, setUnits] = useState(position.units == null ? '' : String(Number(position.units)));
  const [purchasedOn, setPurchasedOn] = useState(position.purchased_on ?? '');
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsLiveRate = mode === 'correct' && currency !== 'GHS' && currency !== position.invested_base_currency && isUsingFallbackRates();
  const isUnchanged = name.trim() === position.vehicle_name && assetClass === position.asset_class && currency === position.invested_base_currency
    && Number(cost) === Number(position.input_invested_amount) && purchasedOn === (position.purchased_on ?? '')
    && (units.trim() === '' ? position.units == null : position.units != null && Number(units) === Number(position.units));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      const { error: saveError } = action.mode === 'undo'
        ? await supabase.rpc('undo_investment_sale', { p_sale_id: action.sale.id, p_reason: reason })
        : action.mode === 'remove'
          ? await supabase.rpc('remove_investment', { p_id: position.id, p_reason: reason })
          : await supabase.rpc('correct_investment', {
              p_id: position.id, p_name: name, p_class: assetClass, p_currency: currency, p_cost: Number(cost),
              p_units: units.trim() === '' ? null : Number(units), p_purchased_on: purchasedOn || null,
              p_reason: reason, p_fx_rate: getRate(currency),
            });
      if (saveError) throw saveError;
      onSaved(text.done);
    } catch (err) {
      setError((err as { message?: string })?.message || 'Something went wrong. Please try again.');
      setIsSaving(false);
    }
  };

  const inputStyle = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;
  const labelStyle = 'text-2xs font-semibold text-slate-400';
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';

  return (
    <div className="m-0! fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
      <div className="flex min-h-full items-center justify-center p-4" onClick={onClose}>
        <form onSubmit={handleSubmit} role="dialog" aria-modal="true" aria-labelledby="investment-modal-title" className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${getContainerBg(isDarkMode)}`} onClick={e => e.stopPropagation()}>
          <div>
            <h3 id="investment-modal-title" className="text-base font-bold">{text.title}</h3>
            <p className="text-2xs text-slate-500 mt-1">{text.hint}</p>
          </div>

          {action.mode !== 'correct' ? (
            <div className={`rounded-xl p-3 text-xs flex justify-between gap-3 ${isDarkMode ? 'bg-raised' : 'bg-slate-50'}`}>
              <div className="min-w-0">
                <p className={`font-semibold wrap-break-word ${strongText}`}>{position.vehicle_name}</p>
                <p className="text-2xs text-slate-500">{action.mode === 'undo' ? `${Number(action.sale.proceeds_ghs) === 0 ? 'Lost' : 'Sold'} ${formatDateKey(action.sale.sold_on)}` : position.asset_class}</p>
              </div>
              <span className={`font-bold shrink-0 ${strongText}`}>{formatCurrency(Number(action.mode === 'undo' ? action.sale.cost_ghs : position.invested_amount_ghs), 'GHS')}</span>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <label htmlFor="investment-name" className={labelStyle}>Name</label>
                <input id="investment-name" type="text" value={name} onChange={e => setName(e.target.value)} maxLength={200} className={inputStyle} required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="investment-class" className={labelStyle}>Class</label>
                  <select id="investment-class" value={assetClass} onChange={e => setAssetClass(e.target.value as AssetClass)} className={inputStyle}>
                    {ASSET_CLASSES.map(option => <option key={option} value={option}>{option}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="investment-date" className={labelStyle}>Date bought</label>
                  <input id="investment-date" type="date" min="2000-01-01" max={todayKey()} value={purchasedOn} onChange={e => setPurchasedOn(e.target.value)} className={inputStyle} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="investment-cost" className={labelStyle}>Paid, with charges</label>
                  <input id="investment-cost" type="number" step="any" min="0" value={cost} onChange={e => setCost(e.target.value)} className={inputStyle} required />
                </div>
                <div className="space-y-1">
                  <label htmlFor="investment-currency" className={labelStyle}>Currency</label>
                  <select id="investment-currency" value={currency} onChange={e => setCurrency(e.target.value as CurrencyCode)} className={inputStyle}>
                    {CURRENCY_LIST.map(code => <option key={code} value={code}>{code}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="investment-units" className={labelStyle}>Shares (optional)</label>
                  <input id="investment-units" type="number" step="any" min="0" value={units} onChange={e => setUnits(e.target.value)} className={inputStyle} />
                </div>
              </div>
            </>
          )}

          <div className="space-y-1">
            <label htmlFor="investment-reason" className={labelStyle}>Reason (kept in the audit log)</label>
            <input id="investment-reason" type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder={text.example} minLength={3} maxLength={500} className={inputStyle} required />
          </div>

          {needsLiveRate && <p className="text-2xs text-amber-500">Live exchange rates are not available right now, so the currency cannot be changed yet.</p>}
          {error && <p role="alert" className="text-2xs text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
            <button type="submit" disabled={isSaving || needsLiveRate || (mode === 'correct' && (isUnchanged || !(Number(cost) > 0)))} className={`px-4 py-1.5 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer ${mode === 'correct' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}>{isSaving ? 'Saving...' : text.button}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
