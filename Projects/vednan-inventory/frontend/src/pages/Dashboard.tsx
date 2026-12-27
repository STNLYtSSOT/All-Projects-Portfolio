/**
 * Dashboard: one call (dashboardSummary) feeds the totals, the expenditure
 * graph, top suppliers and the latest entries of each register.
 */
import { useQuery } from '@tanstack/react-query';
import { formatGHS, toPesewas, type DashboardSummary, type MonthlySpend } from '@vednan/shared';
import { ArrowDownRight, ArrowUpRight, Banknote, Maximize2, ReceiptText, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApprovalsWaiting } from '../components/ApprovalsWaiting.tsx';
import { SpendChart, type SpendView } from '../components/charts/SpendChart.tsx';
import { RecentEntries } from '../components/RecentEntries.tsx';
import { RenewalNotice } from '../components/WebAddress.tsx';
import { KpiTile, type Tile } from '../components/ui/KpiTile.tsx';
import { Panel } from '../components/ui/list.tsx';
import { PopUp } from '../components/ui/PopUp.tsx';
import { api } from '../lib/api.ts';
import { formatMonth } from '../lib/format.ts';
import { ease } from '../lib/motion.ts';
import { firstName } from '../lib/names.ts';
import { useCan, useSession } from '../lib/session.tsx';
import { monthNumber, RECENT, spendFor, sumSpend, yearsIn, type SpendPeriod } from '../lib/spendPeriod.ts';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function tiles(k: DashboardSummary['kpis'], canMoney: boolean): Tile[] {
  const records: Tile = { label: 'Purchase records', value: k.purchaseCount, note: 'Entries in all three registers', icon: ReceiptText, to: '/app/registers' };
  if (!canMoney) return [records];
  return [
    { label: 'Combined expenditure', value: Number(k.combinedSpend), money: true, note: 'Medication, general items and services', icon: Wallet, to: '/app/reports?report=monthly-spend&period=all' },
    records,
    { label: 'Cheques pending', value: k.pendingCheques.count, note: k.pendingCheques.count ? `${formatGHS(k.pendingCheques.amount)} not yet cleared` : 'All cheques cleared', icon: Banknote, to: '/app/payments', tone: k.pendingCheques.count ? 'warn' : undefined },
  ];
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

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const monthName = (n: number) => formatMonth(`2026-${String(n).padStart(2, '0')}`);

/** The graph's period in words: "the last 12 months", "2026", "Mar and Apr 2026". */
function periodName({ year, months }: SpendPeriod) {
  if (year === 'recent') return 'the last 12 months';
  if (year === 'all') return 'all years';
  return months.length ? `${new Intl.ListFormat('en-GB').format(months.map(monthName))} ${year}` : year;
}

/** Choose a year, then any of its months. Changes the graph only, never the cards. */
function PeriodPicker({ data, period, onChange }: { data: MonthlySpend[]; period: SpendPeriod; onChange: (p: SpendPeriod) => void }) {
  const inYear = data.filter((m) => m.month.startsWith(period.year)).map((m) => monthNumber(m.month));
  const toggle = (n: number) => onChange({ ...period, months: period.months.includes(n) ? period.months.filter((m) => m !== n) : [...period.months, n].sort((a, b) => a - b) });
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 max-sm:contents">
      <select className="select select-sm bg-base-100 w-40 max-sm:w-full" aria-label="Year" value={period.year} onChange={(e) => onChange({ year: e.target.value, months: [] })}>
        <option value="recent">Last 12 months</option>
        {yearsIn(data).map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
        <option value="all">All years</option>
      </select>
      {inYear.length > 0 && (
        <div className="flex flex-wrap gap-1 max-sm:scroll-row max-sm:order-2 max-sm:col-span-2 max-sm:-mx-4 max-sm:flex-nowrap max-sm:px-4 max-sm:*:shrink-0" role="group" aria-label={`Months of ${period.year}`}>
          <button type="button" className={`btn btn-xs ${period.months.length ? 'btn-ghost' : 'btn-neutral'}`} aria-pressed={!period.months.length} onClick={() => onChange({ ...period, months: [] })}>
            All months
          </button>
          {MONTHS.map((n) => {
            const on = period.months.includes(n);
            return (
              <button key={n} type="button" className={`btn btn-xs ${on ? 'btn-neutral' : 'btn-ghost'}`} aria-pressed={on} disabled={!inYear.includes(n)} onClick={() => toggle(n)}>
                {monthName(n)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** How long the pop-up takes to fade out; its content stays until then. */
const FADE = 300;

function Expenditure({ d }: { d: DashboardSummary | undefined }) {
  const [period, setPeriod] = useState<SpendPeriod>(RECENT);
  const [view, setView] = useState<SpendView>('chart');
  const [big, setBig] = useState(false);
  const [bigContent, setBigContent] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (big) return setBigContent(true);
    const t = setTimeout(() => setBigContent(false), FADE);
    return () => clearTimeout(t);
  }, [big]);

  const recent = period.year === 'recent';
  const rows = d ? spendFor(d.spendByMonth, period) : [];
  const title = period.year === 'all' ? 'Yearly expenditure' : 'Monthly expenditure';
  const total = d && (
    <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3">
      <span className="font-display text-xl font-semibold tabular-nums">{formatGHS(recent ? d.kpis.spendThisMonth : sumSpend(rows, '').total)}</span>
      {recent ? <SpendDelta now={d.kpis.spendThisMonth} last={d.kpis.spendLastMonth} /> : <span className="text-muted text-sm">{period.year === 'all' ? 'spent across all years' : `spent in ${periodName(period)}`}</span>}
    </p>
  );
  // The same period and view in both sizes, so nothing changes when it opens or closes.
  const graph = (large: boolean) =>
    d && (
      <SpendChart
        picker={<PeriodPicker data={d.spendByMonth} period={period} onChange={setPeriod} />}
        data={rows}
        period={periodName(period)}
        view={view}
        onView={setView}
        large={large}
        onOpen={large ? undefined : () => setBig(true)}
      />
    );
  return (
    <div ref={panel} className="min-w-0 lg:col-span-2">
      <Panel
        className="h-full max-sm:[&>header]:flex-nowrap max-sm:[&>header]:items-start"
        title={
          <div>
            <h3 className="text-[15px] font-semibold">{title}</h3>
            {total}
          </div>
        }
        action={
          d && (
            <button type="button" className="btn btn-sm max-sm:btn-square" onClick={() => setBig(true)}>
              <Maximize2 className="size-3.5" /> <span className="max-sm:sr-only">Enlarge</span>
            </button>
          )
        }
      >
        {graph(false) ?? <div className="skeleton h-72 rounded-xl" />}
      </Panel>
      <PopUp open={big} onClose={() => setBig(false)} from={() => panel.current} title={title}>
        {bigContent && (
          <div className="p-4 sm:p-6">
            <div className="mb-4">{total}</div>
            {graph(true)}
          </div>
        )}
      </PopUp>
    </div>
  );
}

export function DashboardPage() {
  const { data: session } = useSession();
  const { can } = useCan();
  const summary = useQuery({ queryKey: ['dashboard'], queryFn: () => api('dashboardSummary') });
  const d = summary.data;
  const canMoney = can('payments.view');

  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-muted font-mono text-[11px] tracking-[0.18em] uppercase">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h2 className="mt-1 wrap-anywhere text-2xl font-semibold tracking-tight sm:text-3xl">
        {greeting()}, <span className="font-serif font-normal italic">{session?.user.greetingName ?? firstName(session?.user.name ?? '')}</span>
      </h2>

      {summary.isError && <div className="alert alert-error alert-soft mt-6">{summary.error.message}</div>}

      <RenewalNotice where="dashboard" />
      <ApprovalsWaiting />

      <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-6 sm:grid-cols-3 sm:gap-4">
        {!d ? Array.from({ length: canMoney ? 3 : 1 }, (_, i) => <div key={i} className="skeleton h-28 rounded-2xl max-sm:first:col-span-2 sm:h-32" />) : tiles(d.kpis, canMoney).map((t, i) => <KpiTile key={t.label} t={t} i={i} />)}
      </div>

      {/* Spend and suppliers are money figures: the server sends them only to roles that see payments. */}
      {canMoney && (
        <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-3">
          <Expenditure d={d} />
          <Panel title="Top suppliers" action={<span className="text-muted text-xs">Last 12 months</span>}>
            {d ? <TopSuppliers rows={d.topSuppliers} /> : <div className="skeleton h-56 rounded-xl" />}
            {d && (
              <div className="border-base-300 mt-5 flex items-center justify-between border-t pt-4 text-sm">
                <span className="text-muted">Owed to suppliers</span>
                <span className="font-semibold tabular-nums">{formatGHS(d.kpis.outstandingToSuppliers)}</span>
              </div>
            )}
          </Panel>
        </div>
      )}

      <RecentEntries title="Recent medical purchases" register="medication" rows={d?.recent.medication} wide className="mt-4 sm:mt-6" />
      <div className="mt-4 grid items-start gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-2">
        <RecentEntries title="Recent services and allowances" register="service" rows={d?.recent.service} />
        <RecentEntries title="Recent general items" register="general" rows={d?.recent.general} />
      </div>
    </div>
  );
}
