/**
 * Dashboard: one call (dashboardSummary) feeds the headline numbers, the spend
 * chart, top suppliers, what needs reordering, what is about to expire and
 * the latest activity.
 */
import { useQuery } from '@tanstack/react-query';
import { formatGHS, toPesewas, type DashboardSummary } from '@vednan/shared';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, Boxes, CalendarClock, CheckCircle2, Clock3, type LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import { ApprovalsWaiting } from '../components/ApprovalsWaiting.tsx';
import { SpendChart } from '../components/charts/SpendChart.tsx';
import { Panel } from '../components/ui/list.tsx';
import { ExpiryBadge } from '../components/ui/StatusBadge.tsx';
import { api } from '../lib/api.ts';
import { formatDateTime, formatInt, plural, relativeDays, unitLabel } from '../lib/format.ts';
import { CountUp } from '../components/ui/CountUp.tsx';
import { app, ease } from '../lib/motion.ts';
import { useCan, useSession } from '../lib/session.tsx';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

type Tile = { label: string; value: string; /** Counts up to this figure. */ count?: { n: number; money?: boolean }; note: string; icon: LucideIcon; to?: string; tone?: 'warn' | 'bad' };

function tiles(k: DashboardSummary['kpis'], canStock: boolean, canMoney: boolean): Tile[] {
  const below = k.itemsBelowReorder + k.itemsOutOfStock;
  const out: Tile[] = [
    { label: 'Stock value', value: formatGHS(k.stockValue), count: { n: Number(k.stockValue), money: true }, note: `${plural(k.productCount, 'product')} · ${plural(k.batchCount, 'batch', 'batches')}`, icon: Boxes, to: canStock ? '/app/stock' : undefined },
    {
      label: 'Needs reordering',
      value: formatInt(below),
      count: { n: below },
      note: k.itemsOutOfStock ? `${formatInt(k.itemsOutOfStock)} out of stock` : 'None out of stock',
      icon: AlertTriangle,
      to: canStock ? '/app/stock?status=low' : undefined,
      tone: k.itemsOutOfStock ? 'bad' : below ? 'warn' : undefined,
    },
    {
      label: 'Expiring ≤ 30 days',
      value: formatInt(k.expiringIn30Days),
      count: { n: k.expiringIn30Days },
      note: k.expiredWithStock ? `${plural(k.expiredWithStock, 'expired batch', 'expired batches')} on shelf` : 'Nothing expired on shelf',
      icon: CalendarClock,
      tone: k.expiredWithStock ? 'bad' : k.expiringIn30Days ? 'warn' : undefined,
    },
  ];
  if (canMoney)
    out.push({ label: 'Pending cheques', value: formatGHS(k.pendingCheques.amount), count: { n: Number(k.pendingCheques.amount), money: true }, note: plural(k.pendingCheques.count, 'cheque'), icon: Banknote, to: '/app/payments' });
  return out;
}

function KpiTile({ t, i }: { t: Tile; i: number }) {
  const reduce = useReducedMotion();
  const body = (
    <div className="card-body gap-2 p-5">
      <div className="flex items-start justify-between">
        <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">{t.label}</p>
        <span className="border-base-300 bg-base-100 grid size-8 place-items-center rounded-full border">
          <t.icon className="size-4" strokeWidth={1.5} />
        </span>
      </div>
      <p className="font-display text-2xl font-semibold tabular-nums">
        {t.count ? <CountUp value={t.count.n} format={t.count.money ? (n) => formatGHS(n.toFixed(2)) : (n) => formatInt(Math.round(n))} duration={0.9} /> : t.value}
      </p>
      <span className={`w-fit rounded-full px-2 py-0.5 text-xs ${t.tone === 'bad' ? 'bg-error/15 text-error' : t.tone === 'warn' ? 'bg-warning/20' : 'bg-primary/35'}`}>{t.note}</span>
    </div>
  );
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: app.rise }} animate={{ opacity: 1, y: 0 }} transition={{ duration: app.duration, ease, delay: i * app.stagger }}>
      {t.to ? (
        <Link to={t.to} className="card border-base-300 bg-base-200/60 hover:border-accent/50 h-full border transition-colors">
          {body}
        </Link>
      ) : (
        <div className="card border-base-300 bg-base-200/60 h-full border">{body}</div>
      )}
    </motion.div>
  );
}

function SpendDelta({ now, last }: { now: string; last: string }) {
  const a = toPesewas(now);
  const b = toPesewas(last);
  if (b === 0) return null;
  const pct = Math.round(((a - b) / b) * 100);
  const Up = pct >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="text-muted inline-flex items-center gap-1 text-sm">
      <Up className="size-4" /> {Math.abs(pct)}% {pct >= 0 ? 'more' : 'less'} than last month so far
    </span>
  );
}

