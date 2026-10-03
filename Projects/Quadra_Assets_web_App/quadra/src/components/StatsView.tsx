import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, formatCurrency, getRatesFetchedAt, isUsingFallbackRates, areRatesStale, RATES_ATTRIBUTION_URL } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import { getContainerBg, getInnerBg } from '../lib/theme';

export default function StatsView({ isDarkMode }: { isDarkMode: boolean }) {
  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>('USD');
  const [isLoading, setIsLoading] = useState(true);

  // Core accumulated financial states tracking normalized Ghana Cedis (GHS)
  const [totalInflowsGhs, setTotalInflowsGhs] = useState(0);
  const [totalOutflowsGhs, setTotalOutflowsGhs] = useState(0);
  const [totalCapitalGhs, setTotalCapitalGhs] = useState(0);
  const [totalDebtGhs, setTotalDebtGhs] = useState(0);
  const [, setPortfolioWorthGhs] = useState(0);
  const [duesCompliance, setDuesCompliance] = useState(100); // Share of dues owed so far that has been paid

  interface AssetAllocationSlice { category: string; assetClass: string; exposurePercent: number; valuationGhs: number }
  const [assetAllocation, setAssetAllocation] = useState<AssetAllocationSlice[]>([]);

  interface QuarterlyDues { label: string; totalGhs: number }
  const [quarterlyDues, setQuarterlyDues] = useState<QuarterlyDues[]>([]);

  const containerBg = getContainerBg(isDarkMode);
  const innerBg = getInnerBg(isDarkMode);
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const trackBg = isDarkMode ? 'bg-slate-800' : 'bg-slate-200';
  const dashedBorder = isDarkMode ? 'border-slate-800' : 'border-slate-300';

    useEffect(() => {
    const aggregateGlobalIntelligenceHub = async () => {
      try {
        setIsLoading(true);
        // A. Pull metrics from your dynamic capital and liabilities ledgers
        const { data: ledgers } = await supabase.from('company_ledgers').select('entry_type, amount_in_ghs, status');
        const activeLedgers = ledgers || [];
        
        const capitalSum = activeLedgers.filter(l => l.entry_type === 'capital').reduce((s, l) => s + Number(l.amount_in_ghs), 0);
        const debtSum = activeLedgers.filter(l => l.entry_type === 'liabilities').reduce((s, l) => s + Number(l.amount_in_ghs), 0);

        setTotalCapitalGhs(capitalSum);
        setTotalDebtGhs(debtSum);
        setTotalOutflowsGhs(debtSum); // Tracks running expenditures base

        // B. Dues figures come from the database: the same calculation the Dues
        // page uses, so they follow each member's own start month and the real
        // monthly amount instead of a fixed 200 and a count of every profile.
        const { data: duesTotalsData } = await supabase.rpc('get_dues_totals');
        const duesTotals = Array.isArray(duesTotalsData) ? duesTotalsData[0] : duesTotalsData;
        const collectedDuesGhs = Number(duesTotals?.collected_ghs ?? 0);
        const expectedDuesGhs = Number(duesTotals?.expected_ghs ?? 0);
        const appliedDuesGhs = Number(duesTotals?.applied_ghs ?? 0);
        setDuesCompliance(expectedDuesGhs > 0 ? Math.min(100, Math.round((appliedDuesGhs / expectedDuesGhs) * 100)) : 100);

        // Raw ledger rows are still read for the quarterly collection chart below.
        const { data: duesPaid } = await supabase.from('member_dues_ledgers').select('amount_paid_ghs, due_month');

        // C. Extract investments values
        const { data: portfolio } = await supabase.from('investment_portfolios').select('asset_class, current_valuation_ghs');
        const activePortfolio = portfolio || [];
        
        const valuationGhs = activePortfolio.reduce((s, i) => s + Number(i.current_valuation_ghs), 0);

        setPortfolioWorthGhs(valuationGhs);
        setTotalInflowsGhs(collectedDuesGhs + valuationGhs);

        // Real per-asset-class allocation breakdown, replacing what were
        // previously 3 hardcoded percentages (Treasury Bonds, Real
        // Estate/REITs, Cash Liquidity) alongside 1 genuinely-computed
        // one (Growth Equities). All four are now computed the same way.
        const CLASS_LABELS: Record<string, string> = {
          'Equities': 'Growth Equities',
          'Fixed Income': 'Treasury Bonds',
          'Real Estate': 'Real Estate / REITs',
          'Cash Reserve': 'Cash Liquidity',
        };
        const classTotals: Record<string, number> = {};
        activePortfolio.forEach(p => {
          const cls = p.asset_class || 'Unclassified';
          classTotals[cls] = (classTotals[cls] || 0) + Number(p.current_valuation_ghs || 0);
        });
        const allocation: AssetAllocationSlice[] = Object.keys(CLASS_LABELS).map(assetClass => ({
          category: CLASS_LABELS[assetClass],
          assetClass,
          valuationGhs: classTotals[assetClass] || 0,
          exposurePercent: valuationGhs > 0 ? Math.round(((classTotals[assetClass] || 0) / valuationGhs) * 100) : 0,
        }));
        setAssetAllocation(allocation);

        // Real quarterly dues collection trend, replacing the hardcoded
        // [35, 50, 68, 90] bars. This is genuinely derivable now that
        // member_dues_ledgers tracks due_month (Section E); a true
        // historical portfolio ROI-over-time chart is NOT yet derivable
        // from the schema, since investment_portfolios only stores a
        // current snapshot valuation, not a valuation history — that
        // would need a separate time-series table to be added later.
        const quarterTotals: Record<string, number> = {};
        (duesPaid || []).forEach((d: { amount_paid_ghs: number; due_month: string | null }) => {
          if (!d.due_month) return;
          const date = new Date(d.due_month);
          const quarter = Math.floor(date.getMonth() / 3) + 1;
          const key = `Q${quarter} ${date.getFullYear()}`;
          quarterTotals[key] = (quarterTotals[key] || 0) + Number(d.amount_paid_ghs || 0);
        });
        const sortedQuarterKeys = Object.keys(quarterTotals).sort((a, b) => {
          const [qa, ya] = a.split(' '); const [qb, yb] = b.split(' ');
          return Number(ya) - Number(yb) || Number(qa.slice(1)) - Number(qb.slice(1));
        });
        setQuarterlyDues(sortedQuarterKeys.slice(-4).map(key => ({ label: key, totalGhs: quarterTotals[key] })));

      } catch (err) {
        console.error('Critical statistical calculations framework failed:', err);
      } finally {
        setIsLoading(false);
      }
    };
    aggregateGlobalIntelligenceHub();
  }, []);

  // Utility conversion format tool to map currencies on the fly
  const formatCurrencyValue = (ghsAmount: number) =>
    formatCurrency(ghsAmount, activeCurrency, { minimumFractionDigits: 0, maximumFractionDigits: 0 });

  // Corporate Accounting Ratio Formulas
  const healthScore = totalDebtGhs > 0 ? Math.min(100, Math.round((totalCapitalGhs / totalDebtGhs) * 10)) : 100;
  const netSurplusGhs = totalInflowsGhs - totalOutflowsGhs;
  const runwayMonths = totalOutflowsGhs > 0 ? ((totalInflowsGhs / totalOutflowsGhs) * 2).toFixed(1) : '12+';


    if (isLoading) {
    return <div className="text-center py-12 text-xs text-slate-500">Compiling financial performance dashboards intelligence metrics...</div>;
  }

  // Dynamic risk-level classification based on real exposure percentage,
  // replacing the previously hardcoded per-category level/color strings.
  const getRiskLevel = (pct: number): { level: string; statusColor: string } => {
    if (pct >= 40) return { level: 'High Allocation', statusColor: 'text-indigo-400' };
    if (pct >= 20) return { level: 'Moderate Safe', statusColor: 'text-sky-400' };
    if (pct >= 10) return { level: 'Stable Low', statusColor: 'text-emerald-400' };
    return { level: 'Critical Low Warning', statusColor: 'text-amber-400 animate-pulse' };
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* 1. Header Navigation Context with Currency Selectors */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold tracking-tight ${strongText}`}>Financial Intelligence Hub</h2>
          <p className="text-xs text-slate-400 mt-0.5">Automated analytics, cash flow runway velocities, and asset concentration risk metrics.</p>
          {/* Rate transparency: never leave the user guessing whether
              the figures they're reading reflect live rates. */}
          {isUsingFallbackRates() ? (
            <p className="text-[10px] text-amber-400 mt-1.5">
              ⚠ Live exchange rates unavailable — showing fallback rates. Converted values may be out of date.
            </p>
          ) : getRatesFetchedAt() && (
            <p className="text-[10px] text-slate-500 mt-1.5">
              Exchange rates updated {new Date(getRatesFetchedAt() as string).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>
        
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start xl:self-center" />
      </div>

      {/* Attribution required by the free exchange-rate provider, plus an
          honest note when the rates on screen are older than expected. */}
      <p className="text-[10px] text-slate-500 -mt-3">
        Rates by{' '}
        <a href={RATES_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-300">Exchange Rate API</a>
        {areRatesStale() && !isUsingFallbackRates() && (
          <span className="text-amber-400"> · These rates are older than expected and may be out of date.</span>
        )}
      </p>

      {/* 2. Top Analytical Summary Rows */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`p-5 rounded-2xl border flex flex-col justify-between ${containerBg}`}>
          <div><p className="text-xs font-medium text-slate-400">Financial Health Score</p><p className="text-3xl font-black mt-2 tracking-tight bg-linear-to-r from-emerald-400 to-teal-400 bg-clip-text text-transparent">{healthScore}/100</p></div>
          <div className="mt-4 space-y-1.5"><div className={`w-full h-2 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${healthScore}%` }} className="h-full bg-emerald-500 rounded-full" /></div><p className="text-[10px] text-emerald-400 font-medium">Optimal asset-to-debt ratio matched.</p></div>
        </div>

        <div className={`p-5 rounded-2xl border flex flex-col justify-between ${containerBg}`}>
          <div><p className="text-xs font-medium text-slate-400">Dues Efficiency Index</p><p className="text-3xl font-black mt-2 tracking-tight text-sky-400">{duesCompliance}%</p></div>
          <div className="mt-4 space-y-1.5"><div className={`w-full h-2 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${duesCompliance}%` }} className="h-full bg-sky-500 rounded-full" /></div><p className="text-[10px] text-slate-400">{100 - duesCompliance}% capital remaining in outstanding balances.</p></div>
        </div>

        <div className={`p-5 rounded-2xl border flex flex-col justify-between ${containerBg}`}>
          <div><p className="text-xs font-medium text-slate-400">Net Cash Runway</p><p className="text-3xl font-black mt-2 tracking-tight text-indigo-400">{runwayMonths} Mo</p></div>
          <div className="mt-4 space-y-1.5"><div className={`w-full h-2 ${trackBg} rounded-full overflow-hidden`}><div className="w-[80%] h-full bg-indigo-500 rounded-full" /></div><p className="text-[10px] text-slate-400">Based on fixed burn rate vs inflow velocities.</p></div>
        </div>
      </div>

      {/* 3. Operational Grid Row Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`lg:col-span-6 p-6 rounded-2xl border ${containerBg}`}>
          <h3 className={`text-sm font-bold mb-1 ${strongText}`}>Cashflow Velocity Inflows</h3><p className="text-[10px] text-slate-400 mb-4">Monthly burn velocity comparison.</p>
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="flex justify-between text-xs"><span className="text-slate-400">Total Income Inflows (Dues + Yields)</span><span className="font-bold text-emerald-400">{formatCurrencyValue(totalInflowsGhs)}</span></div>
              <div className={`w-full h-3 ${trackBg} rounded-lg overflow-hidden`}><div className="w-[85%] h-full bg-emerald-500 rounded-lg" /></div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs"><span className="text-slate-400">Total Operational Expenses</span><span className="font-bold text-rose-400">{formatCurrencyValue(totalOutflowsGhs)}</span></div>
              <div className={`w-full h-3 ${trackBg} rounded-lg overflow-hidden`}><div className="w-[30%] h-full bg-rose-500 rounded-lg" /></div>
            </div>
          </div>
          <div className={`mt-5 p-3 rounded-xl text-[11px] font-medium text-emerald-400 bg-emerald-500/5 text-center`}>
            Net Surplus Margin: + {formatCurrencyValue(netSurplusGhs)} retained this cycle.
          </div>
        </div>

        <div className={`lg:col-span-6 p-6 rounded-2xl border ${containerBg}`}>
          <div className="flex items-center justify-between mb-1">
            <h3 className={`text-sm font-bold ${strongText}`}>Quarterly Dues Collection</h3>
            {quarterlyDues.length >= 2 && (() => {
              const latest = quarterlyDues[quarterlyDues.length - 1].totalGhs;
              const prior = quarterlyDues[quarterlyDues.length - 2].totalGhs;
              if (prior <= 0) return null;
              const changePct = Math.round(((latest - prior) / prior) * 100);
              return (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${changePct >= 0 ? 'text-emerald-400 bg-emerald-500/10' : 'text-rose-400 bg-rose-500/10'}`}>
                  {changePct >= 0 ? '+' : ''}{changePct}% QoQ
                </span>
              );
            })()}
          </div>
          <p className="text-[10px] text-slate-400 mb-4">
            Dues collected per quarter, by the month each payment was made.{quarterlyDues.length === 0 && ' No payments have been logged with a payment month yet.'}
          </p>
          <div className="flex items-end gap-3 h-28 pt-2">
            {quarterlyDues.map((q) => {
              const maxGhs = Math.max(...quarterlyDues.map(x => x.totalGhs), 1);
              const heightPct = Math.max(4, Math.round((q.totalGhs / maxGhs) * 100));
              return (
                <div key={q.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <div style={{ height: `${heightPct}%` }} className="w-full bg-indigo-600/30 hover:bg-indigo-600/50 rounded-t-md transition-all relative group cursor-pointer">
                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[9px] font-bold px-1 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-10 border border-slate-800">{formatCurrencyValue(q.totalGhs)}</div>
                  </div>
                  <span className="text-[10px] text-slate-500 font-medium">{q.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      
      {/* 4. Asset Concentration Risk Profile Block */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <div><h3 className={`text-sm font-bold ${strongText}`}>Asset Concentration Risk Profiles</h3><p className="text-[10px] text-slate-400 mt-0.5">Monitor asset exposure balance to safeguard operational liquidity.</p></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mt-5">
          {assetAllocation.map((risk) => {
            const { level, statusColor } = getRiskLevel(risk.exposurePercent);
            return (
              <div key={risk.assetClass} className={`p-4 rounded-xl border border-dashed ${dashedBorder} ${innerBg}`}>
                <p className="text-[11px] font-medium text-slate-400">{risk.category}</p>
                <div className="flex items-baseline gap-2 mt-1"><span className={`text-xl font-bold ${strongText}`}>{risk.exposurePercent}%</span><span className={`text-[9px] font-bold uppercase tracking-wider ${statusColor}`}>{level}</span></div>
              </div>
            );
          })}
        </div>
      </div>

    </div> 
  );
}
