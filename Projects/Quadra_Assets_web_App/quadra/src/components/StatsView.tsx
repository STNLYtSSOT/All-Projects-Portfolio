import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, DEFAULT_CURRENCY, formatCurrency, getRatesFetchedAt, isUsingFallbackRates, areRatesStale, RATES_ATTRIBUTION_URL } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import MonthlyBarChart, { type ChartSeries } from './MonthlyBarChart';
import ViewSkeleton from './ViewSkeleton';
import { getContainerBg, getInnerBg } from '../lib/theme';
import { getFinancialPosition } from '../lib/financialPosition';
import { CLASS_LABELS, type Position, type Sale } from '../lib/investments';
import ZoomCard from './ZoomCard';
import ZoomDialog from './ZoomDialog';
import { DuesDetails, LiabilityDetails, NetPositionDetails, PortfolioDetails, type DuesFigures, type LiabilityEntry } from './StatsDetails';
import { type MonthlyRow, monthOfTimestamp, sumByMonth } from '../lib/monthlySeries';

const DUES_SERIES: ChartSeries[] = [{ key: 'dues', label: 'Dues', fill: 'bg-indigo-500' }];
const INVESTMENT_SERIES: ChartSeries[] = [
  { key: 'Equities', label: 'Equities', fill: 'bg-indigo-500' },
  { key: 'Fixed Income', label: 'Fixed income', fill: 'bg-cyan-600' },
  { key: 'Real Estate', label: 'Real estate', fill: 'bg-amber-600' },
  { key: 'Forex', label: 'Forex', fill: 'bg-rose-500' },
  { key: 'Cash Reserve', label: 'Cash reserve', fill: 'bg-slate-400' },
];
const OTHER_INVESTMENTS: ChartSeries = { key: 'Other', label: 'Other', fill: 'bg-slate-500' };

interface StatsViewProps {
  isDarkMode: boolean;
  permissionTier: string;
  onNavigate: (tab: 'trans-dues' | 'assets-liabilities') => void;
}

type ZoomedCard = 'net' | 'liabilities' | 'dues' | 'portfolio';

