import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { formatCurrency } from '../lib/currency';
import { formatDateKey } from '../lib/dues';
import { type Position } from '../lib/investments';
import { getContainerBg } from '../lib/theme';

interface AutoPriceModalProps {
  position: Position;
  isDarkMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Turns automatic Ghana Stock Exchange prices on or off for one investment. */
export default function AutoPriceModal({ position, isDarkMode, onClose, onSaved }: AutoPriceModalProps) {
  const [code, setCode] = useState(position.ticker ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanCode = code.trim().toUpperCase();
  const isValid = /^[A-Z0-9-]{2,12}$/.test(cleanCode) && cleanCode !== position.ticker;

  const save = async (ticker: string | null) => {
    setIsSaving(true);
    setError(null);
    try {
      const { error: saveError } = await supabase.rpc('set_investment_ticker', { p_id: position.id, p_ticker: ticker });
      if (saveError) throw saveError;
      onSaved(ticker ? 'Automatic price is on.' : 'Automatic price is off.');
    } catch (err) {
      setError((err as { message?: string })?.message || 'Something went wrong. Please try again.');
      setIsSaving(false);
    }
  };

  const inputStyle = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`;

  return (
    <div className="m-0! fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs">
      <div className="flex min-h-full items-center justify-center p-4" onClick={onClose}>
        <form onSubmit={e => { e.preventDefault(); if (isValid) save(cleanCode); }} role="dialog" aria-modal="true" aria-labelledby="auto-price-title" className={`w-full max-w-md p-6 rounded-2xl border space-y-4 ${getContainerBg(isDarkMode)}`} onClick={e => e.stopPropagation()}>
          <div>
            <h3 id="auto-price-title" className="text-base font-bold">Automatic price</h3>
            <p className="text-2xs text-slate-500 mt-1 wrap-break-word">{position.vehicle_name} follows its closing price on the Ghana Stock Exchange, checked every trading evening.</p>
          </div>

          <div className="space-y-1">
            <label htmlFor="auto-price-code" className="text-2xs font-semibold text-slate-400">Share code</label>
            <input id="auto-price-code" type="text" value={code} onChange={e => setCode(e.target.value)} placeholder="e.g. MTNGH" maxLength={12} autoCapitalize="characters" className={inputStyle} required autoFocus />
          </div>

          {position.price_date && position.unit_price != null && (
            <p className="text-2xs text-slate-500">Last price: {formatCurrency(Number(position.unit_price), 'GHS')} a share on {formatDateKey(position.price_date)} ({position.price_source}).</p>
          )}
          <p className="text-2xs text-slate-500">If a price is missing or has moved more than 25% at once, the last good value stays and the finance team gets an alert. You can still update the value by hand.</p>
          <p className="text-2xs text-slate-500">Ghana Stock Exchange closing prices, from 3News, checked against <a href="https://www.statsgh.com" target="_blank" rel="noreferrer" className="underline">StatsGH</a> (CC BY 4.0).</p>
          {error && <p role="alert" className="text-2xs text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2">
            {position.ticker && <button type="button" disabled={isSaving} onClick={() => save(null)} className="mr-auto px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs text-rose-500 disabled:opacity-50">Turn off</button>}
            <button type="button" onClick={onClose} className={`px-3 py-1.5 font-bold rounded-xl cursor-pointer text-2xs ${isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600'}`}>Cancel</button>
            <button type="submit" disabled={isSaving || !isValid} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold rounded-xl disabled:opacity-50 cursor-pointer">{isSaving ? 'Saving...' : position.ticker ? 'Change code' : 'Turn on'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
