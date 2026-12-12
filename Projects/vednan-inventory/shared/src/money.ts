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

/** Unit cost × quantity, rounded half-up to the pesewa. */
export function multiplyMoney(unit: Money, qty: number): Money {
  return fromPesewas(Math.round(toPesewas(unit) * qty));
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
