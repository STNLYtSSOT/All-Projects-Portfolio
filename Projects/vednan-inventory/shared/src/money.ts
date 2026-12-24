/**
 * Money arithmetic on decimal strings, done in whole pesewas (1 GH₵ = 100 pesewas)
 * so totals are exact. Never add money with plain JavaScript numbers.
 */
import type { Money } from './primitives.ts';

export function toPesewas(amount: Money | string): number {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!m) throw new Error(`Not a money value: "${amount}"`);
  const [, sign, whole, frac = ''] = m;
  const pesewas = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return sign === '-' ? -pesewas : pesewas;
}

export function fromPesewas(pesewas: number): Money {
  if (!Number.isInteger(pesewas)) throw new Error(`Pesewas must be whole: ${pesewas}`);
  const sign = pesewas < 0 ? '-' : '';
  const abs = Math.abs(pesewas);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function addMoney(...amounts: Money[]): Money {
  return fromPesewas(amounts.reduce((sum, a) => sum + toPesewas(a), 0));
}

export function subtractMoney(a: Money, b: Money): Money {
  return fromPesewas(toPesewas(a) - toPesewas(b));
}

/** Unit costs are held to 8 decimals: 1 GH₵ = 100,000,000 of these. */
const FINE = 8;

/** Unit cost × quantity, rounded half-up to the pesewa. */
export function multiplyMoney(unit: string, qty: number): Money {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(unit.trim());
  if (!m) throw new Error(`Not a unit cost: "${unit}"`);
  const fine = BigInt(m[1]! + (m[2] ?? '').padEnd(FINE, '0')) * BigInt(Math.abs(qty));
  const perPesewa = BigInt(10 ** (FINE - 2));
  const pesewas = Number((fine + perPesewa / BigInt(2)) / perPesewa);
  return fromPesewas(qty < 0 && pesewas ? -pesewas : pesewas);
}

/** What one unit cost when only the total is known, fine enough that × quantity gives the total back. */
export function unitCostOf(total: Money, qty: number): string {
  const digits = String((BigInt(toPesewas(total)) * BigInt(10 ** (FINE - 2)) + BigInt(Math.floor(qty / 2))) / BigInt(qty)).padStart(FINE + 1, '0');
  return tidyUnitCost(`${digits.slice(0, -FINE)}.${digits.slice(-FINE)}`);
}

/** Drops spare zeros, but keeps two decimals: "0.50000000" is "0.50". */
export const tidyUnitCost = (v: string) => v.replace(/(\.\d\d\d*?)0+$/, '$1');

/** A line's unit cost and total, from whichever of them was entered. */
export function lineCosts(l: { qty: number; unitCost?: string | undefined; lineTotal?: string | undefined }) {
  const lineTotal = l.lineTotal ?? multiplyMoney(l.unitCost ?? '0', l.qty);
  return { unitCost: l.unitCost ?? unitCostOf(lineTotal, l.qty), lineTotal };
}

export function compareMoney(a: Money, b: Money): -1 | 0 | 1 {
  const d = toPesewas(a) - toPesewas(b);
  return d === 0 ? 0 : d < 0 ? -1 : 1;
}

const ghs = new Intl.NumberFormat('en-GH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "GH₵ 1,250.50" for display. */
export function formatGHS(amount: Money): string {
  const p = toPesewas(amount);
  const text = ghs.format(Math.abs(p) / 100);
  return `${p < 0 ? '−' : ''}GH₵ ${text}`;
}
