import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';
import Toast from './Toast';
import { useToast } from './useToast';
import { getContainerBg } from '../lib/theme';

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

const newestFirst = <T,>(rows: T[], dateOf: (row: T) => string): T[] =>
  [...rows].sort((a, b) => new Date(dateOf(b)).getTime() - new Date(dateOf(a)).getTime());

export default function DashboardView({ isDarkMode, activeCurrency, setActiveCurrency, formatGlobalValue, permissionTier, onNavigateToStats }: DashboardViewProps) {
  const [metrics, setMetrics] = useState({ totalAssets: 0, liabilities: 0, duesCollected: 0, portfolioWorth: 0 });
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
        const capitalGhs = ledgers.filter(l => l.entry_type === 'capital').reduce((sum, item) => sum + Number(item.amount_in_ghs || 0), 0);
        const liabilitiesGhs = ledgers.filter(l => l.entry_type === 'liabilities').reduce((sum, item) => sum + Number(item.amount_in_ghs || 0), 0);
        const duesTotals = Array.isArray(duesTotalsRes.data) ? duesTotalsRes.data[0] : duesTotalsRes.data;
        const duesPaidGhs = seesGroupTotals
          ? Number(duesTotals?.collected_ghs ?? 0)
          : dues.reduce((sum, item) => sum + Number(item.amount_paid_ghs || 0), 0);
        const portfolioValuationGhs = portfolios.reduce((sum, item) => sum + Number(item.current_valuation_ghs || 0), 0);

        setMetrics({
          totalAssets: capitalGhs + duesPaidGhs + portfolioValuationGhs,
          liabilities: liabilitiesGhs,
          duesCollected: duesPaidGhs,
          portfolioWorth: portfolioValuationGhs
        });

        // 3. Compile a real-time combined activity feed array. Each source is
        // sorted newest-first BEFORE taking its top two, so the feed really
        // shows the latest rows rather than whichever two came back first.
        const compiledActivity: RecentActivity[] = [
          ...newestFirst(ledgers, l => l.created_at).slice(0, 2).map(l => ({ id: l.id, desc: l.description, type: toActivityType(l.entry_type), ghs: Number(l.amount_in_ghs), date: l.created_at })),
          ...newestFirst(dues, d => d.created_at).slice(0, 2).map(d => ({ id: d.id, desc: 'Membership Subscription Payment', type: 'due' as const, ghs: Number(d.amount_paid_ghs), date: d.created_at }))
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

  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const rowText = isDarkMode ? 'text-slate-200' : 'text-slate-800';

  const panel = `rounded-2xl border ${getContainerBg(isDarkMode)}`;
  const skeleton = `animate-pulse rounded-lg ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`;
  // After a failed load the figures are unknown, not zero.
  const showValue = (ghs: number) => (hasLoadError ? '—' : formatGlobalValue(ghs));

  const isGeneralMember = permissionTier === 'General Member';
  const capitalGhs = metrics.totalAssets - metrics.duesCollected - metrics.portfolioWorth;

  const dashboardCards = [
    { label: 'Total assets', val: metrics.totalAssets, text: 'Capital, dues and portfolio', tone: 'text-indigo-500 bg-indigo-500/10', icon: 'M3 21h18M5 21V10m4 11V10m6 11V10m4 11V10M12 3l9 5H3l9-5z' },
    { label: 'Total liabilities', val: metrics.liabilities, text: 'What the company owes', tone: 'text-rose-500 bg-rose-500/10', icon: 'M13 17h8m0 0v-8m0 8l-8-8-4 4-6-6' },
    { label: isGeneralMember ? 'Dues you have paid' : 'Member dues collected', val: metrics.duesCollected, text: isGeneralMember ? 'Your own payments' : 'Paid in by all members', tone: 'text-sky-500 bg-sky-500/10', icon: 'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z' },
    { label: 'Portfolio value', val: metrics.portfolioWorth, text: 'Investments at current value', tone: 'text-emerald-500 bg-emerald-500/10', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' }
  ];

  const composition = [
    { label: 'Capital', val: capitalGhs, color: 'bg-indigo-500' },
    { label: 'Portfolio', val: metrics.portfolioWorth, color: 'bg-emerald-500' },
    { label: 'Dues', val: metrics.duesCollected, color: 'bg-sky-500' }
  ];
  const share = (val: number) => (metrics.totalAssets > 0 ? (Math.max(0, val) / metrics.totalAssets) * 100 : 0);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header + currency switcher (stays visible while the data loads) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
        <div>
          <h2 className={`text-2xl font-bold tracking-tight ${strongText}`}>Workspace Overview</h2>
          <p className="text-xs text-slate-500 mt-1">A live summary of assets, liabilities, dues and portfolio value.</p>
        </div>
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start sm:self-center" />
      </div>

      {hasLoadError && !loading && (
        <p role="alert" className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs font-medium text-amber-500 text-left">
          Your figures could not be loaded, so they are not shown. Check your connection and refresh the page.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-busy={loading}>
        {dashboardCards.map((card) => (
          <div key={card.label} className={`min-w-0 p-5 text-left ${panel}`}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500 font-semibold">{card.label}</p>
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${card.tone}`}>
                <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={card.icon} /></svg>
              </span>
            </div>
            {loading
              ? <div className={`h-8 w-32 mt-2 ${skeleton}`} />
              : <h3 className={`text-2xl font-bold mt-2 tracking-tight wrap-break-word ${strongText}`}>{showValue(card.val)}</h3>}
            <p className="text-[11px] text-slate-500 mt-1">{card.text}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-left">
        <div className={`lg:col-span-7 min-w-0 p-6 ${panel}`}>
          <h4 className={`text-sm font-bold mb-2 ${strongText}`}>Recent activity</h4>
          {loading ? (
            <div className="space-y-3 pt-2">{[0, 1, 2, 3].map(i => <div key={i} className={`h-11 ${skeleton}`} />)}</div>
          ) : activities.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">
              {hasLoadError ? 'Recent activity could not be loaded.' : 'Nothing recorded yet. New ledger entries and dues payments will appear here.'}
            </p>
          ) : (
            <ul className={`divide-y ${isDarkMode ? 'divide-slate-800' : 'divide-slate-200'}`}>
              {activities.map((act) => (
                <li key={act.id} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${act.type === 'liability' ? 'bg-rose-500' : act.type === 'due' ? 'bg-sky-500' : 'bg-indigo-500'}`} />
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold wrap-break-word ${rowText}`}>{act.desc}</p>
                      <p className="text-[11px] text-slate-500 capitalize">{act.type === 'due' ? 'Dues' : act.type} · {new Date(act.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    </div>
                  </div>
                  <span className={`text-sm font-bold shrink-0 ${act.type === 'liability' ? 'text-rose-500' : 'text-emerald-500'}`}>
                    {act.type === 'liability' ? '−' : '+'}{formatGlobalValue(act.ghs)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`lg:col-span-5 min-w-0 p-6 flex flex-col ${panel}`}>
          <h4 className={`text-sm font-bold ${strongText}`}>What the assets are made of</h4>
          {loading ? (
            <div className={`h-3 mt-6 ${skeleton}`} />
          ) : (
            <>
              <div aria-hidden="true" className={`flex gap-0.5 h-3 mt-6 rounded-full overflow-hidden ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>
                {!hasLoadError && composition.filter(c => share(c.val) > 0).map(c => <div key={c.label} className={c.color} style={{ width: `${share(c.val)}%` }} />)}
              </div>
              <dl className="mt-5 space-y-3">
                {composition.map(c => (
                  <div key={c.label} className="flex items-center justify-between gap-3 text-sm">
                    <dt className="flex items-center gap-2 text-slate-500"><span className={`w-2.5 h-2.5 rounded-sm ${c.color}`} />{c.label}</dt>
                    <dd className={`font-semibold ${strongText}`}>{showValue(c.val)}{!hasLoadError && <span className="ml-2 text-xs font-medium text-slate-500">{Math.round(share(c.val))}%</span>}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {!isGeneralMember && (
            <button type="button" onClick={onNavigateToStats} className="mt-6 lg:mt-auto w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer">
              View full statistics
            </button>
          )}
        </div>
      </div>

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
