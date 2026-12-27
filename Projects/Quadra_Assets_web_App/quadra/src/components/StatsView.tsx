import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, formatCurrency, getRatesFetchedAt, isUsingFallbackRates, areRatesStale, RATES_ATTRIBUTION_URL } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import { getContainerBg, getInnerBg } from '../lib/theme';

export default function StatsView({ isDarkMode }: { isDarkMode: boolean }) {
  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>('USD');
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  // Core accumulated financial states tracking normalized Ghana Cedis (GHS)
  const [collectedGhs, setCollectedGhs] = useState(0);
  const [totalCapitalGhs, setTotalCapitalGhs] = useState(0);
  const [totalDebtGhs, setTotalDebtGhs] = useState(0);
  const [portfolioWorthGhs, setPortfolioWorthGhs] = useState(0);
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
        const { data: ledgers, error: ledgerError } = await supabase.from('company_ledgers').select('entry_type, amount_in_ghs, status');
        if (ledgerError) throw ledgerError;
        const activeLedgers = ledgers || [];
        
        const capitalSum = activeLedgers.filter(l => l.entry_type === 'capital').reduce((s, l) => s + Number(l.amount_in_ghs), 0);
        const debtSum = activeLedgers.filter(l => l.entry_type === 'liabilities').reduce((s, l) => s + Number(l.amount_in_ghs), 0);

        setTotalCapitalGhs(capitalSum);
        setTotalDebtGhs(debtSum);

        // B. Dues figures come from the database: the same calculation the Dues
        // page uses, so they follow each member's own start month and the real
        // monthly amount instead of a fixed 200 and a count of every profile.
        const { data: duesTotalsData, error: duesError } = await supabase.rpc('get_dues_totals');
        if (duesError) throw duesError;
        const duesTotals = Array.isArray(duesTotalsData) ? duesTotalsData[0] : duesTotalsData;
        const collectedDuesGhs = Number(duesTotals?.collected_ghs ?? 0);
        const expectedDuesGhs = Number(duesTotals?.expected_ghs ?? 0);
        const appliedDuesGhs = Number(duesTotals?.applied_ghs ?? 0);
        setDuesCompliance(expectedDuesGhs > 0 ? Math.min(100, Math.round((appliedDuesGhs / expectedDuesGhs) * 100)) : 100);

        // Monthly totals (no names) for the quarterly collection chart below.
        const { data: duesPaid, error: monthlyError } = await supabase.rpc('get_dues_collected_by_month');
        if (monthlyError) throw monthlyError;

        // C. Extract investments values
        const { data: portfolio, error: portfolioError } = await supabase.from('investment_portfolios').select('asset_class, current_valuation_ghs');
        if (portfolioError) throw portfolioError;
        const activePortfolio = portfolio || [];
        
        const valuationGhs = activePortfolio.reduce((s, i) => s + Number(i.current_valuation_ghs), 0);

        setPortfolioWorthGhs(valuationGhs);
        setCollectedGhs(collectedDuesGhs);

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
        (duesPaid || []).forEach((d: { month: string; total_ghs: number }) => {
          const [year, month] = d.month.split('-').map(Number);
          const key = `Q${Math.floor((month - 1) / 3) + 1} ${year}`;
          quarterTotals[key] = (quarterTotals[key] || 0) + Number(d.total_ghs || 0);
        });
        const sortedQuarterKeys = Object.keys(quarterTotals).sort((a, b) => {
          const [qa, ya] = a.split(' '); const [qb, yb] = b.split(' ');
          return Number(ya) - Number(yb) || Number(qa.slice(1)) - Number(qb.slice(1));
        });
        setQuarterlyDues(sortedQuarterKeys.slice(-4).map(key => ({ label: key, totalGhs: quarterTotals[key] })));

      } catch (err) {
        console.error('Critical statistical calculations framework failed:', err);
        setHasLoadError(true);
      } finally {
        setIsLoading(false);
      }
    };
    aggregateGlobalIntelligenceHub();
  }, []);

  // Utility conversion format tool to map currencies on the fly
  const formatCurrencyValue = (ghsAmount: number) =>
    formatCurrency(ghsAmount, activeCurrency, { minimumFractionDigits: 0, maximumFractionDigits: 0 });

  // Everything the company holds, against what it owes.
  const totalHeldGhs = totalCapitalGhs + collectedGhs + portfolioWorthGhs;
  const netPositionGhs = totalHeldGhs - totalDebtGhs;
  const debtSharePct = totalHeldGhs > 0 ? Math.round((totalDebtGhs / totalHeldGhs) * 100) : null;
  const holdings = [
    { label: 'Capital', val: totalCapitalGhs, bar: 'bg-indigo-500' },
    { label: 'Portfolio value', val: portfolioWorthGhs, bar: 'bg-emerald-500' },
    { label: 'Dues collected', val: collectedGhs, bar: 'bg-sky-500' },
    { label: 'Liabilities', val: totalDebtGhs, bar: 'bg-rose-500' },
  ];
  const largestHolding = Math.max(...holdings.map(h => h.val), 1);

    if (isLoading) {
    return <div className="text-center py-12 text-xs text-slate-500">Compiling financial performance dashboards intelligence metrics...</div>;
  }

  if (hasLoadError) {
    return (
      <p role="alert" className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs font-medium text-amber-500 text-left">
        The statistics could not be loaded, so no figures are shown. Check your connection and refresh the page.
      </p>
    );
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
          <p className="text-xs text-slate-400 mt-0.5">What the company holds, what it owes, and how dues are coming in.</p>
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

      {/* 2. Summary figures, each worked out directly from the records */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-semibold text-slate-500">Net position</p>
          <p className={`text-3xl font-bold mt-2 tracking-tight wrap-break-word ${netPositionGhs < 0 ? 'text-rose-500' : strongText}`}>{formatCurrencyValue(netPositionGhs)}</p>
          <p className="text-[11px] text-slate-500 mt-3">Everything held, minus liabilities.</p>
        </div>

        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-semibold text-slate-500">Liabilities against assets</p>
          <p className={`text-3xl font-bold mt-2 tracking-tight ${strongText}`}>{debtSharePct === null ? '—' : `${debtSharePct}%`}</p>
          <div className={`w-full h-2 mt-3 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${Math.min(100, debtSharePct ?? 0)}%` }} className="h-full bg-rose-500 rounded-full" /></div>
          <p className="text-[11px] text-slate-500 mt-2">{debtSharePct === null ? 'No assets recorded yet.' : 'Lower means less is owed for what is held.'}</p>
        </div>

        <div className={`p-5 rounded-2xl border ${containerBg}`}>
          <p className="text-xs font-semibold text-slate-500">Dues paid so far</p>
          <p className={`text-3xl font-bold mt-2 tracking-tight ${strongText}`}>{duesCompliance}%</p>
          <div className={`w-full h-2 mt-3 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${duesCompliance}%` }} className="h-full bg-sky-500 rounded-full" /></div>
          <p className="text-[11px] text-slate-500 mt-2">{duesCompliance === 100 ? 'Nothing is outstanding.' : `${100 - duesCompliance}% of dues owed is still outstanding.`}</p>
        </div>
      </div>

      {/* 3. Operational Grid Row Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`lg:col-span-6 p-6 rounded-2xl border ${containerBg}`}>
          <h3 className={`text-sm font-bold mb-1 ${strongText}`}>Held and owed</h3><p className="text-[11px] text-slate-500 mb-4">Bars are drawn to the same scale.</p>
          <div className="space-y-4">
            {holdings.map(h => (
              <div key={h.label} className="space-y-1.5">
                <div className="flex justify-between text-xs"><span className="text-slate-500">{h.label}</span><span className={`font-bold ${strongText}`}>{formatCurrencyValue(h.val)}</span></div>
                <div className={`w-full h-2.5 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${(Math.max(0, h.val) / largestHolding) * 100}%` }} className={`h-full rounded-full ${h.bar}`} /></div>
              </div>
            ))}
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
          <div className="flex items-end gap-3 h-44 pt-6">
            {quarterlyDues.map((q) => {
              const maxGhs = Math.max(...quarterlyDues.map(x => x.totalGhs), 1);
              const heightPct = Math.max(4, Math.round((q.totalGhs / maxGhs) * 100));
              return (
                <div key={q.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  {/* The label sits outside this box, so 100% is the space left for bars. */}
                  <div className="flex-1 min-h-0 w-full flex items-end">
                    <div style={{ height: `${heightPct}%` }} className="w-full bg-linear-to-t from-indigo-600 to-indigo-400 hover:brightness-110 rounded-t-md transition-all relative group cursor-pointer">
                      <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[9px] font-bold px-1 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-10 border border-slate-800">{formatCurrencyValue(q.totalGhs)}</div>
                    </div>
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
