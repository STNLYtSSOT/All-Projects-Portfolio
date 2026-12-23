/**
 * Status always shows as icon + words, never colour alone, so it reads for
 * colour-blind staff and on a black-and-white printout.
 */
import type { ApprovalStatus, ExpiryStatus, InvoiceStatus, PaymentState, PaymentStatus, StockStatus } from '@vednan/shared';
import { AlertTriangle, Ban, CalendarClock, CalendarX2, CheckCircle2, CircleDashed, CircleDot, CircleSlash, Clock3, FileClock, PackageCheck, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { APPROVAL_LABEL, EXPIRY_LABEL, PAYMENT_STATE_LABEL, PAYMENT_STATUS_LABEL, STOCK_STATUS_LABEL } from '../../lib/format.ts';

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

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  if (status === 'draft') return <Badge icon={FileClock} tone="badge-info">Waiting to receive</Badge>;
  if (status === 'voided') return <Badge icon={Trash2} tone="badge-ghost">Deleted</Badge>;
  return <Badge icon={PackageCheck} tone="badge-success">Received</Badge>;
}

export function PaymentStateBadge({ state }: { state: PaymentState }) {
  if (state === 'paid') return <Badge icon={CheckCircle2} tone="badge-success">{PAYMENT_STATE_LABEL.paid}</Badge>;
  if (state === 'part_paid') return <Badge icon={CircleDot} tone="badge-warning">{PAYMENT_STATE_LABEL.part_paid}</Badge>;
  return <Badge icon={CircleDashed} tone="badge-error">{PAYMENT_STATE_LABEL.unpaid}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  if (status === 'pending') return <Badge icon={Clock3} tone="badge-warning">{PAYMENT_STATUS_LABEL.pending}</Badge>;
  if (status === 'bounced') return <Badge icon={Undo2} tone="badge-error">{PAYMENT_STATUS_LABEL.bounced}</Badge>;
  if (status === 'voided') return <Badge icon={Trash2} tone="badge-ghost">{PAYMENT_STATUS_LABEL.voided}</Badge>;
  return <Badge icon={CheckCircle2} tone="badge-success">{PAYMENT_STATUS_LABEL.cleared}</Badge>;
}

export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  if (status === 'pending') return <Badge icon={Clock3} tone="badge-warning">{APPROVAL_LABEL.pending}</Badge>;
  if (status === 'approved') return <Badge icon={CheckCircle2} tone="badge-success">{APPROVAL_LABEL.approved}</Badge>;
  return <Badge icon={Ban} tone="badge-ghost">{APPROVAL_LABEL.rejected}</Badge>;
}
