/**
 * A static picture of the Vednan dashboard for the landing page, drawn from
 * sample numbers (the public page never calls the API or shows clinic data).
 */
import { AlertTriangle, Banknote, Boxes, CalendarClock, Search } from 'lucide-react';
import { LogoMark } from '../ui/Logo.tsx';

const SPEND = [
  { m: 'Jul', med: 21, gen: 4 },
  { m: 'Aug', med: 24, gen: 5 },
  { m: 'Sep', med: 19, gen: 3 },
  { m: 'Oct', med: 27, gen: 6 },
  { m: 'Nov', med: 23, gen: 4 },
  { m: 'Dec', med: 26, gen: 5 },
];

const KPIS = [
  { label: 'Stock value', value: 'GH₵ 48,210', delta: '+4.2%', icon: Boxes },
  { label: 'Below reorder', value: '6 items', delta: '2 out', icon: AlertTriangle },
  { label: 'Expiring ≤ 30 days', value: '3 batches', delta: 'GH₵ 1,940', icon: CalendarClock },
  { label: 'Pending cheques', value: 'GH₵ 2,569', delta: '3 cheques', icon: Banknote },
];

export function DashboardPreview() {
  return (
    <div className="border-base-300 bg-base-100 overflow-hidden rounded-2xl border shadow-[0_30px_80px_-30px_rgba(42,38,34,0.45)]" aria-label="Preview of the Vednan dashboard with sample data">
      <div className="border-base-300 flex items-center gap-3 border-b px-4 py-2.5">
        <LogoMark className="size-6" />
        <span className="font-display text-sm font-semibold">Dashboard</span>
        <span className="border-base-300 text-muted ml-auto hidden items-center gap-2 rounded-full border px-3 py-1 text-xs sm:flex">
          <Search className="size-3.5" strokeWidth={1.5} /> Search products, suppliers…
        </span>
        <span className="bg-primary size-6 rounded-full" />
      </div>
      <div className="grid gap-3 p-4 md:grid-cols-[1fr_1fr_1fr_1fr]">
        {KPIS.map(({ label, value, delta, icon: Icon }) => (
          <div key={label} className="border-base-300 bg-base-200/60 rounded-xl border p-3">
            <div className="flex items-start justify-between">
              <p className="text-muted font-mono text-[9.5px] tracking-wider uppercase">{label}</p>
              <span className="border-base-300 grid size-6 place-items-center rounded-full border">
                <Icon className="size-3" strokeWidth={1.5} />
              </span>
            </div>
            <p className="font-display mt-1.5 text-lg font-semibold tabular-nums">{value}</p>
            <span className="bg-primary/35 mt-1 inline-block rounded-full px-2 py-0.5 text-[10px]">{delta}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-3 px-4 pb-4 md:grid-cols-[1.6fr_1fr]">
        <div className="border-base-300 rounded-xl border p-3">
          <p className="text-muted font-mono text-[9.5px] tracking-wider uppercase">Spend by month · GH₵ thousands</p>
          {/* Hand-drawn stacked bars keep the public page free of the chart library. */}
          <div className="mt-3 flex h-32 items-end gap-[6%] px-2">
            {SPEND.map((d) => (
              <div key={d.m} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <div className="flex w-full flex-col overflow-hidden rounded-[4px]" style={{ height: `${((d.med + d.gen) / 34) * 100}%` }}>
                  <div className="bg-chart-peach" style={{ flex: d.gen }} />
                  <div className="bg-chart-brown" style={{ flex: d.med }} />
                </div>
                <span className="text-muted text-[10px]">{d.m}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="border-base-300 rounded-xl border p-3 text-xs">
          <p className="text-muted font-mono text-[9.5px] tracking-wider uppercase">Needs attention</p>
          <ul className="mt-2 space-y-2">
            {[
              ['Ceftriaxone 1 g', 'Out of stock', 'badge-error'],
              ['Amoxicillin susp.', 'Out of stock', 'badge-error'],
              ['Artesunate 60 mg', 'Expires in 7 days', 'badge-warning'],
              ['Dextrose 5%', 'Below reorder', 'badge-warning'],
            ].map(([name, note, tone]) => (
              <li key={name} className="flex items-center justify-between gap-2">
                <span className="truncate">{name}</span>
                <span className={`badge badge-soft badge-xs ${tone}`}>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
