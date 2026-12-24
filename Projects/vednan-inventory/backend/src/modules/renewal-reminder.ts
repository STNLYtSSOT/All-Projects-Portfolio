/**
 * The email that reminds every administrator to renew the web address, at each of
 * RENEWAL_EMAIL_DAYS before it expires. It stops when the new expiry date is entered.
 */
import { daysUntil, RENEWAL_EMAIL_DAYS, renewalEmailDue, WEB_ADDRESS } from '@vednan/shared';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Config } from '../config.ts';
import { schema as s, type Db } from '../db/client.ts';
import { esc, type Email, type Mailer } from '../lib/mail.ts';
import { todayOf } from '../lib/paging.ts';
import { loadSettings } from './settings-store.ts';

const LAST_SENT_KEY = 'renewalReminderLastSent';

/** Safe to call often and from several servers: the "sent" mark is claimed in the database before sending. */
export async function runRenewalReminder(db: Db, config: Pick<Config, 'digestHour'>, send: Mailer, now = new Date()): Promise<'sent' | 'not_due' | 'nobody'> {
  if (now.getUTCHours() < config.digestHour) return 'not_due';
  const { webAddressExpiresOn: expiresOn, clinicName } = await loadSettings(db);
  const today = todayOf(now);
  const due = renewalEmailDue(expiresOn, today);
  if (due === null) return 'not_due';
  const admins = await db.select({ email: s.users.email }).from(s.users).where(and(eq(s.users.role, 'admin'), eq(s.users.isActive, true), isNotNull(s.users.email)));
  const to = admins.map((a) => a.email!);
  if (!to.length) return 'nobody';

  const mark = `${expiresOn}:${due}`;
  const claimed = await db
    .insert(s.settings)
    .values({ key: LAST_SENT_KEY, value: mark })
    .onConflictDoUpdate({ target: s.settings.key, set: { value: mark, updatedAt: now.toISOString() }, setWhere: sql`${s.settings.value} <> ${JSON.stringify(mark)}::jsonb` })
    .returning({ key: s.settings.key });
  if (!claimed.length) return 'not_due';
  try {
    await send(renewalEmail(clinicName, to, expiresOn, daysUntil(expiresOn, today)));
    return 'sent';
  } catch (err) {
    // Let the next run try again.
    await db.delete(s.settings).where(eq(s.settings.key, LAST_SENT_KEY));
    throw err;
  }
}

function renewalEmail(clinic: string, to: string[], expiresOn: string, left: number): Email {
  const date = new Date(`${expiresOn}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const days = `${left} ${left === 1 ? 'day' : 'days'}`;
  const first = `${WEB_ADDRESS} runs out ${left === 0 ? 'today' : `in ${days}`}. It does not renew by itself. If it runs out, nobody can open the app at this address, and its emails stop too.`;
  const steps = ['Sign in at namecheap.com and open Domain List.', `Renew ${WEB_ADDRESS}, and its Domain Privacy.`, 'In the app, press “I’ve renewed it” and enter the new expiry date.'];
  const early = 'Renewing early loses nothing: the new year is added after the current expiry date.';
  const small = `Every admin gets this email ${RENEWAL_EMAIL_DAYS.slice(0, -1).join(', ')} and ${RENEWAL_EMAIL_DAYS.at(-1)} days before the expiry date. It stops when the new date is entered.`;
  return {
    to,
    subject: `${clinic}: renew the web address, ${left === 0 ? 'last day' : `${days} left`}`,
    text: [`Renew the web address by ${date}`, first, steps.map((t, i) => `${i + 1}. ${t}`).join('\n'), early, small].join('\n\n'),
    html: `<div style="font-family:system-ui,sans-serif;color:#2a2622;max-width:560px">
<p style="font-size:13px;color:#6b625a;margin:0">${esc(clinic)}</p>
<h2 style="margin:4px 0 12px;font-size:20px">Renew the web address by ${esc(date)}</h2>
<p>${esc(first)}</p>
<ol style="padding-left:20px">${steps.map((t) => `<li style="margin:6px 0">${esc(t)}</li>`).join('')}</ol>
<p>${esc(early)}</p>
<p style="font-size:12px;color:#6b625a;margin-top:28px">${esc(small)}</p>
</div>`,
  };
}
