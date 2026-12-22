import type { MonthlySpend } from '@vednan/shared';
import { describe, expect, it } from 'vitest';
import { RECENT, spendFor, yearsIn } from '../src/lib/spendPeriod.ts';

// Nov 2024 to Mar 2026, one more cedi each month.
const data: MonthlySpend[] = Array.from({ length: 17 }, (_, i) => {
  const month = new Date(Date.UTC(2024, 10 + i, 1)).toISOString().slice(0, 7);
  return { month, medication: `${i + 1}.00`, general: '0.10', service: '0.00', total: `${i + 1}.10` };
});
const months = (rows: MonthlySpend[]) => rows.map((r) => r.month);

describe('the months the graph shows', () => {
  it('starts with the last 12 months', () => {
    expect(months(spendFor(data, RECENT))).toEqual(months(data.slice(5)));
  });
  it('offers each year with entries, newest first', () => {
    expect(yearsIn(data)).toEqual(['2026', '2025', '2024']);
  });
  it('shows a whole year, or only the months picked', () => {
    expect(spendFor(data, { year: '2025', months: [] })).toHaveLength(12);
    expect(months(spendFor(data, { year: '2025', months: [3, 7] }))).toEqual(['2025-03', '2025-07']);
  });
  it('adds each year up for the yearly view', () => {
    const years = spendFor(data, { year: 'all', months: [] });
    expect(months(years)).toEqual(['2024', '2025', '2026']);
    expect(years[0]).toEqual({ month: '2024', medication: '3.00', general: '0.20', service: '0.00', total: '3.20' });
  });
});
