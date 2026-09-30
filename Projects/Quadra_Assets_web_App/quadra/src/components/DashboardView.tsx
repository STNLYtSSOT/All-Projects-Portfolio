import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode } from '../lib/currency';
import Toast from './Toast';
import { useToast } from './useToast';

interface DashboardViewProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  formatGlobalValue: (ghsAmount: number) => string;
  onNavigateToStats: () => void;
}

interface RecentActivity { id: string; desc: string; type: 'capital' | 'liability' | 'due' | 'portfolio'; ghs: number; date: string }

export default function DashboardView({ isDarkMode, activeCurrency, formatGlobalValue, onNavigateToStats }: DashboardViewProps) {
  const [metrics, setMetrics] = useState({ totalAssets: 0, liabilities: 0, duesCollected: 0, portfolioWorth: 0 });
  const [activities, setActivities] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const { showToast, toastMessage, triggerToast } = useToast();

  useEffect(() => {
    const aggregateRealtimeDatabaseMetrics = async () => {
      try {
        setLoading(true);
        setHasLoadError(false);
        // 1. Fetch data concurrently across all relevant operational tables
        const [ledgerRes, duesRes, portfolioRes] = await Promise.all([
          supabase.from('company_ledgers').select('*'),
          supabase.from('member_dues_ledgers').select('*'),
          supabase.from('investment_portfolios').select('*')
        ]);

        const ledgers = ledgerRes.data || [];
        const dues = duesRes.data || [];
        const portfolios = portfolioRes.data || [];

        // 2. Perform aggregate math using the consistent GHS base numbers
        const capitalGhs = ledgers.filter(l => l.entry_type === 'capital').reduce((sum, item) => sum + Number(item.amount_in_ghs || 0), 0);
        const liabilitiesGhs = ledgers.filter(l => l.entry_type === 'liabilities').reduce((sum, item) => sum + Number(item.amount_in_ghs || 0), 0);
        const duesPaidGhs = dues.reduce((sum, item) => sum + Number(item.amount_paid_ghs || 0), 0);
        const portfolioValuationGhs = portfolios.reduce((sum, item) => sum + Number(item.current_valuation_ghs || 0), 0);

        setMetrics({
          totalAssets: capitalGhs + duesPaidGhs + portfolioValuationGhs,
          liabilities: liabilitiesGhs,
          duesCollected: duesPaidGhs,
          portfolioWorth: portfolioValuationGhs
        });

        // 3. Compile a real-time combined activity feed array
        const compiledActivity: RecentActivity[] = [
          ...ledgers.slice(0, 2).map(l => ({ id: l.id, desc: l.description, type: l.entry_type, ghs: Number(l.amount_in_ghs), date: l.created_at })),
          ...dues.slice(0, 2).map(d => ({ id: d.id, desc: 'Membership Subscription Payment', type: 'due' as const, ghs: Number(d.amount_paid_ghs), date: d.created_at }))
        ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 4);

        setActivities(compiledActivity);
      } catch (err) {
        console.error('Failed computing operational workspace metrics:', err);
        // FIX: this previously failed completely silently — a fetch
        // failure looked identical to "no data yet" to the user, with
        // only a console.error nobody but a developer would ever see.
        setHasLoadError(true);
        triggerToast('Could not load your workspace metrics. Please try refreshing.', 4000);
      } finally {
        setLoading(false);
      }
    };

    aggregateRealtimeDatabaseMetrics();
  }, [activeCurrency, triggerToast]);

  const strongText = isDarkMode ? 'text-white' : 'text-slate-900';
  const rowText = isDarkMode ? 'text-slate-200' : 'text-slate-800';

  if (loading) return <div className="text-center p-12 text-slate-400 text-xs tracking-wide">Recalculating real-time workspace metrics...</div>;

  const dashboardCards = [
    { label: 'Total Aggregated Assets', val: metrics.totalAssets, text: 'Venture, Capital & Dues pool' },
    { label: 'Total Liabilities', val: metrics.liabilities, text: 'Outstanding obligations' },
    { label: 'Total Member Dues', val: metrics.duesCollected, text: 'Platform sub inflows' },
    { label: 'Portfolio Worth', val: metrics.portfolioWorth, text: 'Live equity holdings valuation' }
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {dashboardCards.map((card, i) => (
          <div key={i} className={`p-5 rounded-2xl border text-left ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
            <p className="text-xs text-slate-400 font-semibold">{card.label}</p>
            <h3 className={`text-2xl font-black mt-2 tracking-tight ${strongText}`}>{formatGlobalValue(card.val)}</h3>
            <p className="text-[10px] text-slate-500 mt-1">{card.text}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-left">
        <div className={`lg:col-span-7 p-6 rounded-2xl border ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
          <h4 className={`text-sm font-bold mb-4 ${strongText}`}>Workspace Recent Activity Logs</h4>
          <div className="space-y-3">
            {activities.length === 0 ? (
              <p className="text-xs text-slate-500">
                {hasLoadError ? 'Could not load recent activity — please try refreshing.' : 'No recent ledger rows detected across your organization.'}
              </p>
            ) : activities.map((act) => (
              <div key={act.id} className={`flex items-center justify-between p-3.5 rounded-xl border ${isDarkMode ? 'bg-[#121824] border-slate-800/60' : 'bg-slate-50 border-slate-200'}`}>
                <div>
                  <p className={`text-xs font-bold ${rowText}`}>{act.desc}</p>
                  <p className="text-[9px] text-slate-500 capitalize">{act.type} • {new Date(act.date).toLocaleDateString()}</p>
                </div>
                <div className={`text-xs font-black ${act.type === 'liability' ? 'text-rose-500' : 'text-emerald-500'}`}>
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
          className="lg:col-span-5 p-6 rounded-2xl bg-linear-to-br from-indigo-600 to-purple-800 text-white flex flex-col justify-between cursor-pointer hover:brightness-110 transition-all"
        >
          <div>
            <p className="text-xs opacity-75 uppercase tracking-wider font-bold text-indigo-200">Net Portfolio Allocation</p>
            <h2 className="text-3xl font-black mt-3 tracking-tight">{formatGlobalValue(metrics.portfolioWorth)}</h2>
          </div>
          <p className="text-xs opacity-80 mt-12 font-medium hover:translate-x-1 transition-transform cursor-pointer">View full performance dashboards →</p>
        </div>
      </div>

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
