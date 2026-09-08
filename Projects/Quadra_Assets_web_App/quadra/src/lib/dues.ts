/**
 * Platform launched January 2026. Dues are 200 GHS, due on the 5th of
 * every month. Previously three separate files (MemberDuesView,
 * StatsView, BalanceSheetView) each hardcoded a static `* 3` multiplier
 * that never updated — this computes the real elapsed count dynamically
 * from a single fixed epoch instead.
 */
export const PLATFORM_LAUNCH_YEAR = 2026;
export const PLATFORM_LAUNCH_MONTH_INDEX = 0; // January (0-indexed)
export const DUES_DUE_DAY_OF_MONTH = 5;
export const BASE_DUES_AMOUNT_GHS = 200;

/**
 * The 5th-of-the-month due date for a given (year, monthIndex).
 */
function dueDateFor(year: number, monthIndex: number): Date {
  return new Date(year, monthIndex, DUES_DUE_DAY_OF_MONTH);
}

/**
 * Returns every due date (the 5th of each month) from `startDate` up to
 * and including `referenceDate`, as an array of Date objects. This is
 * the shared building block for both "how many months elapsed" and
 * "which specific months has this member missed".
 *
 * `startDate` defaults to the platform launch epoch, but accepts an
 * override — this is intentional groundwork for whenever the group
 * finalizes the not-yet-decided policy for new members joining after
 * launch (e.g. passing a member's approval date instead of the
 * platform-wide epoch), without needing to touch this function again.
 */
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

/**
 * Number of due-dates that have passed since startDate (defaults to
 * platform launch). This is the direct replacement for the old
 * hardcoded `* 3`.
 */
export function getElapsedDueMonths(referenceDate: Date = new Date(), startDate?: Date): number {
  return getDueDatesSince(referenceDate, startDate).length;
}

/**
 * Total amount a member should owe by now, in GHS, given a per-month
 * base rate (defaults to the current 200 GHS standard, but respects
 * whatever the admin has configured in dues_configurations).
 */
export function getTotalOwedGhs(baseRequiredGhs: number = BASE_DUES_AMOUNT_GHS, referenceDate?: Date, startDate?: Date): number {
  return getElapsedDueMonths(referenceDate, startDate) * baseRequiredGhs;
}

/**
 * Formats a due date as "Jan 2026" for display.
 */
export function formatDueMonthLabel(dueDate: Date): string {
  return dueDate.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

/**
 * Converts a due date into the normalized "first of month" key used to
 * match against member_dues_ledgers.due_month (a date column storing
 * the first day of the month).
 */
export function toDueMonthKey(dueDate: Date): string {
  const y = dueDate.getFullYear();
  const m = String(dueDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export type MonthComplianceStatus = 'Paid' | 'Partial' | 'Missing';

export interface MonthCompliance {
  monthKey: string;
  label: string;
  status: MonthComplianceStatus;
  paidGhs: number;
  requiredGhs: number;
}

/**
 * Builds the full month-by-month compliance breakdown for one member,
 * given the amounts they've paid per due_month (as returned from
 * member_dues_ledgers). This is what powers the "which months has this
 * member missed" display — previously impossible since the calculation
 * only ever produced one lump total.
 */
export function buildMonthlyCompliance(
  paidByMonthKey: Record<string, number>,
  baseRequiredGhs: number = BASE_DUES_AMOUNT_GHS,
  referenceDate?: Date,
  startDate?: Date
): MonthCompliance[] {
  return getDueDatesSince(referenceDate, startDate).map((dueDate) => {
    const monthKey = toDueMonthKey(dueDate);
    const paidGhs = paidByMonthKey[monthKey] || 0;
    let status: MonthComplianceStatus = 'Missing';
    if (paidGhs >= baseRequiredGhs) status = 'Paid';
    else if (paidGhs > 0) status = 'Partial';

    return { monthKey, label: formatDueMonthLabel(dueDate), status, paidGhs, requiredGhs: baseRequiredGhs };
  });
}
