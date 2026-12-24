/**
 * The clinic's web address is renewed by hand at Namecheap (auto-renew is off, the client's
 * choice), so the app reminds the administrators. It cannot ask Namecheap: it goes by the
 * expiry date an administrator typed in, kept in the clinic settings.
 */
import { daysUntil } from './stock-rules.ts';

export const WEB_ADDRESS = 'vednanmedicalcentre.org';
/** The expiry date Namecheap showed when the address was bought. */
export const WEB_ADDRESS_FIRST_EXPIRY = '2027-12-24';
/** The notice shows on the dashboard from this many days before. */
export const RENEWAL_NOTICE_DAYS = 60;
/** From here it is red and on every page. */
export const RENEWAL_URGENT_DAYS = 14;
/** An email goes to every administrator at each of these many days before. */
export const RENEWAL_EMAIL_DAYS = [60, 30, 14, 7, 3, 1] as const;
/** An address can be paid for at most 10 years ahead. */
const MAX_DAYS_AHEAD = 3_653;

export type RenewalStage = 'none' | 'soon' | 'urgent' | 'expired';

export function renewalStage(expiresOn: string, today: string): RenewalStage {
  const left = daysUntil(expiresOn, today);
  if (left < 0) return 'expired';
  if (left <= RENEWAL_URGENT_DAYS) return 'urgent';
  return left <= RENEWAL_NOTICE_DAYS ? 'soon' : 'none';
}

/** The reminder email that is due: the last of RENEWAL_EMAIL_DAYS reached, so a missed day is caught up with one email. */
export function renewalEmailDue(expiresOn: string, today: string): number | null {
  const left = daysUntil(expiresOn, today);
  if (left < 0) return null;
  return RENEWAL_EMAIL_DAYS.findLast((d) => left <= d) ?? null;
}

/** Why a typed expiry date cannot be right, or null. A slip like 2072 would silence the reminder for years. */
export function expiryDateProblem(date: string, today: string): string | null {
  const left = daysUntil(date, today);
  if (left < 0) return 'This date has already passed';
  if (left > MAX_DAYS_AHEAD) return 'This is more than 10 years away. Check the year';
  return null;
}
