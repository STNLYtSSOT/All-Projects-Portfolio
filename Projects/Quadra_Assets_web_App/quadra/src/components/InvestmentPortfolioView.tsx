import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';


interface PortfolioProps {
  isDarkMode: boolean;
  activeCurrency: 'GHS' | 'USD' | 'EUR' | 'GBP';
  setActiveCurrency: (curr: 'GHS' | 'USD' | 'EUR' | 'GBP') => void;
}


interface PortfolioVehicleItem {
  id: string;
  vehicle_name: string;
  asset_class: 'Equities' | 'Fixed Income' | 'Real Estate' | 'Cash Reserve';
  invested_base_currency: 'GHS' | 'USD' | 'EUR' | 'GBP';
  input_invested_amount: number;
  input_current_valuation: number;
  invested_amount_ghs: number;
  current_valuation_ghs: number;
  created_at: string;
}

const EXCHANGE_RATES: Record<'GHS' | 'USD' | 'EUR' | 'GBP', number> = {
  GHS: 1.0,    // Ghana Cedi Base Reference
  USD: 15.10,  // 1 USD = 15.10 GHS
  EUR: 16.35,  // 1 EUR = 16.35 GHS
  GBP: 19.20   // 1 GBP = 19.20 GHS
};

const CURRENCY_SYMBOLS = { GHS: 'GH₵', USD: '$', EUR: '€', GBP: '£' };


