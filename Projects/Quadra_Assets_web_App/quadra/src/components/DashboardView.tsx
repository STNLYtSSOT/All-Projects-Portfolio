import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode } from '../lib/currency';
import { getFinancialPosition, type LedgerRow } from '../lib/financialPosition';
import { type Position, type Sale, todayKey } from '../lib/investments';
import { formatMonthKey } from '../lib/dues';
import CurrencySwitcher from './CurrencySwitcher';
import Toast from './Toast';
import { ZoomButton } from './ZoomCard';
import ZoomDialog from './ZoomDialog';
import { ActivityDetails, AssetDetails, LiabilityDetails, NetPositionDetails, PortfolioDetails, type ActivityEntry, type ActivityKind, type LiabilityEntry } from './StatsDetails';
import { useToast } from './useToast';

type ActivityPage = 'trans-dues' | 'trans-portfolio' | 'assets-capital' | 'assets-liabilities';

/** The page each Recent activity filter leads to. */
const ACTIVITY_PAGES: Record<ActivityKind, { label: string; tab: ActivityPage }> = {
  dues: { label: 'Open dues', tab: 'trans-dues' },
  investment: { label: 'Open investments', tab: 'trans-portfolio' },
  capital: { label: 'Open capital', tab: 'assets-capital' },
  liability: { label: 'Open liabilities', tab: 'assets-liabilities' },
};

interface DashboardViewProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  formatGlobalValue: (ghsAmount: number) => string;
  permissionTier: string;
  onNavigate: (tab: 'stats' | ActivityPage) => void;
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

type LedgerEntry = LedgerRow & LiabilityEntry;
interface DuesPayment { id: string; user_id: string; amount_paid_ghs: number; due_month: string | null; created_at: string }
type ZoomedCard = 'assets' | 'liabilities' | 'net' | 'activity' | 'portfolio';

/** Every record behind the figures, newest first, for the enlarged Recent activity card. */
function listActivity(ledgers: LedgerEntry[], dues: DuesPayment[], positions: Position[], sales: Sale[]): ActivityEntry[] {
  const dayOf = (iso: string) => todayKey(new Date(iso));
  const entries: ActivityEntry[] = [
    ...ledgers.map((l): ActivityEntry => {
      const isLiability = toActivityType(l.entry_type) === 'liability';
      return { id: l.id, kind: isLiability ? 'liability' : 'capital', title: l.description || l.category || 'Entry', note: isLiability ? 'Liability' : 'Capital', ghs: Number(l.amount_in_ghs), effect: isLiability ? 'out' : 'in', day: dayOf(l.created_at), loggedAt: l.created_at };
    }),
    ...dues.map((d): ActivityEntry => ({ id: d.id, kind: 'dues', title: 'Dues payment', memberId: d.user_id, note: d.due_month ? `Payment month ${formatMonthKey(d.due_month)}` : undefined, ghs: Number(d.amount_paid_ghs), effect: 'in', day: dayOf(d.created_at), loggedAt: d.created_at })),
    // A position keeps only the cost of what is still held, so sold parts are added back.
    ...positions.map((p): ActivityEntry => ({ id: p.id, kind: 'investment', title: `Bought ${p.vehicle_name}`, note: 'Cash turned into an investment', ghs: Number(p.invested_amount_ghs) + sales.filter(s => s.investment_id === p.id).reduce((sum, s) => sum + Number(s.cost_ghs), 0), effect: 'none', day: p.purchased_on ?? dayOf(p.created_at), loggedAt: p.created_at })),
    ...sales.map((s): ActivityEntry => {
      const isLoss = Number(s.proceeds_ghs) === 0;
      return { id: s.id, kind: 'investment', title: `${isLoss ? 'Lost' : 'Sold'} ${positions.find(p => p.id === s.investment_id)?.vehicle_name ?? 'investment'}`, note: s.note, ghs: Number(isLoss ? s.cost_ghs : s.proceeds_ghs), effect: isLoss ? 'out' : 'in', day: s.sold_on, loggedAt: s.created_at };
    }),
  ];
  return entries.sort((a, b) => b.day.localeCompare(a.day) || new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime());
}

