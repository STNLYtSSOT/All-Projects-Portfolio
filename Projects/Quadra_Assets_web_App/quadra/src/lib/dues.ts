/**
 * Dues helpers.
 *
 * The real dues calculation (what is owed, what each payment covers,
 * credit, missed months) now happens in the database, so every screen,
 * the preview and the reminder emails agree. This file only holds the
 * small date helpers the screens need to show and choose months.
 *
 * Months are passed around as "month keys": the first day of the month as
 * YYYY-MM-DD, e.g. "2026-01-01". They are parsed by hand rather than with
 * new Date("2026-01-01"), which would be read as UTC and can slip to the
 * previous day in some time zones.
 */
export const PLATFORM_LAUNCH_YEAR = 2026;
export const PLATFORM_LAUNCH_MONTH_INDEX = 0; // January (0-indexed)
export const PLATFORM_LAUNCH_MONTH_KEY = '2026-01-01';
export const DUES_DUE_DAY_OF_MONTH = 5;
export const BASE_DUES_AMOUNT_GHS = 200;

export function parseMonthKey(key: string | null | undefined): { year: number; month: number } | null {
  if (!key) return null;
  const [year, month] = key.split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) return null;
  return { year, month };
}

export function toMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

/** "Jan 2026" (or "January 2026" with style "long"). Returns "—" for empty. */
export function formatMonthKey(key: string | null | undefined, style: 'short' | 'long' = 'short'): string {
  const parsed = parseMonthKey(key);
  if (!parsed) return '—';
  return new Date(parsed.year, parsed.month - 1, 1).toLocaleDateString(undefined, { month: style, year: 'numeric' });
}

/** "30 Jun 2027" for a full date key (YYYY-MM-DD), read without time zones. */
export function formatDateKey(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The calendar month containing `now`, as a month key. */
export function currentMonthKey(now: Date = new Date()): string {
  return toMonthKey(now.getFullYear(), now.getMonth() + 1);
}

export function addMonthsToKey(key: string, months: number): string {
  const parsed = parseMonthKey(key);
  if (!parsed) return key;
  const zeroBased = parsed.year * 12 + (parsed.month - 1) + months;
  return toMonthKey(Math.floor(zeroBased / 12), (zeroBased % 12) + 1);
}

/** Every month key from startKey to endKey, inclusive (empty if start is after end). */
export function monthKeysBetween(startKey: string, endKey: string): string[] {
  const keys: string[] = [];
  let cursor = startKey;
  // Hard stop so a bad key can never loop forever.
  for (let i = 0; i < 600 && cursor <= endKey; i++) {
    keys.push(cursor);
    cursor = addMonthsToKey(cursor, 1);
  }
  return keys;
}

/** The latest month that has already fallen due (a month falls due on the 5th). */
export function latestDueMonthKey(now: Date = new Date()): string {
  const thisMonth = currentMonthKey(now);
  return now.getDate() < DUES_DUE_DAY_OF_MONTH ? addMonthsToKey(thisMonth, -1) : thisMonth;
}

// ---------------------------------------------------------------------
// Older helpers, kept so nothing that still imports them breaks. The
// screens no longer use them for money: the database is the source of
// truth for what is owed.
// ---------------------------------------------------------------------
function dueDateFor(year: number, monthIndex: number): Date {
  return new Date(year, monthIndex, DUES_DUE_DAY_OF_MONTH);
}

export function getDueDatesSince(
  referenceDate: Date = new Date(),
  startDate: Date = dueDateFor(PLATFORM_LAUNCH_YEAR, PLATFORM_LAUNCH_MONTH_INDEX)
): Date[] {
  const dueDates: Date[] = [];
  let cursor = dueDateFor(startDate.getFullYear(), startDate.getMonth());
  while (cursor <= referenceDate) {
    dueDates.push(cursor);
    cursor = dueDateFor(cursor.getFullYear(), cursor.getMonth() + 1);
  }
  return dueDates;
}

export function getElapsedDueMonths(referenceDate: Date = new Date(), startDate?: Date): number {
  return getDueDatesSince(referenceDate, startDate).length;
}

export function getTotalOwedGhs(baseRequiredGhs: number = BASE_DUES_AMOUNT_GHS, referenceDate?: Date, startDate?: Date): number {
  return getElapsedDueMonths(referenceDate, startDate) * baseRequiredGhs;
}

export function formatDueMonthLabel(dueDate: Date): string {
  return dueDate.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

export function toDueMonthKey(dueDate: Date): string {
  const y = dueDate.getFullYear();
  const m = String(dueDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}
