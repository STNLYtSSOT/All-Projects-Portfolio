/** Helpers for charts that show one total per calendar month ("2026-04"). */

export interface MonthlyRow {
  /** "YYYY-MM" */
  month: string;
  /** Amount in GHS for each series key. A missing key counts as 0. */
  values: Record<string, number>;
}

export const LAST_12_MONTHS = 'last-12';

/** Either LAST_12_MONTHS or a year such as "2026". */
export type Period = string;

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

const monthKey = (year: number, monthIndex: number) => {
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};

export const currentMonthKey = (today = new Date()) => monthKey(today.getFullYear(), today.getMonth());

export const previousMonthKey = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return monthKey(year, number - 2);
};

/** The month a timestamp falls in on the reader's own calendar. */
export const monthOfTimestamp = (iso: string) => currentMonthKey(new Date(iso));

export const monthName = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1];

export function monthsInPeriod(period: Period, today = new Date()): string[] {
  if (period === LAST_12_MONTHS) {
    return Array.from({ length: 12 }, (_, i) => monthKey(today.getFullYear(), today.getMonth() - 11 + i));
  }
  return Array.from({ length: 12 }, (_, i) => monthKey(Number(period), i));
}

/** Years that have a record, plus this year, newest first. */
export function yearsWithData(rows: MonthlyRow[], today = new Date()): string[] {
  const years = new Set(rows.map(row => row.month.slice(0, 4)));
  years.add(String(today.getFullYear()));
  return [...years].sort().reverse();
}

/** Adds records up into one row per month. */
export function sumByMonth(records: { month: string; key: string; amount: number }[]): MonthlyRow[] {
  const byMonth = new Map<string, Record<string, number>>();
  for (const { month, key, amount } of records) {
    const values = byMonth.get(month) ?? {};
    values[key] = (values[key] ?? 0) + amount;
    byMonth.set(month, values);
  }
  return [...byMonth].map(([month, values]) => ({ month, values }));
}

/** Four even steps from 0 to a round number at or above the tallest bar. */
export function axisTicks(tallest: number): number[] {
  if (!(tallest > 0)) return [0];
  const rough = tallest / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map(n => n * magnitude).find(n => n >= rough * 0.9999) ?? 10 * magnitude;
  return [0, 1, 2, 3, 4].map(n => n * step);
}
