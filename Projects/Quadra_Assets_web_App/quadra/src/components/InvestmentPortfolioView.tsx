import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, getRate, formatCurrency as formatCurrencyShared } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import UpdateValueModal from './UpdateValueModal';
import ViewSkeleton from './ViewSkeleton';
import LoadError from './LoadError';
import Toast from './Toast';
import { useToast } from './useToast';
import { getContainerBg, getCompactInputStyle } from '../lib/theme';

interface PortfolioProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  permissionTier: string; // RBAC integration
}

interface PortfolioVehicleItem {
  id: string;
  vehicle_name: string;
  asset_class: 'Equities' | 'Fixed Income' | 'Real Estate' | 'Cash Reserve';
  invested_base_currency: CurrencyCode;
  input_invested_amount: number;
  input_current_valuation: number;
  invested_amount_ghs: number;
  current_valuation_ghs: number;
  created_at: string;
  valued_at?: string | null;
}

export default function InvestmentPortfolioView({ isDarkMode, activeCurrency, setActiveCurrency, permissionTier }: PortfolioProps) {
  const [portfolioItems, setPortfolioItems] = useState<PortfolioVehicleItem[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [valuing, setValuing] = useState<PortfolioVehicleItem | null>(null);
  const [refreshToggle, setRefreshToggle] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const { showToast, toastMessage, triggerToast } = useToast();

  const [vehicleName, setVehicleName] = useState('');
  const [assetClass, setAssetClass] = useState<'Equities' | 'Fixed Income' | 'Real Estate' | 'Cash Reserve'>('Equities');
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>('GHS');
  const [investedAmount, setInvestedAmount] = useState('');
  const [currentValuation, setCurrentValuation] = useState('');

  // Only the finance team adds positions or updates values; the database enforces the same rule.
  const canManagePositions = permissionTier === 'Admin' || permissionTier === 'Financial Analyst';

  // Strict Light/Dark Mode Fixes
  const containerBg = getContainerBg(isDarkMode);
  const itemBg = isDarkMode ? 'bg-raised border-slate-800' : 'bg-slate-50 border-slate-200';
  const inputStyle = getCompactInputStyle(isDarkMode);

  useEffect(() => {
    const downloadPortfolioPools = async () => {
      try {
        const { data, error } = await supabase.from('investment_portfolios').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        setPortfolioItems(data);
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
    if (!vehicleName.trim() || isNaN(parsedInvested) || isNaN(parsedValuation)) return;
    try {
      setIsSaving(true);
      const { data: { user } } = await supabase.auth.getUser();
      const currentRate = getRate(inputCurrency);
      const { error } = await supabase.from('investment_portfolios').insert({
        vehicle_name: vehicleName.trim(), asset_class: assetClass, invested_base_currency: inputCurrency, input_invested_amount: parsedInvested,
        input_current_valuation: parsedValuation, invested_amount_ghs: parsedInvested * currentRate, current_valuation_ghs: parsedValuation * currentRate,
        fx_rate_used: currentRate, logged_by: user?.id || null
      });
      if (error) throw error;
      setVehicleName(''); setInvestedAmount(''); setCurrentValuation(''); setShowAddForm(false); setRefreshToggle(prev => prev + 1);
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
  //const growthPercentage = netInvestedGhs > 0 ? ((netWorthGhs - netInvestedGhs) / netInvestedGhs) * 100 : 0;

  const valuedOn = (item: PortfolioVehicleItem) =>
    `As of ${new Date(item.valued_at ?? item.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const renderUpdateButton = (item: PortfolioVehicleItem) => (
    <button type="button" onClick={() => setValuing(item)} aria-label={`Update the value of ${item.vehicle_name}`} className="text-2xs font-bold text-indigo-500 hover:underline cursor-pointer">Update value</button>
  );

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
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <input type="text" placeholder="Vehicle Name" value={vehicleName} onChange={(e) => setVehicleName(e.target.value)} className={inputStyle} required />
            <select value={assetClass} onChange={(e) => setAssetClass(e.target.value as 'Equities' | 'Fixed Income' | 'Real Estate' | 'Cash Reserve')} className={inputStyle}>
            <option value="Equities">Equities</option>
            <option value="Fixed Income">Fixed Income</option>
            <option value="Real Estate">Real Estate</option>
            <option value="Cash Reserve">Cash Reserve</option>
            </select>
            <input type="number" step="any" placeholder="Invested Cost Basis" value={investedAmount} onChange={(e) => setInvestedAmount(e.target.value)} className={inputStyle} required />
            <input type="number" step="any" placeholder="Current Valuation" value={currentValuation} onChange={(e) => setCurrentValuation(e.target.value)} className={inputStyle} required />
            <select value={inputCurrency} onChange={(e) => setInputCurrency(e.target.value as CurrencyCode)} className={inputStyle}>
            <option value="GHS">GHS (₵)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option><option value="GBP">GBP (£)</option>
            </select>
          </div>
          <div className="flex justify-end pt-1"><button type="submit" disabled={isSaving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer">{isSaving ? 'Saving...' : 'Save position'}</button></div>
        </form>
      )}

      {/* Analytics Highlights Grid Row */}
      {!hasLoadError && <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: 'Current value', value: formatCurrency(netWorthGhs) },
          { title: 'Invested', value: formatCurrency(netInvestedGhs) },
          { title: 'Gain or loss', value: `${netYieldGhs >= 0 ? '+' : ''}${formatCurrency(netYieldGhs)}` }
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
        ) : portfolioItems.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-6">No positions logged yet.</p>
        )}
        <div className={portfolioItems.length === 0 || hasLoadError ? 'hidden' : 'hidden md:block'}>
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
            {portfolioItems.map((row) => {
              const itemYieldGhs = row.current_valuation_ghs - row.invested_amount_ghs;
              const itemRoi = row.invested_amount_ghs > 0 ? (itemYieldGhs / row.invested_amount_ghs) * 100 : 0;
              return (
                <tr key={row.id} className="hover:bg-slate-500/5 text-xs">
                  <td className={`py-3.5 pl-1 font-medium ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.vehicle_name}</td>
                  <td className="py-3.5"><span className={`px-2 py-0.5 rounded-md text-2xs font-medium ${itemBg} ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{row.asset_class}</span></td>
                  <td className="py-3.5 text-slate-500">{formatCurrency(row.invested_amount_ghs)}</td>
                  <td className={`py-3.5 font-semibold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{formatCurrency(row.current_valuation_ghs)}<span className="block text-2xs font-normal text-slate-500">{valuedOn(row)}</span></td>
                  <td className={`py-3.5 pr-1 text-right font-bold ${itemYieldGhs >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{itemYieldGhs >= 0 ? '+' : ''}{itemRoi.toFixed(1)}%</td>
                  {canManagePositions && <td className="py-3.5 pr-1 text-right">{renderUpdateButton(row)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>

        {/* Phone cards: the table above is hidden below the md breakpoint. */}
        <div className={hasLoadError ? 'hidden' : 'md:hidden space-y-3'}>
          {portfolioItems.map((row) => {
            const itemYieldGhs = row.current_valuation_ghs - row.invested_amount_ghs;
            const itemRoi = row.invested_amount_ghs > 0 ? (itemYieldGhs / row.invested_amount_ghs) * 100 : 0;
            return (
              <div key={row.id} className={`rounded-xl border p-4 space-y-3 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className={`text-xs font-bold wrap-break-word ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{row.vehicle_name}</h4>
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
                {canManagePositions && <div className="text-right">{renderUpdateButton(row)}</div>}
              </div>
            );
          })}
        </div>
      </div>
      {valuing && (
        <UpdateValueModal
          position={valuing} isDarkMode={isDarkMode}
          onClose={() => setValuing(null)}
          onSaved={message => { setValuing(null); triggerToast(message); setRefreshToggle(prev => prev + 1); }}
        />
      )}
      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}

