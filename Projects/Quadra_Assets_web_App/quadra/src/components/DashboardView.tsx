import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode } from '../lib/currency';
import { getFinancialPosition } from '../lib/financialPosition';
import CurrencySwitcher from './CurrencySwitcher';
import Toast from './Toast';
import { useToast } from './useToast';

interface DashboardViewProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  formatGlobalValue: (ghsAmount: number) => string;
  permissionTier: string;
  onNavigateToStats: () => void;
}

interface RecentActivity { id: string; desc: string; type: 'capital' | 'liability' | 'due' | 'portfolio'; ghs: number; date: string }

// The ledger table stores liabilities as 'liabilities' (plural), while the
// activity feed uses the singular 'liability'. Normalising here is what makes
// liability rows show in red with a minus sign.
const toActivityType = (entryType: string): RecentActivity['type'] =>
  entryType === 'liabilities' || entryType === 'liability' ? 'liability' : 'capital';

const ACTIVITY_LABELS: Record<RecentActivity['type'], string> = { capital: 'Capital', liability: 'Liability', due: 'Dues', portfolio: 'Portfolio' };

const newestFirst = <T,>(rows: T[], dateOf: (row: T) => string): T[] =>
  [...rows].sort((a, b) => new Date(dateOf(b)).getTime() - new Date(dateOf(a)).getTime());

