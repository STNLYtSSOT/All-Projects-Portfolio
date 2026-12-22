/**
 * Dashboard: one call (dashboardSummary) feeds the totals, the expenditure
 * graph, top suppliers and the latest entries of each register.
 */
import { useQuery } from '@tanstack/react-query';
import { formatGHS, toPesewas, type DashboardSummary, type MonthlySpend } from '@vednan/shared';
import { ArrowDownRight, ArrowUpRight, Banknote, ReceiptText, Wallet, type LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ApprovalsWaiting } from '../components/ApprovalsWaiting.tsx';
import { SpendChart } from '../components/charts/SpendChart.tsx';
import { RecentEntries } from '../components/RecentEntries.tsx';
import { CountUp } from '../components/ui/CountUp.tsx';
import { Panel } from '../components/ui/list.tsx';
import { api } from '../lib/api.ts';
import { formatInt, formatMonth } from '../lib/format.ts';
import { app, ease } from '../lib/motion.ts';
import { useCan, useSession } from '../lib/session.tsx';
import { monthNumber, RECENT, spendFor, sumSpend, yearsIn, type SpendPeriod } from '../lib/spendPeriod.ts';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

type Tile = { label: string; /** Counts up to this figure. */ value: number; money?: boolean; note: string; icon: LucideIcon; to: string; warn?: boolean };

function tiles(k: DashboardSummary['kpis'], canMoney: boolean): Tile[] {
  const records: Tile = { label: 'Purchase records', value: k.purchaseCount, note: 'Entries in all three registers', icon: ReceiptText, to: '/app/registers' };
  if (!canMoney) return [records];
  return [
    { label: 'Combined expenditure', value: Number(k.combinedSpend), money: true, note: 'Medication, general items and services', icon: Wallet, to: '/app/reports?report=monthly-spend&period=all' },
    records,
    { label: 'Cheques pending', value: k.pendingCheques.count, note: k.pendingCheques.count ? `${formatGHS(k.pendingCheques.amount)} not yet cleared` : 'All cheques cleared', icon: Banknote, to: '/app/payments', warn: k.pendingCheques.count > 0 },
  ];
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
        <CountUp value={t.value} format={t.money ? (n) => formatGHS(n.toFixed(2)) : (n) => formatInt(Math.round(n))} duration={0.9} />
      </p>
      <span className={`w-fit rounded-full px-2 py-0.5 text-xs ${t.warn ? 'bg-warning/20' : 'bg-primary/35'}`}>{t.note}</span>
    </div>
  );
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: app.rise }} animate={{ opacity: 1, y: 0 }} transition={{ duration: app.duration, ease, delay: i * app.stagger }}>
      <Link to={t.to} className="card border-base-300 bg-base-200/60 hover:border-accent/50 h-full border transition-colors">
        {body}
      </Link>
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
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <select className="select select-sm bg-base-100 w-40" aria-label="Year" value={period.year} onChange={(e) => onChange({ year: e.target.value, months: [] })}>
        <option value="recent">Last 12 months</option>
        {yearsIn(data).map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
        <option value="all">All years</option>
      </select>
      {inYear.length > 0 && (
        <div className="flex flex-wrap gap-1" role="group" aria-label={`Months of ${period.year}`}>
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

function Expenditure({ d }: { d: DashboardSummary | undefined }) {
  const [period, setPeriod] = useState<SpendPeriod>(RECENT);
  const recent = period.year === 'recent';
  const rows = d ? spendFor(d.spendByMonth, period) : [];
  return (
    <Panel
      className="lg:col-span-2"
      title={
        <div>
          <h3 className="text-[15px] font-semibold">{period.year === 'all' ? 'Yearly expenditure' : 'Monthly expenditure'}</h3>
          {d && (
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3">
              <span className="font-display text-xl font-semibold tabular-nums">{formatGHS(recent ? d.kpis.spendThisMonth : sumSpend(rows, '').total)}</span>
              {recent ? <SpendDelta now={d.kpis.spendThisMonth} last={d.kpis.spendLastMonth} /> : <span className="text-muted text-sm">{period.year === 'all' ? 'spent across all years' : `spent in ${periodName(period)}`}</span>}
            </p>
          )}
        </div>
      }
    >
      {d ? (
        <>
          <PeriodPicker data={d.spendByMonth} period={period} onChange={setPeriod} />
          <SpendChart data={rows} period={periodName(period)} />
        </>
      ) : (
        <div className="skeleton h-72 rounded-xl" />
      )}
    </Panel>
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
      <h2 className="mt-1 text-3xl font-semibold tracking-tight">
        {greeting()}, <span className="font-serif font-normal italic">{session?.user.name.split(' ')[0]}</span>
      </h2>

      {summary.isError && <div className="alert alert-error alert-soft mt-6">{summary.error.message}</div>}

      <ApprovalsWaiting />

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {!d ? Array.from({ length: canMoney ? 3 : 1 }, (_, i) => <div key={i} className="skeleton h-32 rounded-2xl" />) : tiles(d.kpis, canMoney).map((t, i) => <KpiTile key={t.label} t={t} i={i} />)}
      </div>

      {/* Spend and suppliers are money figures: the server sends them only to roles that see payments. */}
      {canMoney && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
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

      <RecentEntries title="Recent medical purchases" register="medication" rows={d?.recent.medication} wide className="mt-6" />
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <RecentEntries title="Recent services and allowances" register="service" rows={d?.recent.service} />
        <RecentEntries title="Recent general items" register="general" rows={d?.recent.general} />
      </div>
    </div>
  );
}
