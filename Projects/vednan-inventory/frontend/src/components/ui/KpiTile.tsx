/** A headline figure on a card. With `to` it is a link, with `onClick` a button. */
import type { LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import { formatGHS } from '@vednan/shared';
import { formatInt } from '../../lib/format.ts';
import { app, ease } from '../../lib/motion.ts';
import { CountUp } from './CountUp.tsx';

export type Tile = { label: string; /** Counts up to this figure. */ value: number; money?: boolean; note: string; icon: LucideIcon; to?: string; onClick?: () => void; tone?: 'warn' | 'bad' };

export function KpiTile({ t, i }: { t: Tile; i: number }) {
  const reduce = useReducedMotion();
  const body = (
    <div className="card-body gap-1.5 p-4 sm:gap-2 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">{t.label}</p>
        <span className="border-base-300 bg-base-100 grid size-7 shrink-0 place-items-center rounded-full border sm:size-8">
          <t.icon className="size-4" strokeWidth={1.5} />
        </span>
      </div>
      <p className="font-display text-2xl font-semibold tabular-nums">
        <CountUp value={t.value} format={t.money ? (n) => formatGHS(n.toFixed(2)) : (n) => formatInt(Math.round(n))} duration={0.9} />
      </p>
      <span className={`w-fit px-2 py-0.5 text-xs max-sm:mt-auto max-sm:rounded-lg max-sm:text-[11px] sm:rounded-full ${t.tone === 'bad' ? 'bg-error/15 text-error' : t.tone === 'warn' ? 'bg-warning/20' : 'bg-primary/35'}`}>{t.note}</span>
    </div>
  );
  const card = 'card border-base-300 bg-base-200/60 h-full border';
  const active = `${card} hover:border-accent/50 transition-colors`;
  return (
    <motion.div className="max-sm:first:col-span-2" initial={reduce ? false : { opacity: 0, y: app.rise }} animate={{ opacity: 1, y: 0 }} transition={{ duration: app.duration, ease, delay: i * app.stagger }}>
      {t.to ? (
        <Link to={t.to} className={active}>
          {body}
        </Link>
      ) : t.onClick ? (
        <button type="button" onClick={t.onClick} className={`${active} w-full cursor-pointer text-left`}>
          {body}
        </button>
      ) : (
        <div className={card}>{body}</div>
      )}
    </motion.div>
  );
}