export default function StatsView({ isDarkMode, permissionTier, onNavigate }: StatsViewProps) {
  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);

  // Core accumulated financial states tracking normalized Ghana Cedis (GHS)
  const [position, setPosition] = useState(() => getFinancialPosition([], [], null, []));
  const [duesCompliance, setDuesCompliance] = useState(100); // Share of dues owed so far that has been paid

  // The records behind the figures, for the enlarged views.
  const [zoomed, setZoomed] = useState<ZoomedCard | null>(null);
  const [liabilityEntries, setLiabilityEntries] = useState<LiabilityEntry[]>([]);
  const [duesFigures, setDuesFigures] = useState<DuesFigures>({ expected: 0, applied: 0, outstanding: 0, credit: 0 });
  const [positions, setPositions] = useState<Position[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);

  interface AssetAllocationSlice { category: string; assetClass: string; exposurePercent: number; valuationGhs: number }
  const [assetAllocation, setAssetAllocation] = useState<AssetAllocationSlice[]>([]);

  const [monthlyDues, setMonthlyDues] = useState<MonthlyRow[]>([]);
  const [monthlyInvestments, setMonthlyInvestments] = useState<MonthlyRow[]>([]);

  const containerBg = getContainerBg(isDarkMode);
  const innerBg = getInnerBg(isDarkMode);
  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const trackBg = isDarkMode ? 'bg-slate-800' : 'bg-slate-200';

    useEffect(() => {
    const aggregateGlobalIntelligenceHub = async () => {
      try {
        setIsLoading(true);
        // A. Pull metrics from your dynamic capital and liabilities ledgers
        const { data: ledgers, error: ledgerError } = await supabase.from('company_ledgers').select('id, entry_type, category, description, amount_in_ghs, created_at');
        if (ledgerError) throw ledgerError;
        setLiabilityEntries((ledgers || []).filter(row => row.entry_type === 'liabilities'));
        
        // B. Dues figures come from the database: the same calculation the Dues
        // page uses, so they follow each member's own start month and the real
        // monthly amount instead of a fixed 200 and a count of every profile.
        const { data: duesTotalsData, error: duesError } = await supabase.rpc('get_dues_totals');
        if (duesError) throw duesError;
        const duesTotals = Array.isArray(duesTotalsData) ? duesTotalsData[0] : duesTotalsData;
        const expectedDuesGhs = Number(duesTotals?.expected_ghs ?? 0);
        const appliedDuesGhs = Number(duesTotals?.applied_ghs ?? 0);
        setDuesCompliance(expectedDuesGhs > 0 ? Math.min(100, Math.round((appliedDuesGhs / expectedDuesGhs) * 100)) : 100);

        setDuesFigures({
          expected: expectedDuesGhs,
          applied: appliedDuesGhs,
          outstanding: Number(duesTotals?.outstanding_ghs ?? 0),
          credit: Number(duesTotals?.credit_ghs ?? 0),
        });

        // Monthly totals (no names) for the dues chart below.
        const { data: duesPaid, error: monthlyError } = await supabase.rpc('get_dues_collected_by_month');
        if (monthlyError) throw monthlyError;

        // C. Extract investments values
        const { data: portfolio, error: portfolioError } = await supabase.from('investment_portfolios').select('*');
        if (portfolioError) throw portfolioError;
        const activePortfolio = portfolio || [];
        const { data: salesData, error: salesError } = await supabase.from('investment_sales').select('*').order('sold_on', { ascending: false });
        if (salesError) throw salesError;
        const sales = salesData || [];
        setPositions(activePortfolio);
        setSales(sales);
        
        const valuationGhs = activePortfolio.reduce((s, i) => s + Number(i.current_valuation_ghs), 0);

        setPosition(getFinancialPosition(ledgers || [], activePortfolio, duesTotals, sales));

        // Real per-asset-class allocation breakdown, replacing what were
        // previously 3 hardcoded percentages (Treasury Bonds, Real
        // Estate/REITs, Cash Liquidity) alongside 1 genuinely-computed
        // one (Growth Equities). All four are now computed the same way.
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
        // Forex shows only when some is held: having none is not a warning.
        setAssetAllocation(allocation.filter(slice => slice.assetClass !== 'Forex' || slice.valuationGhs > 0));

        // Dues sit in the payment month chosen when each payment was logged.
        setMonthlyDues(sumByMonth((duesPaid || []).map((d: { month: string; total_ghs: number }) => (
          { month: d.month.slice(0, 7), key: 'dues', amount: Number(d.total_ghs || 0) }
        ))));

        // Only the latest valuation is kept, so the chart shows what was put in,
        // sold parts included, by purchase month (or the month it was entered).
        setMonthlyInvestments(sumByMonth(activePortfolio.map(p => (
          { month: p.purchased_on ? p.purchased_on.slice(0, 7) : monthOfTimestamp(p.created_at), key: INVESTMENT_SERIES.some(s => s.key === p.asset_class) ? p.asset_class : OTHER_INVESTMENTS.key, amount: Number(p.invested_amount_ghs || 0) + sales.filter(s => s.investment_id === p.id).reduce((sum, s) => sum + Number(s.cost_ghs), 0) }
        ))));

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
  const totalHeldGhs = position.totalAssets;
  const totalDebtGhs = position.totalLiabilities;
  const netPositionGhs = totalHeldGhs - totalDebtGhs;
  const debtSharePct = totalHeldGhs > 0 ? Math.round((totalDebtGhs / totalHeldGhs) * 100) : null;
  const holdings = [
    { label: 'Cash', val: position.cash, bar: 'bg-indigo-500' },
    { label: 'Investments', val: position.investmentsValue, bar: 'bg-cyan-500' },
    { label: 'Dues owed by members', val: position.duesReceivable, bar: 'bg-slate-400' },
    { label: 'Liabilities', val: totalDebtGhs, bar: 'bg-rose-500' },
  ];
  const formatDetail = (ghsAmount: number) => formatCurrency(ghsAmount, activeCurrency);
  const openDues = { label: 'Open dues', onClick: () => onNavigate('trans-dues') };
  const largestHolding = Math.max(...holdings.map(h => h.val), 1);

    if (isLoading) {
    return <ViewSkeleton label="Loading stats" />;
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
    // With no investments there is nothing to be low on, so no warning.
    if (position.investmentsValue <= 0) return { level: 'No investments yet', statusColor: 'text-slate-500' };
    if (pct >= 40) return { level: 'High Allocation', statusColor: 'text-indigo-400' };
    if (pct >= 20) return { level: 'Moderate Safe', statusColor: 'text-sky-400' };
    if (pct >= 10) return { level: 'Stable Low', statusColor: 'text-emerald-400' };
    return { level: 'Critical Low Warning', statusColor: 'text-amber-400' };
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* 1. Header Navigation Context with Currency Selectors */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className={`text-2xl font-bold tracking-tight ${strongText}`}>Company figures</h2>
          <p className="text-sm text-soft mt-1">What the company holds, what it owes, and how dues are coming in.</p>
          {/* Rate transparency: never leave the user guessing whether
              the figures they're reading reflect live rates. */}
          {isUsingFallbackRates() ? (
            <p className="text-2xs text-amber-400 mt-1.5">
              Live exchange rates unavailable — showing fallback rates. Converted values may be out of date.
            </p>
          ) : getRatesFetchedAt() && (
            <p className="text-2xs text-slate-500 mt-1.5">
              Exchange rates updated {new Date(getRatesFetchedAt() as string).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>
        
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start xl:self-center" />
      </div>

      {/* Attribution required by the free exchange-rate provider, plus an
          honest note when the rates on screen are older than expected. */}
      <p className="text-2xs text-slate-500 -mt-3">
        Rates by{' '}
        <a href={RATES_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-300">Exchange Rate API</a>
        {areRatesStale() && !isUsingFallbackRates() && (
          <span className="text-amber-400"> · These rates are older than expected and may be out of date.</span>
        )}
      </p>

      {/* 2. Summary figures, each worked out directly from the records */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <ZoomCard title="Net position" onOpen={() => setZoomed('net')} className="p-5">
          <p className="text-xs font-semibold text-slate-500">Net position</p>
          <p className={`font-display text-4xl font-extrabold mt-2 tracking-tight wrap-break-word ${netPositionGhs < 0 ? 'text-rose-500' : strongText}`}>{formatCurrencyValue(netPositionGhs)}</p>
          <p className="text-2xs text-slate-500 mt-3">Everything held, minus liabilities.</p>
        </ZoomCard>

        <ZoomCard title="Liabilities against assets" onOpen={() => setZoomed('liabilities')} className="p-5">
          <p className="text-xs font-semibold text-slate-500">Liabilities against assets</p>
          <p className={`font-display text-4xl font-extrabold mt-2 tracking-tight ${strongText}`}>{debtSharePct === null ? '—' : `${debtSharePct}%`}</p>
          <div className={`w-full h-2 mt-3 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${Math.min(100, debtSharePct ?? 0)}%` }} className="h-full bg-rose-500 rounded-full" /></div>
          <p className="text-2xs text-slate-500 mt-2">{debtSharePct === null ? 'No assets recorded yet.' : 'Lower means less is owed for what is held.'}</p>
        </ZoomCard>

        <ZoomCard title="Dues paid so far" onOpen={() => setZoomed('dues')} className="p-5">
          <p className="text-xs font-semibold text-slate-500">Dues paid so far</p>
          <p className={`font-display text-4xl font-extrabold mt-2 tracking-tight ${strongText}`}>{duesCompliance}%</p>
          <div className={`w-full h-2 mt-3 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${duesCompliance}%` }} className="h-full bg-sky-500 rounded-full" /></div>
          <p className="text-2xs text-slate-500 mt-2">{duesCompliance === 100 ? 'Nothing is outstanding.' : `${100 - duesCompliance}% of dues owed is still outstanding.`}</p>
        </ZoomCard>
      </div>

      {/* 3. Money coming in, month by month */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <MonthlyBarChart
          title="Dues collected"
          verb="collected"
          note="Shown by the payment month chosen when each payment was logged."
          emptyText="No dues payments have been logged yet."
          series={DUES_SERIES}
          rows={monthlyDues}
          currency={activeCurrency}
          link={openDues}
        />
        <MonthlyBarChart
          title="Money invested"
          verb="invested"
          note="What was put in, shown by the month each investment was bought."
          emptyText="Your investments will appear here once you add a position under Portfolio."
          series={monthlyInvestments.some(row => row.values[OTHER_INVESTMENTS.key]) ? [...INVESTMENT_SERIES, OTHER_INVESTMENTS] : INVESTMENT_SERIES}
          rows={monthlyInvestments}
          currency={activeCurrency}
        />
      </div>

      {/* 4. What is held and owed, and where the portfolio sits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`p-6 rounded-2xl border ${containerBg}`}>
          <h3 className={`text-base font-bold mb-1 ${strongText}`}>Held and owed</h3><p className="text-2xs text-slate-500 mb-4">Bars are drawn to the same scale.</p>
          <div className="space-y-4">
            {holdings.map(h => (
              <div key={h.label} className="space-y-1.5">
                <div className="flex justify-between text-xs"><span className="text-slate-500">{h.label}</span><span className={`font-bold ${strongText}`}>{formatCurrencyValue(h.val)}</span></div>
                <div className={`w-full h-2.5 ${trackBg} rounded-full overflow-hidden`}><div style={{ width: `${(Math.max(0, h.val) / largestHolding) * 100}%` }} className={`h-full rounded-full ${h.bar}`} /></div>
              </div>
            ))}
          </div>
        </div>

        <ZoomCard title="Where the portfolio sits" onOpen={() => setZoomed('portfolio')} className="p-6">
          <div><h3 className={`text-base font-bold ${strongText}`}>Where the portfolio sits</h3><p className="text-2xs text-slate-400 mt-0.5">Share of the portfolio in each asset class.</p></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
            {assetAllocation.map((risk) => {
              const { level, statusColor } = getRiskLevel(risk.exposurePercent);
              return (
                <div key={risk.assetClass} className={`p-4 rounded-xl ${innerBg}`}>
                  <p className="text-2xs font-medium text-slate-400">{risk.category}</p>
                  <div className="flex items-baseline gap-2 mt-1"><span className={`text-xl font-bold ${strongText}`}>{risk.exposurePercent}%</span><span className={`text-2xs font-bold ${statusColor}`}>{level}</span></div>
                </div>
              );
            })}
          </div>
        </ZoomCard>
      </div>

      {zoomed === 'net' && (
        <ZoomDialog title="Net position" onClose={() => setZoomed(null)}>
          <NetPositionDetails position={position} show={formatDetail} />
        </ZoomDialog>
      )}
      {zoomed === 'liabilities' && (
        <ZoomDialog title="Liabilities against assets" link={{ label: 'Open liabilities', onClick: () => onNavigate('assets-liabilities') }} onClose={() => setZoomed(null)}>
          <LiabilityDetails position={position} entries={liabilityEntries} show={formatDetail} />
        </ZoomDialog>
      )}
      {zoomed === 'dues' && (
        <ZoomDialog title="Dues paid so far" link={openDues} onClose={() => setZoomed(null)}>
          <DuesDetails figures={duesFigures} paidPct={duesCompliance} showsMembers={permissionTier === 'Admin' || permissionTier === 'Financial Analyst'} show={formatDetail} />
        </ZoomDialog>
      )}
      {zoomed === 'portfolio' && (
        <ZoomDialog title="Where the portfolio sits" onClose={() => setZoomed(null)}>
          <PortfolioDetails positions={positions} sales={sales} cashGhs={position.cash} show={formatDetail} />
        </ZoomDialog>
      )}
    </div>
  );
}
