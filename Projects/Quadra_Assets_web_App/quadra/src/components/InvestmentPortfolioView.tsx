import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, getRate, formatCurrency as formatCurrencyShared } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import UpdateValueModal from './UpdateValueModal';
import AutoPriceModal from './AutoPriceModal';
import RecordSaleModal from './RecordSaleModal';
import InvestmentEntryModal, { type InvestmentEntryAction } from './InvestmentEntryModal';
import ViewSkeleton from './ViewSkeleton';
import LoadError from './LoadError';
import Toast from './Toast';
import { useToast } from './useToast';
import { getContainerBg, getCompactInputStyle } from '../lib/theme';
import { ASSET_CLASSES, type AssetClass, type Position, type Sale, todayKey } from '../lib/investments';
import { formatDateKey } from '../lib/dues';

interface PortfolioProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  permissionTier: string; // RBAC integration
}

export default function InvestmentPortfolioView({ isDarkMode, activeCurrency, setActiveCurrency, permissionTier }: PortfolioProps) {
  const [portfolioItems, setPortfolioItems] = useState<Position[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [sales, setSales] = useState<Sale[]>([]);
  const [selling, setSelling] = useState<Position | null>(null);
  const [entryAction, setEntryAction] = useState<InvestmentEntryAction | null>(null);
  const [valuing, setValuing] = useState<Position | null>(null);
  const [autoPricing, setAutoPricing] = useState<Position | null>(null);
  const [refreshToggle, setRefreshToggle] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const { showToast, toastMessage, triggerToast } = useToast();

  const [vehicleName, setVehicleName] = useState('');
  const [assetClass, setAssetClass] = useState<AssetClass>('Equities');
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>('GHS');
  const [investedAmount, setInvestedAmount] = useState('');
  const [currentValuation, setCurrentValuation] = useState('');
  const [purchasedOn, setPurchasedOn] = useState('');
  const [units, setUnits] = useState('');
  const [ticker, setTicker] = useState('');

  // Only the finance team adds positions or updates values; the database enforces the same rule.
  const canManagePositions = permissionTier === 'Admin' || permissionTier === 'Financial Analyst';

  // Strict Light/Dark Mode Fixes
  const containerBg = getContainerBg(isDarkMode);
  const itemBg = isDarkMode ? 'bg-raised border-slate-800' : 'bg-slate-50 border-slate-200';
  const inputStyle = `w-full ${getCompactInputStyle(isDarkMode)}`;

  useEffect(() => {
    const downloadPortfolioPools = async () => {
      try {
        const [positionsRes, salesRes] = await Promise.all([
          supabase.from('investment_portfolios').select('*').order('created_at', { ascending: false }),
          supabase.from('investment_sales').select('*').order('sold_on', { ascending: false }).order('created_at', { ascending: false }),
        ]);
        if (positionsRes.error || salesRes.error) throw positionsRes.error || salesRes.error;
        setPortfolioItems(positionsRes.data);
        setSales(salesRes.data);
        setHasLoadError(false);
      } catch (err) {
        console.error('Failed querying live corporate asset holdings:', err);
        setHasLoadError(true);
      } finally {
        setIsLoading(false);
      }
    };
    downloadPortfolioPools();
  }, [refreshToggle]);

  const handleLogAssetPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedInvested = parseFloat(investedAmount);
    const parsedValuation = parseFloat(currentValuation);
    if (!vehicleName.trim() || !(parsedInvested > 0) || !(parsedValuation >= 0)) return;
    // An automatic price needs the number of shares and a price in cedis.
    const canAutoPrice = assetClass === 'Equities' && inputCurrency === 'GHS' && Number(units) > 0;
    try {
      setIsSaving(true);
      const { data: { user } } = await supabase.auth.getUser();
      const currentRate = getRate(inputCurrency);
      const { error } = await supabase.from('investment_portfolios').insert({
        vehicle_name: vehicleName.trim(), asset_class: assetClass, invested_base_currency: inputCurrency, input_invested_amount: parsedInvested,
        input_current_valuation: parsedValuation, invested_amount_ghs: parsedInvested * currentRate, current_valuation_ghs: parsedValuation * currentRate,
        fx_rate_used: currentRate, purchased_on: purchasedOn, units: units.trim() === '' ? null : Number(units),
        ticker: canAutoPrice ? ticker.trim().toUpperCase() || null : null, logged_by: user?.id || null
      });
      if (error) throw error;
      setVehicleName(''); setInvestedAmount(''); setCurrentValuation(''); setPurchasedOn(''); setUnits(''); setTicker(''); setShowAddForm(false); setRefreshToggle(prev => prev + 1);
    } catch (err) {
      console.error('Asset position log failure:', err);
      triggerToast('This position could not be saved. Please try again.', 5000);
    } finally {
      setIsSaving(false);
    }
  };

  const formatCurrency = (ghsValue: number) => formatCurrencyShared(ghsValue, activeCurrency);

  const netInvestedGhs = portfolioItems.reduce((acc, item) => acc + Number(item.invested_amount_ghs), 0);
  const netWorthGhs = portfolioItems.reduce((acc, item) => acc + Number(item.current_valuation_ghs), 0);
  const netYieldGhs = netWorthGhs - netInvestedGhs;
  const realisedGhs = sales.reduce((acc, sale) => acc + Number(sale.proceeds_ghs) - Number(sale.cost_ghs), 0);
  const heldItems = portfolioItems.filter(item => !item.closed_on);
  const signed = (ghsValue: number) => `${ghsValue > 0 ? '+' : ghsValue < 0 ? '-' : ''}${formatCurrency(Math.abs(ghsValue))}`;

  const valuedOn = (item: Position) => item.price_date
    ? `${formatCurrencyShared(Number(item.unit_price), 'GHS')} a share, ${formatDateKey(item.price_date)}`
    : `As of ${new Date(item.valued_at ?? item.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const describe = (item: Position) => [
    item.units != null && `${Number(item.units).toLocaleString()} shares`,
    item.purchased_on && `bought ${formatDateKey(item.purchased_on)}`,
    item.ticker && `automatic price (${item.ticker})`,
  ].filter(Boolean).join(', ');
  const actionStyle = 'text-2xs font-bold text-indigo-500 hover:underline cursor-pointer whitespace-nowrap';
  const renderActions = (item: Position) => {
    // A position with a recorded sale is corrected by taking the sale back first.
    const hasSales = sales.some(sale => sale.investment_id === item.id);
    return (
      <div className="flex flex-wrap justify-end gap-x-3 gap-y-1">
        <button type="button" onClick={() => setValuing(item)} aria-label={`Update the value of ${item.vehicle_name}`} className={actionStyle}>Update value</button>
        {(item.ticker || (item.asset_class === 'Equities' && item.invested_base_currency === 'GHS')) && <button type="button" onClick={() => setAutoPricing(item)} aria-label={`Automatic price for ${item.vehicle_name}`} className={actionStyle}>Auto price</button>}
        <button type="button" onClick={() => setSelling(item)} aria-label={`Record ${item.vehicle_name} as sold or lost`} className={actionStyle}>Sold or lost</button>
        {!hasSales && <button type="button" onClick={() => setEntryAction({ mode: 'correct', position: item })} aria-label={`Correct ${item.vehicle_name}`} className={actionStyle}>Correct</button>}
        {!hasSales && <button type="button" onClick={() => setEntryAction({ mode: 'remove', position: item })} aria-label={`Remove ${item.vehicle_name}`} className={`${actionStyle} text-rose-500!`}>Remove</button>}
      </div>
    );
  };
  const closeAndRefresh = (message: string) => {
    setValuing(null); setAutoPricing(null); setSelling(null); setEntryAction(null);
    triggerToast(message);
    setRefreshToggle(prev => prev + 1);
  };
  const labelStyle = 'text-2xs font-semibold text-slate-400';

  if (isLoading) return <ViewSkeleton label="Loading investments" />;

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Investments</h2>
          <p className="text-sm text-soft mt-1">What was invested, what it is worth now, and the gain or loss.</p>
        </div>
        <div className="flex items-center gap-2 self-start xl:self-center">
          <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} />
          
          {canManagePositions && (
            <button onClick={() => setShowAddForm(!showAddForm)} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer">{showAddForm ? 'Cancel' : '+ Add position'}</button>
          )}
        </div>
      </div>

      {showAddForm && canManagePositions && (
        <form onSubmit={handleLogAssetPosition} className={`p-5 rounded-2xl border space-y-4 max-w-3xl ${containerBg}`}>
          <h3 className="text-base font-bold">Add a position</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <label className="block space-y-1"><span className={labelStyle}>Name</span>
              <input type="text" placeholder="e.g. MTN Ghana" value={vehicleName} onChange={(e) => setVehicleName(e.target.value)} maxLength={200} className={inputStyle} required /></label>
            <label className="block space-y-1"><span className={labelStyle}>Class</span>
              <select value={assetClass} onChange={(e) => setAssetClass(e.target.value as AssetClass)} className={inputStyle}>
                {ASSET_CLASSES.map(option => <option key={option} value={option}>{option}</option>)}
              </select></label>
            <label className="block space-y-1"><span className={labelStyle}>Date bought</span>
              <input type="date" min="2000-01-01" max={todayKey()} value={purchasedOn} onChange={(e) => setPurchasedOn(e.target.value)} className={inputStyle} required /></label>
            <label className="block space-y-1"><span className={labelStyle}>Shares (optional)</span>
              <input type="number" step="any" min="0.000001" value={units} onChange={(e) => setUnits(e.target.value)} className={inputStyle} /></label>
            <label className="block space-y-1"><span className={labelStyle}>Paid in total, with charges</span>
              <input type="number" step="any" min="0.01" value={investedAmount} onChange={(e) => setInvestedAmount(e.target.value)} className={inputStyle} required /></label>
            <label className="block space-y-1"><span className={labelStyle}>Worth now, in total</span>
              <input type="number" step="any" min="0" value={currentValuation} onChange={(e) => setCurrentValuation(e.target.value)} className={inputStyle} required /></label>
            <label className="block space-y-1"><span className={labelStyle}>Currency</span>
              <select value={inputCurrency} onChange={(e) => setInputCurrency(e.target.value as CurrencyCode)} className={inputStyle}>
                <option value="GHS">GHS (₵)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option><option value="GBP">GBP (£)</option>
              </select></label>
            {assetClass === 'Equities' && inputCurrency === 'GHS' && (
              <label className="block space-y-1"><span className={labelStyle}>Ghana Stock Exchange code (optional)</span>
                <input type="text" placeholder="e.g. MTNGH" value={ticker} onChange={(e) => setTicker(e.target.value)} maxLength={12} pattern="\s*[A-Za-z0-9\-]{2,12}\s*" title="2 to 12 letters or numbers" className={inputStyle} /></label>
            )}
          </div>
          {assetClass === 'Equities' && inputCurrency === 'GHS' && ticker.trim() !== '' && (
            <p className="text-2xs text-slate-500">{Number(units) > 0 ? 'The value will follow the closing price each trading day.' : 'Enter the number of shares too, so the value can follow the closing price.'}</p>
          )}
          <p className="text-2xs text-slate-500">
            {inputCurrency === 'GHS' ? 'If it was sold or lost since, add it first, then choose "Sold or lost" beside it.'
              : `Converted at today's rate: 1 ${inputCurrency} = ${formatCurrencyShared(getRate(inputCurrency), 'GHS')}. For an older purchase paid in cedis, enter the cedis instead.`}
          </p>
          <div className="flex justify-end pt-1"><button type="submit" disabled={isSaving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer">{isSaving ? 'Saving...' : 'Save position'}</button></div>
        </form>
      )}

      {/* Analytics Highlights Grid Row */}
      {!hasLoadError && <div className={`grid grid-cols-1 gap-4 ${sales.length > 0 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3'}`}>
        {[
          { title: 'Current value', value: formatCurrency(netWorthGhs) },
          { title: 'Invested', value: formatCurrency(netInvestedGhs) },
          { title: 'Gain or loss so far', value: signed(netYieldGhs) },
          ...(sales.length > 0 ? [{ title: 'Result of sales and losses', value: signed(realisedGhs) }] : [])
        ].map((m, idx) => (
          <div key={idx} className={`p-5 rounded-2xl border ${containerBg}`}>
            <p className="text-xs font-medium text-slate-400">{m.title}</p>
            <p className={`font-display text-2xl font-bold tracking-tight mt-2 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{m.value}</p>
          </div>
        ))}
      </div>}

      {/* Table Section */}
      <div className={`p-6 rounded-2xl border overflow-x-auto ${containerBg}`}>
        <h3 className={`text-base font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Holdings</h3>
        {hasLoadError ? (
          <LoadError message="The investments could not be loaded." onRetry={() => setRefreshToggle(prev => prev + 1)} />
        ) : heldItems.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-6">{sales.length > 0 ? 'Nothing is held right now.' : 'No positions logged yet.'}</p>
        )}
        <div className={heldItems.length === 0 || hasLoadError ? 'hidden' : 'hidden md:block'}>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className={`border-b text-2xs font-bold text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
              <th className="pb-3 pl-1">Vehicle</th>
              <th className="pb-3">Class</th>
              <th className="pb-3">Invested</th>
              <th className="pb-3">Valuation</th>
              <th className="pb-3 pr-1 text-right">Yield</th>
              {canManagePositions && <th className="pb-3 pr-1"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
            {heldItems.map((row) => {
              const itemYieldGhs = row.current_valuation_ghs - row.invested_amount_ghs;
              const itemRoi = row.invested_amount_ghs > 0 ? (itemYieldGhs / row.invested_amount_ghs) * 100 : 0;
              return (
                <tr key={row.id} className="hover:bg-slate-500/5 text-xs">
                  <td className={`py-3.5 pl-1 font-medium ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.vehicle_name}<span className="block text-2xs font-normal text-slate-500">{describe(row)}</span></td>
                  <td className="py-3.5"><span className={`px-2 py-0.5 rounded-md text-2xs font-medium ${itemBg} ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{row.asset_class}</span></td>
                  <td className="py-3.5 text-slate-500">{formatCurrency(row.invested_amount_ghs)}</td>
                  <td className={`py-3.5 font-semibold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{formatCurrency(row.current_valuation_ghs)}<span className="block text-2xs font-normal text-slate-500">{valuedOn(row)}</span></td>
                  <td className={`py-3.5 pr-1 text-right font-bold ${itemYieldGhs >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{itemYieldGhs >= 0 ? '+' : ''}{itemRoi.toFixed(1)}%</td>
                  {canManagePositions && <td className="py-3.5 pr-1 text-right">{renderActions(row)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>

        {/* Phone cards: the table above is hidden below the md breakpoint. */}
        <div className={hasLoadError ? 'hidden' : 'md:hidden space-y-3'}>
          {heldItems.map((row) => {
            const itemYieldGhs = row.current_valuation_ghs - row.invested_amount_ghs;
            const itemRoi = row.invested_amount_ghs > 0 ? (itemYieldGhs / row.invested_amount_ghs) * 100 : 0;
            return (
              <div key={row.id} className={`rounded-xl border p-4 space-y-3 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className={`text-xs font-bold wrap-break-word ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.vehicle_name}</h4>
                    <p className="text-2xs text-slate-500">{describe(row)}</p>
                    <span className={`inline-block mt-1 px-2 py-0.5 rounded-md text-2xs font-medium border ${itemBg} ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{row.asset_class}</span>
                  </div>
                  <span className={`text-xs font-black shrink-0 ${itemYieldGhs >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{itemYieldGhs >= 0 ? '+' : ''}{itemRoi.toFixed(1)}%</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-2xs">
                  <div>
                    <p className="text-slate-500">Invested</p>
                    <p className={`font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{formatCurrency(row.invested_amount_ghs)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Valuation</p>
                    <p className={`font-semibold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{formatCurrency(row.current_valuation_ghs)}</p>
                    <p className="text-slate-500">{valuedOn(row)}</p>
                  </div>
                </div>
                {canManagePositions && renderActions(row)}
              </div>
            );
          })}
        </div>
      </div>
      {!hasLoadError && sales.length > 0 && (
        <div className={`p-6 rounded-2xl border ${containerBg}`}>
          <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Sold or lost</h3>
          <ul className={`mt-2 divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
            {sales.map(sale => {
              const position = portfolioItems.find(item => item.id === sale.investment_id);
              const result = Number(sale.proceeds_ghs) - Number(sale.cost_ghs);
              return (
                <li key={sale.id} className="py-3.5 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-xs">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className={`font-medium wrap-break-word ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{position?.vehicle_name}</p>
                    <p className="text-2xs text-slate-500 wrap-break-word">{Number(sale.proceeds_ghs) === 0 ? 'Lost' : 'Sold'} {formatDateKey(sale.sold_on)}{sale.units != null && `, ${Number(sale.units).toLocaleString()} shares`}. {sale.note}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-bold ${result >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{signed(result)}</p>
                    <p className="text-2xs text-slate-500">Paid {formatCurrency(Number(sale.cost_ghs))}, received {formatCurrency(Number(sale.proceeds_ghs))}</p>
                    {canManagePositions && position && <button type="button" onClick={() => setEntryAction({ mode: 'undo', position, sale })} aria-label={`Take back this entry for ${position.vehicle_name}`} className={`${actionStyle} mt-1`}>Take back</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {selling && <RecordSaleModal position={selling} isDarkMode={isDarkMode} onClose={() => setSelling(null)} onSaved={closeAndRefresh} />}
      {entryAction && <InvestmentEntryModal action={entryAction} isDarkMode={isDarkMode} onClose={() => setEntryAction(null)} onSaved={closeAndRefresh} />}
      {autoPricing && <AutoPriceModal position={autoPricing} isDarkMode={isDarkMode} onClose={() => setAutoPricing(null)} onSaved={closeAndRefresh} />}
      {valuing && (
        <UpdateValueModal
          position={valuing} isDarkMode={isDarkMode}
          onClose={() => setValuing(null)} onSaved={closeAndRefresh}
        />
      )}
      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}

