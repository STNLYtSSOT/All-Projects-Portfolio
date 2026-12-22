/** Which months the dashboard's expenditure graph shows. */
import { addMoney, type MonthlySpend } from '@vednan/shared';

/** `year`: 'recent' is the last 12 months, 'all' is one bar per year, otherwise a year such as '2026'. */
export type SpendPeriod = { year: string; /** 1 to 12; empty means the whole year. */ months: number[] };

export const RECENT: SpendPeriod = { year: 'recent', months: [] };

/** "2026-03" to 3. */
export const monthNumber = (ym: string) => Number(ym.slice(5, 7));

/** Years there is something to show for, newest first. */
export function yearsIn(data: MonthlySpend[]) {
  return [...new Set(data.map((m) => m.month.slice(0, 4)))].reverse();
}

export function sumSpend(rows: MonthlySpend[], month: string): MonthlySpend {
  const add = (key: 'medication' | 'general' | 'service' | 'total') => addMoney('0', ...rows.map((r) => r[key]));
  return { month, medication: add('medication'), general: add('general'), service: add('service'), total: add('total') };
}

/** The bars to draw. For 'all', each row's `month` is a year. */
export function spendFor(data: MonthlySpend[], { year, months }: SpendPeriod): MonthlySpend[] {
  if (year === 'recent') return data.slice(-12);
  if (year === 'all') return yearsIn(data).reverse().map((y) => sumSpend(data.filter((m) => m.month.startsWith(y)), y));
  return data.filter((m) => m.month.startsWith(year) && (!months.length || months.includes(monthNumber(m.month))));
}