export default function InvestmentPortfolioView({ isDarkMode, activeCurrency, setActiveCurrency }: PortfolioProps) {
  //const [activeCurrency, setActiveCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('USD');
  const [portfolioItems, setPortfolioItems] = useState<PortfolioVehicleItem[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [refreshToggle, setRefreshToggle] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  // New position capture fields
  const [vehicleName, setVehicleName] = useState('');
  const [assetClass, setAssetClass] = useState<'Equities' | 'Fixed Income' | 'Real Estate' | 'Cash Reserve'>('Equities');
  const [inputCurrency, setInputCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('GHS');
  const [investedAmount, setInvestedAmount] = useState('');
  const [currentValuation, setCurrentValuation] = useState('');

  const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  const itemBg = isDarkMode ? 'bg-[#161C2A] border-slate-800' : 'bg-slate-50 border-slate-100';
  const inputStyle = `px-3 py-2 text-xs rounded-xl border focus:outline-hidden bg-[#161C2A] text-white border-slate-800 ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`;

  useEffect(() => {
    const downloadPortfolioPools = async () => {
      try {
        setIsLoading(true);
        const { data, error } = await supabase
          .from('investment_portfolios')
          .select('*')
          .order('created_at', { ascending: false });
        if (data && !error) setPortfolioItems(data);
      } catch (err) {
        console.error('Failed querying live corporate asset holdings:', err);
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
      const currentRate = EXCHANGE_RATES[inputCurrency];

      const { error } = await supabase
        .from('investment_portfolios')
        .insert({
          vehicle_name: vehicleName.trim(),
          asset_class: assetClass,
          invested_base_currency: inputCurrency,
          input_invested_amount: parsedInvested,
          input_current_valuation: parsedValuation,
          invested_amount_ghs: parsedInvested * currentRate,
          current_valuation_ghs: parsedValuation * currentRate,
          logged_by: user?.id || null
        });

      if (error) throw error;
      setVehicleName('');
      setInvestedAmount('');
      setCurrentValuation('');
      setShowAddForm(false);
      setRefreshToggle(prev => prev + 1);
    } catch (err: unknown) {
      console.error('Asset position log operation failure:', (err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

    const convertValue = (ghsValue: number) => {
    return ghsValue / EXCHANGE_RATES[activeCurrency];
  };

  const formatCurrency = (ghsValue: number) => {
    const finalVal = convertValue(ghsValue);
    return `${CURRENCY_SYMBOLS[activeCurrency]}${finalVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Math reduction aggregates running across live tables arrays
  const netInvestedGhs = portfolioItems.reduce((acc, item) => acc + Number(item.invested_amount_ghs), 0);
  const netWorthGhs = portfolioItems.reduce((acc, item) => acc + Number(item.current_valuation_ghs), 0);
  const netYieldGhs = netWorthGhs - netInvestedGhs;
  const growthPercentage = netInvestedGhs > 0 ? ((netWorthGhs - netInvestedGhs) / netInvestedGhs) * 100 : 0;

  const totalSummaryCards = [
    { title: 'Portfolio Net Worth', value: formatCurrency(netWorthGhs), change: `${growthPercentage >= 0 ? '+' : ''}${growthPercentage.toFixed(1)}%`, up: growthPercentage >= 0, subtitle: 'Total asset valuation' },
    { title: 'Total Capital Allocated', value: formatCurrency(netInvestedGhs), change: '— Pool Base', up: true, subtitle: 'Original cost basis' },
    { title: 'Net Unrealised Yield', value: `${netYieldGhs >= 0 ? '+' : ''}${formatCurrency(netYieldGhs)}`, change: `${growthPercentage.toFixed(1)}% ROI`, up: netYieldGhs >= 0, subtitle: 'Accrued capital growth' },
  ];

  const getClassAllocationMetric = (targetClass: string, label: string, progressColor: string) => {
    const classItems = portfolioItems.filter(i => i.asset_class === targetClass);
    const classWorthGhs = classItems.reduce((acc, i) => acc + Number(i.current_valuation_ghs), 0);
    const ratioVal = netWorthGhs > 0 ? Math.round((classWorthGhs / netWorthGhs) * 100) : 0;
    return { class: label, holding: formatCurrency(classWorthGhs), ratio: `${ratioVal}%`, progress: ratioVal, color: progressColor };
  };

  const dynamicAllocations = [
    getClassAllocationMetric('Equities', 'Venture & Growth Equities', 'bg-indigo-500'),
    getClassAllocationMetric('Fixed Income', 'Government Treasuries / Bonds', 'bg-sky-500'),
    getClassAllocationMetric('Real Estate', 'Commodities & Real Estate', 'bg-emerald-500'),
    getClassAllocationMetric('Cash Reserve', 'Cash Liquidity Reserve', 'bg-amber-500'),
  ];


  
    if (isLoading) {
    return <div className="text-center py-12 text-xs text-slate-500">Recalculating live investment performance yields...</div>;
  }

  return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* Page Content Headers with Live Currency Filters Toggle */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Investment Portfolios</h2>
          <p className="text-xs text-slate-400 mt-0.5">Track institutional venture allocations, manage risk pools, and look at unrealised yield targets.</p>
        </div>
        
        <div className="flex items-center gap-2 self-start xl:self-center">
          <div className="flex bg-[#161C2A] p-1 border border-slate-800 rounded-xl gap-0.5">
            {(['GHS', 'USD', 'EUR', 'GBP'] as const).map((curr) => (
              <button key={curr} type="button" onClick={() => setActiveCurrency(curr)} className={`px-2.5 py-1 text-[10px] font-black rounded-lg transition-colors cursor-pointer ${activeCurrency === curr ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>{curr}</button>
            ))}
          </div>
          <button onClick={() => setShowAddForm(!showAddForm)} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer">{showAddForm ? 'Cancel Form' : '+ Add Asset Position'}</button>
        </div>
      </div>

      {/* Conditionally rendered Interactive Asset Input Prompter Deck */}
      {showAddForm && (
        <form onSubmit={handleLogAssetPosition} className={`p-5 rounded-2xl border space-y-4 max-w-3xl ${containerBg}`}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Venture Allocations Registration Gate</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <input type="text" placeholder="Vehicle Name" value={vehicleName} onChange={(e) => setVehicleName(e.target.value)} className={inputStyle} required />
            <select value={assetClass} onChange={(e) => setInputCurrency(e.target.value as 'GHS' | 'USD' | 'EUR' | 'GBP')}className={inputStyle}>
              <option value="Equities">Equities</option><option value="Fixed Income">Fixed Income</option><option value="Real Estate">Real Estate</option><option value="Cash Reserve">Cash Reserve</option>
            </select>
            <input type="number" step="any" placeholder="Invested Cost Basis" value={investedAmount} onChange={(e) => setInvestedAmount(e.target.value)} className={inputStyle} required />
            <input type="number" step="any" placeholder="Current Valuation" value={currentValuation} onChange={(e) => setCurrentValuation(e.target.value)} className={inputStyle} required />
            <select value={inputCurrency} onChange={(e) => setAssetClass(e.target.value as 'Equities' | 'Fixed Income' | 'Real Estate' | 'Cash Reserve')}className={inputStyle}>
              <option value="GHS">GHS (₵)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option><option value="GBP">GBP (£)</option>
            </select>
          </div>
          <div className="flex justify-end pt-1"><button type="submit" disabled={isSaving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer">{isSaving ? 'Deploying...' : 'Deploy Position Record'}</button></div>
        </form>
      )}

      {/* Analytics Highlights Grid Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {totalSummaryCards.map((m, idx) => (
          <div key={idx} className={`p-5 rounded-2xl border ${containerBg}`}>
            <p className="text-xs font-medium text-slate-400">{m.title}</p>
            <div className="flex items-baseline justify-between mt-2">
              <p className="text-2xl font-bold tracking-tight text-white">{m.value}</p>
              <span className={`text-[10px] font-bold ${m.up ? 'text-emerald-400' : 'text-rose-400'}`}>{m.change}</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">{m.subtitle}</p>
          </div>
        ))}
      </div>

      {/* Split Structure Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Side: Portfolio Diversification Distribution list */}
        <div className={`lg:col-span-5 p-6 rounded-2xl border flex flex-col justify-between ${containerBg}`}>
          <div><h3 className="text-sm font-bold text-white">Asset Class Allocation</h3><p className="text-[11px] text-slate-400 mt-0.5">Asset distribution by volume ratio.</p></div>
          <div className="space-y-4 mt-6 flex-1 flex flex-col justify-center">
            {dynamicAllocations.map((a, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex justify-between text-xs font-medium"><span className="text-slate-300">{a.class}</span><span className="text-slate-200">{a.holding} <span className="text-slate-500">({a.ratio})</span></span></div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden"><div style={{ width: `${a.progress}%` }} className={`h-full ${a.color} rounded-full`} /></div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Side: Ledger Table Inventory List */}
        <div className={`lg:col-span-7 p-6 rounded-2xl border ${containerBg}`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-white">Asset Holdings Tracking</h3>
            <span className="text-[10px] font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full">{portfolioItems.length} Active Vehicles</span>
          </div>

          {/* Desktop View Table Interface Layout */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className={`border-b text-[11px] font-bold uppercase tracking-wider text-slate-400 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                  <th className="pb-3 pl-1">Vehicle</th>
                  <th className="pb-3">Class</th>
                  <th className="pb-3">Invested</th>
                  <th className="pb-3">Valuation</th>
                  <th className="pb-3 pr-1 text-right">Yield</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/40' : 'divide-slate-200'}`}>
                {portfolioItems.map((row) => {
                  const itemYieldGhs = row.current_valuation_ghs - row.invested_amount_ghs;
                  const itemRoi = row.invested_amount_ghs > 0 ? (itemYieldGhs / row.invested_amount_ghs) * 100 : 0;
                  return (
                    <tr key={row.id} className="hover:bg-slate-500/5 transition-colors text-xs">
                      <td className="py-3.5 pl-1 font-medium text-slate-200">{row.vehicle_name}</td>
                      <td className="py-3.5"><span className={`px-2 py-0.5 rounded-md text-[10px] font-medium ${itemBg}`}>{row.asset_class}</span></td>
                      <td className="py-3.5 text-slate-400">{formatCurrency(row.invested_amount_ghs)}</td>
                      <td className="py-3.5 font-semibold text-slate-300">{formatCurrency(row.current_valuation_ghs)}</td>
                      <td className={`py-3.5 pr-1 text-right font-bold ${itemYieldGhs >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{itemYieldGhs >= 0 ? '+' : ''}{itemRoi.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile View Stacked Blocks List Layout Container */}
          <div className="block md:hidden space-y-3">
            {portfolioItems.map((row) => {
              const itemYieldGhs = row.current_valuation_ghs - row.invested_amount_ghs;
              const itemRoi = row.invested_amount_ghs > 0 ? (itemYieldGhs / row.invested_amount_ghs) * 100 : 0;
              return (
                <div key={row.id} className={`p-4 rounded-xl border flex flex-col gap-2.5 ${isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center justify-between">
                    <h4 className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{row.vehicle_name}</h4>
                    <span className={`text-xs font-black ${itemYieldGhs >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{itemYieldGhs >= 0 ? '+' : ''}{itemRoi.toFixed(1)}%</span>
                  </div>
                  <div className="flex items-center gap-2"><span className={`px-1.5 py-0.5 rounded-md text-[9px] font-medium border ${itemBg}`}>{row.asset_class}</span></div>
                  <div className={`grid grid-cols-2 gap-2 pt-2 border-t text-[11px] ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div><span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Invested Base</span><span className={isDarkMode ? 'text-slate-400' : 'text-slate-600'}>{formatCurrency(row.invested_amount_ghs)}</span></div>
                    <div className="text-right"><span className="text-slate-400 block text-[9px] uppercase font-bold tracking-wider">Current Value</span><span className={`font-semibold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{formatCurrency(row.current_valuation_ghs)}</span></div>
                  </div>
                </div>
              );
            })}
          </div>
 
        </div>

      </div>

    </div>
  );
}

