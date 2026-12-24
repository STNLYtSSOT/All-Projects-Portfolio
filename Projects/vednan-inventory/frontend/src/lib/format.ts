/** Display helpers shared by every screen. Dates show in Ghana's style: 12 Dec 2026. */
import type { AdjustmentType, ExpiryStatus, MovementType, ReportName, StockStatus, SupplierKind } from '@vednan/shared';

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fullDateTimeFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short' });
const monthYearFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const intFmt = new Intl.NumberFormat('en-GH');

/** YYYY-MM-DD or ISO date-time to "12 Dec 2026". */
export function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  return dateFmt.format(new Date(d.length === 10 ? `${d}T00:00:00` : d));
}

/** "24 December 2027" */
export function formatLongDate(d: string) {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function formatDateTime(d: string) {
  return dateTimeFmt.format(new Date(d));
}

/** With the year: "12 Dec 2026, 09:56". */
export function formatFullDateTime(d: string) {
  return fullDateTimeFmt.format(new Date(d));
}

/** "2026-03" to "Mar". */
export function formatMonth(ym: string) {
  return monthFmt.format(new Date(`${ym}-01T00:00:00`));
}

/** "2026-01" → "January 2026", for tables. */
export function formatMonthYear(ym: string) {
  return monthYearFmt.format(new Date(`${ym}-01T00:00:00`));
}

export function formatInt(n: number) {
  return intFmt.format(n);
}

/** Compact cedi amounts for chart axes: GH₵12.4k. */
export function formatGHSShort(n: number) {
  if (Math.abs(n) >= 1_000_000) return `GH₵${(n / 1_000_000).toFixed(1)}m`;
  if (Math.abs(n) >= 1_000) return `GH₵${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return `GH₵${Math.round(n)}`;
}

/** "3 days ago", "in 12 days". */
export function relativeDays(days: number) {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${formatInt(n)} ${n === 1 ? one : many}`;
}

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = { ok: 'In stock', low: 'Running low', out: 'Out of stock' };

export const EXPIRY_LABEL: Record<ExpiryStatus, string> = {
  expired: 'Expired',
  within_30: 'Within 30 days',
  within_60: 'Within 60 days',
  within_90: 'Within 90 days',
  ok: 'Good',
};

export const SUPPLIER_KIND_LABEL: Record<SupplierKind, string> = { medical: 'Medication', general: 'General items' };

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  receive: 'Received',
  issue: 'Issued',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
  adjust: 'Adjustment',
  return: 'Returned',
  expire: 'Written off (expired)',
  damage: 'Written off (damaged)',
};

/** "box" to "boxes", "tablet" to "tablets"; singular for exactly one. */
export function unitLabel(unit: string, n = 2) {
  if (n === 1) return unit;
  return /(x|s|ch|sh)$/.test(unit) ? `${unit}es` : `${unit}s`;
}

export function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const REGISTER_LABEL: Record<'medication' | 'general' | 'service', string> = { medication: 'Medication', general: 'General items', service: 'Services & allowances' };

export const PAYMENT_STATE_LABEL: Record<'unpaid' | 'part_paid' | 'paid', string> = { unpaid: 'Unpaid', part_paid: 'Part paid', paid: 'Paid' };

export const APPROVAL_LABEL: Record<'pending' | 'approved' | 'rejected', string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' };

export const METHOD_LABEL: Record<'cheque' | 'momo' | 'cash' | 'bank_transfer', string> = { cheque: 'Cheque', momo: 'MoMo', cash: 'Cash', bank_transfer: 'Bank transfer' };

export const PAYMENT_STATUS_LABEL: Record<'pending' | 'cleared' | 'bounced' | 'voided', string> = { pending: 'Pending', cleared: 'Cleared', bounced: 'Bounced', voided: 'Deleted' };

export const ADJUSTMENT_LABEL: Record<AdjustmentType, string> = { adjust: 'Correction', return: 'Returned to supplier', expire: 'Expired', damage: 'Damaged' };

export const REPORT_TITLE: Record<ReportName, string> = {
  'monthly-spend': 'Monthly expenditure',
  'supplier-summary': 'Supplier summary',
  'payment-summary': 'Payments',
  'stock-valuation': 'Stock valuation',
  'expiry-losses': 'Expiry losses',
  'movement-history': 'Movement history',
};

/** Today in the browser's time zone as YYYY-MM-DD. */
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