function TopSuppliers({ rows }: { rows: DashboardSummary['topSuppliers'] }) {
  const max = Math.max(1, ...rows.map((r) => toPesewas(r.total)));
  if (!rows.length) return <p className="text-muted text-sm">No invoices in the last 12 months.</p>;
  return (
    <ol className="space-y-4">
      {rows.map((r, i) => (
        <li key={r.supplierId}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <Link to={`/app/suppliers/${r.supplierId}`} className="truncate hover:underline">
              <span className="text-muted mr-2 font-mono text-xs">{i + 1}</span>
              {r.name}
            </Link>
            <span className="shrink-0 tabular-nums">{formatGHS(r.total)}</span>
          </div>
          <div className="bg-base-200 mt-1.5 h-2 overflow-hidden rounded-full">
            <motion.div
              className="h-full rounded-full"
              style={{ background: 'var(--color-series-1)' }}
              initial={{ width: 0 }}
              animate={{ width: `${(toPesewas(r.total) / max) * 100}%` }}
              transition={{ duration: 0.6, ease, delay: 0.1 + i * 0.05 }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

function AllClear({ text }: { text: string }) {
  return (
    <p className="text-muted flex items-center gap-2 py-6 text-sm">
      <CheckCircle2 className="text-success size-4" /> {text}
    </p>
  );
}

/** Places that need stock moved to them. Hidden while there is nothing to move. */
function TopUps() {
  const { can } = useCan();
  const alerts = useQuery({ queryKey: ['alerts', 'places'], queryFn: () => api('placeStockAlerts'), staleTime: 60_000 });
  if (!alerts.data?.length) return null;
  return (
    <Panel title="Top up from another place" className="mt-6" bodyClass="px-5 py-1" action={<span className="text-muted text-xs">{plural(alerts.data.length, 'product')}</span>}>
      <ul className="divide-base-300 divide-y">
        {alerts.data.slice(0, 6).map((a) => (
          <li key={`${a.locationId}-${a.productId}`} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3 text-sm">
            <div className="min-w-48 flex-1">
              <Link to={`/app/stock/${a.productId}`} className="font-medium hover:underline">
                {a.productName}
              </Link>
              <span className="text-muted block text-xs">
                {a.locationName}
                {a.minLevel ? `, minimum ${formatInt(a.minLevel)}` : ''}
              </span>
            </div>
            <span className={`tabular-nums ${a.onHand <= 0 ? 'text-error font-medium' : ''}`}>{a.onHand <= 0 ? 'None left' : `${formatInt(a.onHand)} ${unitLabel(a.unit, a.onHand)} left`}</span>
            <span className="text-muted flex-1 sm:min-w-40 sm:flex-none sm:text-right">{a.fromLocationName ? `${formatInt(a.elsewhere)} in ${a.fromLocationName}` : 'None elsewhere, reorder'}</span>
            {can('stock.move') && a.fromLocationId && (
              <Link to={`/app/transfer?from=${a.fromLocationId}&to=${a.locationId}&product=${a.productId}`} className="btn btn-xs">
                Move
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function DashboardPage() {
  const { data: session } = useSession();
  const { can } = useCan();
  const summary = useQuery({ queryKey: ['dashboard'], queryFn: () => api('dashboardSummary') });
  const d = summary.data;
  const canStock = can('stock.view');
  const canMoney = can('payments.view');

  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-muted font-mono text-[11px] tracking-[0.18em] uppercase">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h2 className="mt-1 text-3xl font-semibold tracking-tight">
        {greeting()}, <span className="font-serif font-normal italic">{session?.user.name.split(' ')[0]}</span>
      </h2>

      {summary.isError && <div className="alert alert-error alert-soft mt-6">{summary.error.message}</div>}

      <ApprovalsWaiting />

      <div className={`mt-6 grid gap-4 sm:grid-cols-2 ${canMoney ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}>
        {!d ? Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-32 rounded-2xl" />) : tiles(d.kpis, canStock, canMoney).map((t, i) => <KpiTile key={t.label} t={t} i={i} />)}
      </div>

      {/* Spend and suppliers are money figures: the server sends them only to roles that see payments. */}
      {canMoney && (
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={
            <div>
              <h3 className="text-[15px] font-semibold">Spend by month</h3>
              {d && (
                <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3">
                  <span className="font-display text-xl font-semibold tabular-nums">{formatGHS(d.kpis.spendThisMonth)}</span>
                  <SpendDelta now={d.kpis.spendThisMonth} last={d.kpis.spendLastMonth} />
                </p>
              )}
            </div>
          }
        >
          {d ? <SpendChart data={d.spendByMonth} /> : <div className="skeleton h-72 rounded-xl" />}
        </Panel>
        <Panel title="Top suppliers" action={<span className="text-muted text-xs">Last 12 months</span>}>
          {d ? <TopSuppliers rows={d.topSuppliers} /> : <div className="skeleton h-56 rounded-xl" />}
          {d && canMoney && (
            <div className="border-base-300 mt-5 flex items-center justify-between border-t pt-4 text-sm">
              <span className="text-muted">Owed to suppliers</span>
              <span className="font-semibold tabular-nums">{formatGHS(d.kpis.outstandingToSuppliers)}</span>
            </div>
          )}
        </Panel>
      </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel
          title="Needs reordering"
          action={
            canStock && (
              <Link to="/app/stock?status=low" className="link link-hover inline-flex items-center gap-1 text-sm">
                All <ArrowRight className="size-3.5" />
              </Link>
            )
          }
          bodyClass="px-2 pb-2"
        >
          {!d ? (
            <div className="skeleton m-3 h-48 rounded-xl" />
          ) : d.lowStock.length === 0 ? (
            <div className="px-3">
              <AllClear text="Everything is above its reorder level." />
            </div>
          ) : (
            <table className="table-sm table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="text-right">On hand</th>
                  <th className="text-right">Order</th>
                </tr>
              </thead>
              <tbody>
                {d.lowStock.slice(0, 6).map((a) => (
                  <tr key={a.productId} className="hover:bg-base-200/60">
                    <td className="max-w-0 w-full">
                      <Link to={`/app/stock/${a.productId}`} className="block truncate font-medium hover:underline">
                        {a.productName}
                      </Link>
                      <span className="text-muted block truncate text-xs">{a.lastSupplierName ? `Last from ${a.lastSupplierName}` : a.categoryName}</span>
                    </td>
                    <td className="text-right tabular-nums">
                      <span className={a.onHand <= 0 ? 'text-error font-medium' : ''}>{formatInt(a.onHand)}</span>
                      <span className="text-muted block text-xs">min {formatInt(a.reorderLevel)}</span>
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums">
                      {formatInt(a.suggestedOrderQty)} <span className="text-muted text-xs">{unitLabel(a.unit, a.suggestedOrderQty)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Expiring soon" action={<span className="text-muted text-xs">Next 90 days, earliest first</span>} bodyClass="px-2 pb-2">
          {!d ? (
            <div className="skeleton m-3 h-48 rounded-xl" />
          ) : d.expiring.length === 0 ? (
            <div className="px-3">
              <AllClear text="No stock expires in the next 90 days." />
            </div>
          ) : (
            <table className="table-sm table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Expiry</th>
                  <th className="text-right">Value</th>
                </tr>
              </thead>
              <tbody>
                {d.expiring.slice(0, 6).map((e) => (
                  <tr key={e.batchId} className="hover:bg-base-200/60">
                    <td className="max-w-0 w-full">
                      <Link to={`/app/stock/${e.productId}`} className="block truncate font-medium hover:underline">
                        {e.productName}
                      </Link>
                      <span className="text-muted font-mono text-xs">
                        {e.batchNo} · {formatInt(e.onHand)} left
                      </span>
                    </td>
                    <td>
                      <ExpiryBadge status={e.expiryStatus} label={e.daysToExpiry < 0 ? `Expired ${relativeDays(e.daysToExpiry)}` : relativeDays(e.daysToExpiry)} />
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums">{formatGHS(e.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      {canStock && <TopUps />}

      <Panel title="Recent activity" className="mt-6" bodyClass="px-5 py-2">
        {!d ? (
          <div className="skeleton my-3 h-40 rounded-xl" />
        ) : d.recentActivity.length === 0 ? (
          <p className="text-muted py-6 text-sm">Nothing yet today.</p>
        ) : (
          <ul className="divide-base-300 divide-y">
            {d.recentActivity.slice(0, 8).map((a, i) => (
              <li key={`${a.at}-${i}`} className="flex items-start gap-3 py-3">
                <span className="bg-base-200 mt-0.5 grid size-7 shrink-0 place-items-center rounded-full">
                  <Clock3 className="text-muted size-3.5" strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{a.summary}</p>
                  <p className="text-muted text-xs">
                    {a.userName ?? 'System'} · {formatDateTime(a.at)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
