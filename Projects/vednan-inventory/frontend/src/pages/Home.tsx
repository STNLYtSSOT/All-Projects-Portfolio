/** Day 2 home: greeting plus the four headline numbers. Day 3 builds the full dashboard. */
import { useQuery } from '@tanstack/react-query';
import { formatGHS } from '@vednan/shared';
import { AlertTriangle, Banknote, Boxes, CalendarClock } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { api } from '../lib/api.ts';
import { app, ease } from '../lib/motion.ts';
import { useCan, useSession } from '../lib/session.tsx';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function HomePage() {
  const { data: session } = useSession();
  const { can } = useCan();
  const reduce = useReducedMotion();
  const summary = useQuery({ queryKey: ['dashboard'], queryFn: () => api('dashboardSummary'), enabled: can('dashboard.view') });
  const k = summary.data?.kpis;
  const tiles = k
    ? [
        { label: 'Stock value', value: formatGHS(k.stockValue), note: `${k.productCount} products`, icon: Boxes },
        { label: 'Below reorder', value: String(k.itemsBelowReorder + k.itemsOutOfStock), note: `${k.itemsOutOfStock} out of stock`, icon: AlertTriangle },
        { label: 'Expiring ≤ 30 days', value: String(k.expiringIn30Days), note: `${k.expiredWithStock} expired on shelf`, icon: CalendarClock },
        { label: 'Pending cheques', value: formatGHS(k.pendingCheques.amount), note: `${k.pendingCheques.count} ${k.pendingCheques.count === 1 ? 'cheque' : 'cheques'}`, icon: Banknote },
      ]
    : [];
  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-muted font-mono text-[11px] tracking-[0.18em] uppercase">{new Date().toLocaleDateString('en-GH', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h2 className="mt-1 text-3xl font-semibold tracking-tight">
        {greeting()}, <span className="font-serif font-normal italic">{session?.user.name.split(' ')[0]}</span>
      </h2>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summary.isPending
          ? Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-32 rounded-2xl" />)
          : tiles.map((t, i) => (
              <motion.div
                key={t.label}
                initial={reduce ? false : { opacity: 0, y: app.rise }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: app.duration, ease, delay: i * app.stagger }}
                className="card border-base-300 bg-base-200/60 border"
              >
                <div className="card-body p-5">
                  <div className="flex items-start justify-between">
                    <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">{t.label}</p>
                    <span className="border-base-300 grid size-8 place-items-center rounded-full border">
                      <t.icon className="size-4" strokeWidth={1.5} />
                    </span>
                  </div>
                  <p className="font-display text-2xl font-semibold tabular-nums">{t.value}</p>
                  <span className="bg-primary/35 w-fit rounded-full px-2 py-0.5 text-xs">{t.note}</span>
                </div>
              </motion.div>
            ))}
      </div>
      {summary.isError && <div className="alert alert-error alert-soft mt-6">{summary.error.message}</div>}
      <p className="text-muted mt-8 text-sm">Charts, alerts and recent activity arrive with the full dashboard on day 3.</p>
    </div>
  );
}
