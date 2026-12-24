/**
 * Pure stock rules shared by the API and the mocks, so FEFO and status
 * calculations behave the same in the demo as in production.
 */
import type { ExpiryStatus, StockStatus } from './enums.ts';

const DAY_MS = 86_400_000;

/** Whole days from `today` to `expiryDate` (negative once expired). Dates are YYYY-MM-DD. */
export function daysUntil(expiryDate: string, today: string): number {
  return Math.round((Date.parse(`${expiryDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

/** A batch expires at the end of its expiry date, so on that day it is still usable. */
export function expiryStatus(expiryDate: string, today: string): ExpiryStatus {
  const d = daysUntil(expiryDate, today);
  if (d < 0) return 'expired';
  if (d <= 30) return 'within_30';
  if (d <= 60) return 'within_60';
  if (d <= 90) return 'within_90';
  return 'ok';
}

export function stockStatus(onHand: number, reorderLevel: number): StockStatus {
  if (onHand <= 0) return 'out';
  if (onHand <= reorderLevel) return 'low';
  return 'ok';
}

/**
 * Whether one place (the pharmacy counter, say) needs topping up. A minimum set for
 * the place decides; 0 means "never tell me". With no minimum, a pharmacy that has run
 * out of something another place still holds is worth saying.
 */
export function placeStatus(p: { onHand: number; minLevel: number | null; elsewhere: number; isPharmacy: boolean }): StockStatus {
  if (p.minLevel === 0) return 'ok';
  if (p.minLevel !== null) return stockStatus(p.onHand, p.minLevel);
  return p.isPharmacy && p.onHand <= 0 && p.elsewhere > 0 ? 'out' : 'ok';
}

export function suggestedOrderQty(onHand: number, reorderLevel: number, reorderQty: number): number {
  const toLevel = Math.max(0, reorderLevel - onHand + 1);
  return Math.max(reorderQty, toLevel);
}

export interface FefoBatch {
  batchId: string;
  expiryDate: string;
  onHand: number;
}

export interface FefoResult<B extends FefoBatch> {
  allocations: { batch: B; qty: number }[];
  available: number;
  shortBy: number;
  skippedExpired: number;
}

/**
 * First-expiry-first-out: take from the batch that expires soonest.
 * Expired batches are never issued. Ties break on batchId so results are stable.
 */
export function allocateFefo<B extends FefoBatch>(batches: B[], qty: number, today: string): FefoResult<B> {
  const usable = batches
    .filter((b) => b.onHand > 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.batchId.localeCompare(b.batchId));
  const skippedExpired = usable
    .filter((b) => daysUntil(b.expiryDate, today) < 0)
    .reduce((s, b) => s + b.onHand, 0);
  const valid = usable.filter((b) => daysUntil(b.expiryDate, today) >= 0);
  const available = valid.reduce((s, b) => s + b.onHand, 0);
  const allocations: { batch: B; qty: number }[] = [];
  let remaining = qty;
  for (const batch of valid) {
    if (remaining <= 0) break;
    const take = Math.min(batch.onHand, remaining);
    allocations.push({ batch, qty: take });
    remaining -= take;
  }
  return { allocations, available, shortBy: Math.max(0, remaining), skippedExpired };
}