export default function DashboardView({ isDarkMode, activeCurrency, setActiveCurrency, formatGlobalValue, permissionTier, onNavigateToStats }: DashboardViewProps) {
  const [metrics, setMetrics] = useState({ totalAssets: 0, cash: 0, liabilities: 0, dues: 0, portfolioWorth: 0 });
  const [holdings, setHoldings] = useState<{ assetClass: string; ghs: number }[]>([]);
  const [activities, setActivities] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const { showToast, toastMessage, triggerToast } = useToast();

  // All stored amounts are in GHS and are converted for display by
  // formatGlobalValue at render time, so switching currency needs no new
  // database request. This effect used to re-run on every currency change,
  // which flashed the "Recalculating..." screen each time the switcher was
  // used; it now loads once.
  useEffect(() => {
    const aggregateRealtimeDatabaseMetrics = async () => {
      try {
        setLoading(true);
        setHasLoadError(false);
        // 1. Fetch data concurrently across all relevant operational tables
        // Staff see the dues total for the whole group; a General Member
        // sees only what they have paid themselves.
        const seesGroupTotals = permissionTier !== 'General Member';
        const [ledgerRes, duesRes, portfolioRes, duesTotalsRes] = await Promise.all([
          supabase.from('company_ledgers').select('*'),
          supabase.from('member_dues_ledgers').select('*'),
          supabase.from('investment_portfolios').select('*'),
          seesGroupTotals ? supabase.rpc('get_dues_totals') : Promise.resolve({ data: null, error: null })
        ]);
        const loadError = ledgerRes.error || duesRes.error || portfolioRes.error || duesTotalsRes.error;
        if (loadError) throw loadError;

        const ledgers = ledgerRes.data || [];
        const dues = duesRes.data || [];
        const portfolios = portfolioRes.data || [];

        // 2. Perform aggregate math using the consistent GHS base numbers
        const duesTotals = Array.isArray(duesTotalsRes.data) ? duesTotalsRes.data[0] : duesTotalsRes.data;
        const position = getFinancialPosition(ledgers, portfolios, duesTotals);
        if (seesGroupTotals) {
          setMetrics({
            totalAssets: position.totalAssets,
            cash: position.cash,
            liabilities: position.totalLiabilities,
            dues: position.duesReceivable,
            portfolioWorth: position.investmentsValue
          });
        } else {
          // Members cannot read the company's cash or debts, so they see the
          // portfolio and what they have paid themselves.
          const ownDuesGhs = dues.reduce((sum, item) => sum + Number(item.amount_paid_ghs || 0), 0);
          setMetrics({
            totalAssets: ownDuesGhs + position.investmentsValue,
            cash: 0,
            liabilities: 0,
            dues: ownDuesGhs,
            portfolioWorth: position.investmentsValue
          });
        }

        const byClass = new Map<string, number>();
        portfolios.forEach(p => {
          const assetClass = p.asset_class || 'Unclassified';
          byClass.set(assetClass, (byClass.get(assetClass) ?? 0) + Number(p.current_valuation_ghs || 0));
        });
        setHoldings([...byClass].map(([assetClass, ghs]) => ({ assetClass, ghs })).sort((a, b) => b.ghs - a.ghs));

        // 3. Compile a real-time combined activity feed array. Each source is
        // sorted newest-first BEFORE taking its top two, so the feed really
        // shows the latest rows rather than whichever two came back first.
        const compiledActivity: RecentActivity[] = [
          ...newestFirst(ledgers, l => l.created_at).slice(0, 2).map(l => ({ id: l.id, desc: l.description, type: toActivityType(l.entry_type), ghs: Number(l.amount_in_ghs), date: l.created_at })),
          ...newestFirst(dues, d => d.created_at).slice(0, 2).map(d => ({ id: d.id, desc: 'Dues payment', type: 'due' as const, ghs: Number(d.amount_paid_ghs), date: d.created_at }))
        ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 4);

        setActivities(compiledActivity);
      } catch (err) {
        console.error('Failed computing operational workspace metrics:', err);
        // A fetch failure must not look identical to "no data yet".
        setHasLoadError(true);
        triggerToast('Could not load your workspace metrics. Please try refreshing.', 4000);
      } finally {
        setLoading(false);
      }
    };

    aggregateRealtimeDatabaseMetrics();
  }, [triggerToast, permissionTier]);

  const isStaff = permissionTier !== 'General Member';
  const netPosition = metrics.totalAssets - metrics.liabilities;
  const shareOf = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

  // After a failed load the figures are unknown, not zero.
  const showValue = (ghs: number) => (hasLoadError ? '—' : formatGlobalValue(ghs));

  const assetParts = [
    { label: 'Cash', ghs: metrics.cash, fill: 'bg-indigo-500' },
    { label: 'Investments', ghs: metrics.portfolioWorth, fill: 'bg-cyan-500' },
    { label: isStaff ? 'Dues owed by members' : 'Dues you have paid', ghs: metrics.dues, fill: 'bg-slate-400' },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight">Overview</h2>
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start sm:self-center" />
      </div>

      {hasLoadError && !loading && (
        <p role="alert" className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm font-medium text-amber-500">
          Your figures could not be loaded, so they are not shown. Check your connection and refresh the page.
        </p>
      )}

      {loading ? (
        <div role="status" aria-label="Loading your figures" className="grid lg:grid-cols-3 gap-5 animate-pulse">
          <div className="lg:col-span-2 h-64 rounded-2xl bg-raised" />
          <div className="h-64 rounded-2xl bg-raised" />
          <div className="lg:col-span-2 h-72 rounded-2xl bg-raised" />
          <div className="h-72 rounded-2xl bg-raised" />
        </div>
      ) : (
        <div className="grid lg:grid-cols-3 gap-5">
          {/* Total assets, and what they are made of */}
          <section className="lg:col-span-2 min-w-0 p-6 sm:p-8 rounded-2xl bg-surface border border-line flex flex-col justify-between gap-8">
            <div>
              <h3 className="text-sm font-medium font-sans text-soft">Total assets</h3>
              <p className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight mt-2 wrap-break-word">{showValue(metrics.totalAssets)}</p>
            </div>
            <div>
              <div className="flex gap-1 h-2" aria-hidden="true">
                {metrics.totalAssets > 0
                  ? assetParts.filter(part => part.ghs > 0).map(part => (
                      <div key={part.label} style={{ width: `${shareOf(part.ghs, metrics.totalAssets)}%` }} className={`rounded-full ${part.fill}`} />
                    ))
                  : <div className="w-full rounded-full bg-raised" />}
              </div>
              <dl className="mt-5 grid sm:grid-cols-3 gap-4">
                {assetParts.map(part => (
                  <div key={part.label} className="min-w-0">
                    <dt className="flex items-center gap-2 text-xs text-soft"><span className={`w-2.5 h-2.5 rounded-xs shrink-0 ${part.fill}`} />{part.label}</dt>
                    <dd className="mt-1 text-lg font-semibold tabular wrap-break-word">{showValue(part.ghs)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section className="min-w-0 rounded-2xl bg-surface border border-line divide-y divide-line flex flex-col">
            <div className="p-6 flex-1 flex flex-col justify-center">
              <h3 className="text-sm font-medium font-sans text-soft">Liabilities</h3>
              <p className="font-display text-2xl font-bold tracking-tight mt-1 wrap-break-word">{showValue(metrics.liabilities)}</p>
            </div>
            <div className="p-6 flex-1 flex flex-col justify-center">
              <h3 className="text-sm font-medium font-sans text-soft">Net position</h3>
              <p className={`font-display text-2xl font-bold tracking-tight mt-1 wrap-break-word ${netPosition < 0 ? 'text-rose-400' : ''}`}>{showValue(netPosition)}</p>
              <p className="text-xs text-soft mt-1">Total assets less liabilities</p>
            </div>
          </section>

          <section className="lg:col-span-2 min-w-0 p-6 rounded-2xl bg-surface border border-line">
            <h3 className="text-base font-bold">Recent activity</h3>
            {activities.length === 0 ? (
              <p className="text-sm text-soft mt-4">
                {hasLoadError ? 'Could not load recent activity. Please try refreshing.' : 'Nothing recorded yet. New ledger entries and dues payments will show here.'}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {activities.map(act => {
                  const isOut = act.type === 'liability';
                  return (
                    <li key={act.id} className="flex items-center gap-4 py-3.5">
                      <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${isOut ? 'bg-rose-500/12 text-rose-400' : 'bg-emerald-500/12 text-emerald-400'}`}>
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={isOut ? 'M7 17L17 7M9 7h8v8' : 'M17 7L7 17M15 17H7V9'} /></svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold wrap-break-word">{act.desc}</p>
                        <p className="text-xs text-soft">{ACTIVITY_LABELS[act.type]}, {new Date(act.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                      </div>
                      <p className={`text-sm font-bold tabular shrink-0 ${isOut ? 'text-rose-400' : 'text-emerald-400'}`}>{isOut ? '-' : '+'}{formatGlobalValue(act.ghs)}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="min-w-0 p-6 rounded-2xl bg-surface border border-line flex flex-col">
            <h3 className="text-base font-bold">Portfolio</h3>
            {holdings.length === 0 ? (
              <p className="text-sm text-soft mt-4">{hasLoadError ? 'Could not load the portfolio.' : 'No positions logged yet.'}</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {holdings.map(({ assetClass, ghs }) => (
                  <li key={assetClass}>
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="text-soft">{assetClass}</span>
                      <span className="font-semibold tabular">{formatGlobalValue(ghs)}</span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-raised overflow-hidden"><div style={{ width: `${shareOf(ghs, metrics.portfolioWorth)}%` }} className="h-full rounded-full bg-indigo-500" /></div>
                  </li>
                ))}
              </ul>
            )}
            {isStaff && (
              <button type="button" onClick={onNavigateToStats} className="mt-6 lg:mt-auto lg:pt-6 self-start text-sm font-semibold text-sky-400 hover:underline cursor-pointer">See all stats</button>
            )}
          </section>
        </div>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
