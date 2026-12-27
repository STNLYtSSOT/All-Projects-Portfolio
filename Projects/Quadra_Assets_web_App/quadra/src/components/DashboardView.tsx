import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode } from '../lib/currency';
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

  const dashboardCards = [
    { label: 'Total Aggregated Assets', val: metrics.totalAssets, text: 'Venture, Capital & Dues pool' },
    { label: 'Total Liabilities', val: metrics.liabilities, text: 'Outstanding obligations' },
    { label: 'Total Member Dues', val: metrics.duesCollected, text: 'Platform sub inflows' },
    { label: 'Portfolio Worth', val: metrics.portfolioWorth, text: 'Live equity holdings valuation' }
  ];

  return (
    <div className="space-y-6">
      {/* Header + currency switcher (stays visible while the data loads) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
        <div>
          <h2 className={`text-xl font-bold tracking-tight ${strongText}`}>Workspace Overview</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">A live summary of assets, liabilities, dues and portfolio value.</p>
        </div>
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start sm:self-center" />
      </div>

      {loading ? (
        <div className="text-center p-12 text-slate-400 text-xs tracking-wide">Recalculating real-time workspace metrics...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {dashboardCards.map((card, i) => (
              <div key={i} className={`min-w-0 p-5 rounded-2xl border text-left ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
                <p className="text-xs text-slate-400 font-semibold">{card.label}</p>
                <h3 className={`text-2xl font-black mt-2 tracking-tight wrap-break-word ${strongText}`}>{formatGlobalValue(card.val)}</h3>
                <p className="text-[10px] text-slate-500 mt-1">{card.text}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-left">
            <div className={`lg:col-span-7 min-w-0 p-6 rounded-2xl border ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
              <h4 className={`text-sm font-bold mb-4 ${strongText}`}>Workspace Recent Activity Logs</h4>
              <div className="space-y-3">
                {activities.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {hasLoadError ? 'Could not load recent activity — please try refreshing.' : 'No recent ledger rows detected across your organization.'}
                  </p>
                ) : activities.map((act) => (
                  <div key={act.id} className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border ${isDarkMode ? 'bg-[#121824] border-slate-800/60' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="min-w-0">
                      <p className={`text-xs font-bold wrap-break-word ${rowText}`}>{act.desc}</p>
                      <p className="text-[9px] text-slate-500 capitalize">{act.type} • {new Date(act.date).toLocaleDateString()}</p>
                    </div>
                    <div className={`text-xs font-black shrink-0 ${act.type === 'liability' ? 'text-rose-500' : 'text-emerald-500'}`}>
                      {act.type === 'liability' ? '-' : '+'}{formatGlobalValue(act.ghs)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              onClick={onNavigateToStats}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigateToStats(); }}
              className="lg:col-span-5 min-w-0 p-6 rounded-2xl bg-linear-to-br from-indigo-600 to-purple-800 text-white flex flex-col justify-between cursor-pointer hover:brightness-110 transition-all"
            >
              <div>
                <p className="text-xs opacity-75 uppercase tracking-wider font-bold text-indigo-200">Net Portfolio Allocation</p>
                <h2 className="text-3xl font-black mt-3 tracking-tight wrap-break-word">{formatGlobalValue(metrics.portfolioWorth)}</h2>
              </div>
              <p className="text-xs opacity-80 mt-12 font-medium hover:translate-x-1 transition-transform cursor-pointer">View full performance dashboards →</p>
            </div>
          </div>
        </>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
