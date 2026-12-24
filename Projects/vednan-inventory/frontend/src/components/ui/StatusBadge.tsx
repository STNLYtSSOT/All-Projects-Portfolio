/**
 * Status always shows as icon + words, never colour alone, so it reads for
 * colour-blind staff and on a black-and-white printout.
 */
import type { ExpiryStatus, StockStatus } from '@vednan/shared';
import { AlertTriangle, CalendarClock, CalendarX2, CheckCircle2, CircleSlash, type LucideIcon } from 'lucide-react';
import { EXPIRY_LABEL, STOCK_STATUS_LABEL } from '../../lib/format.ts';

function Badge({ icon: Icon, tone, children }: { icon: LucideIcon; tone: string; children: string }) {
  return (
    <span className={`badge badge-sm badge-soft gap-1 whitespace-nowrap ${tone}`}>
      <Icon className="size-3" strokeWidth={2} aria-hidden />
      {children}
    </span>
  );
}

export function StockBadge({ status }: { status: StockStatus }) {
  if (status === 'out') return <Badge icon={CircleSlash} tone="badge-error">{STOCK_STATUS_LABEL.out}</Badge>;
  if (status === 'low') return <Badge icon={AlertTriangle} tone="badge-warning">{STOCK_STATUS_LABEL.low}</Badge>;
  return <Badge icon={CheckCircle2} tone="badge-success">{STOCK_STATUS_LABEL.ok}</Badge>;
}

export function ExpiryBadge({ status, label }: { status: ExpiryStatus; label?: string }) {
  if (status === 'expired') return <Badge icon={CalendarX2} tone="badge-error">{label ?? EXPIRY_LABEL.expired}</Badge>;
  if (status === 'within_30') return <Badge icon={CalendarClock} tone="badge-warning">{label ?? EXPIRY_LABEL.within_30}</Badge>;
  if (status === 'within_60' || status === 'within_90') return <Badge icon={CalendarClock} tone="badge-info">{label ?? EXPIRY_LABEL[status]}</Badge>;
  return <Badge icon={CheckCircle2} tone="badge-ghost">{label ?? EXPIRY_LABEL.ok}</Badge>;
}