/** The overview for staff tiers. General Members get MemberOverview instead. */
export default function DashboardView({ isDarkMode, activeCurrency, setActiveCurrency, formatGlobalValue, permissionTier, onNavigate }: DashboardViewProps) {
  const [position, setPosition] = useState(() => getFinancialPosition([], [], null, []));
  const [liabilityEntries, setLiabilityEntries] = useState<LiabilityEntry[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [allActivity, setAllActivity] = useState<ActivityEntry[]>([]);
  const [zoomed, setZoomed] = useState<ZoomedCard | null>(null);
  const [activityKind, setActivityKind] = useState<ActivityKind | null>(null);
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
        const [ledgerRes, duesRes, portfolioRes, duesTotalsRes, salesRes] = await Promise.all([
          supabase.from('company_ledgers').select('*'),
          supabase.from('member_dues_ledgers').select('*'),
          supabase.from('investment_portfolios').select('*'),
          supabase.rpc('get_dues_totals'),
          supabase.from('investment_sales').select('*').order('sold_on', { ascending: false })
        ]);
        const loadError = ledgerRes.error || duesRes.error || portfolioRes.error || duesTotalsRes.error || salesRes.error;
        if (loadError) throw loadError;

        const ledgers = ledgerRes.data || [];
        const dues = duesRes.data || [];
        const portfolios = portfolioRes.data || [];

        // 2. Perform aggregate math using the consistent GHS base numbers
        const duesTotals = Array.isArray(duesTotalsRes.data) ? duesTotalsRes.data[0] : duesTotalsRes.data;
        setPosition(getFinancialPosition(ledgers, portfolios, duesTotals, salesRes.data || []));
        setLiabilityEntries(ledgers.filter(l => toActivityType(l.entry_type) === 'liability'));
        setPositions(portfolios);
        setSales(salesRes.data || []);
        setAllActivity(listActivity(ledgers, dues, portfolios, salesRes.data || []));

        const byClass = new Map<string, number>();
        portfolios.filter(p => !p.closed_on).forEach(p => {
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
  }, [triggerToast]);

  const netPosition = position.totalAssets - position.totalLiabilities;
  const shareOf = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

  // After a failed load the figures are unknown, not zero.
  const showValue = (ghs: number) => (hasLoadError ? '—' : formatGlobalValue(ghs));

  const assetParts = [
    { label: 'Cash', ghs: position.cash, fill: 'bg-indigo-500' },
    { label: 'Investments', ghs: position.investmentsValue, fill: 'bg-cyan-500' },
    { label: 'Dues owed by members', ghs: position.duesReceivable, fill: 'bg-slate-400' },
  ];

  // After a failed load there are no figures to enlarge.
  const zoomStyle = hasLoadError ? '' : 'group relative hover:border-indigo-500/60 transition-colors';
  const zoomButton = (card: ZoomedCard, title: string) => !hasLoadError && <ZoomButton title={title} onOpen={() => setZoomed(card)} />;
  const closeZoom = () => { setZoomed(null); setActivityKind(null); };
  const activityPage = activityKind && ACTIVITY_PAGES[activityKind];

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
          <section className={`lg:col-span-2 min-w-0 p-6 sm:p-8 rounded-2xl bg-surface border border-line flex flex-col justify-between gap-8 ${zoomStyle}`}>
            {zoomButton('assets', 'Total assets')}
            <div>
              <h3 className="text-sm font-medium font-sans text-soft">Total assets</h3>
              <p className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight mt-2 wrap-break-word">{showValue(position.totalAssets)}</p>
            </div>
            <div>
              <div className="flex gap-1 h-2" aria-hidden="true">
                {position.totalAssets > 0
                  ? assetParts.filter(part => part.ghs > 0).map(part => (
                      <div key={part.label} style={{ width: `${shareOf(part.ghs, position.totalAssets)}%` }} className={`rounded-full ${part.fill}`} />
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
            <div className={`p-6 flex-1 flex flex-col justify-center ${zoomStyle}`}>
              {zoomButton('liabilities', 'Liabilities')}
              <h3 className="text-sm font-medium font-sans text-soft">Liabilities</h3>
              <p className="font-display text-2xl font-bold tracking-tight mt-1 wrap-break-word">{showValue(position.totalLiabilities)}</p>
            </div>
            <div className={`p-6 flex-1 flex flex-col justify-center ${zoomStyle}`}>
              {zoomButton('net', 'Net position')}
              <h3 className="text-sm font-medium font-sans text-soft">Net position</h3>
              <p className={`font-display text-2xl font-bold tracking-tight mt-1 wrap-break-word ${netPosition < 0 ? 'text-rose-400' : ''}`}>{showValue(netPosition)}</p>
              <p className="text-xs text-soft mt-1">Total assets less liabilities</p>
            </div>
          </section>

          <section className={`lg:col-span-2 min-w-0 p-6 rounded-2xl bg-surface border border-line ${zoomStyle}`}>
            {zoomButton('activity', 'Recent activity')}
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

          <section className={`min-w-0 p-6 rounded-2xl bg-surface border border-line flex flex-col ${zoomStyle}`}>
            {zoomButton('portfolio', 'Portfolio')}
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
                    <div className="mt-1.5 h-2 rounded-full bg-raised overflow-hidden"><div style={{ width: `${shareOf(ghs, position.investmentsValue)}%` }} className="h-full rounded-full bg-indigo-500" /></div>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => onNavigate('stats')} className="relative z-20 mt-6 lg:mt-auto lg:pt-6 self-start text-sm font-semibold text-sky-400 hover:underline cursor-pointer">See all stats</button>
          </section>
        </div>
      )}

      {zoomed === 'assets' && (
        <ZoomDialog title="Total assets" onClose={closeZoom}><AssetDetails position={position} show={formatGlobalValue} /></ZoomDialog>
      )}
      {zoomed === 'liabilities' && (
        <ZoomDialog title="Liabilities" link={{ label: 'Open liabilities', onClick: () => onNavigate('assets-liabilities') }} onClose={closeZoom}>
          <LiabilityDetails position={position} entries={liabilityEntries} leadsWithAmount show={formatGlobalValue} />
        </ZoomDialog>
      )}
      {zoomed === 'net' && (
        <ZoomDialog title="Net position" onClose={closeZoom}><NetPositionDetails position={position} show={formatGlobalValue} /></ZoomDialog>
      )}
      {zoomed === 'activity' && (
        <ZoomDialog title="Recent activity" link={activityPage ? { label: activityPage.label, onClick: () => onNavigate(activityPage.tab) } : undefined} onClose={closeZoom}>
          <ActivityDetails entries={allActivity} kind={activityKind} onKindChange={setActivityKind} seesAllDues={permissionTier === 'Admin' || permissionTier === 'Financial Analyst'} show={formatGlobalValue} />
        </ZoomDialog>
      )}
      {zoomed === 'portfolio' && (
        <ZoomDialog title="Portfolio" onClose={closeZoom}><PortfolioDetails positions={positions} sales={sales} cashGhs={position.cash} show={formatGlobalValue} /></ZoomDialog>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
