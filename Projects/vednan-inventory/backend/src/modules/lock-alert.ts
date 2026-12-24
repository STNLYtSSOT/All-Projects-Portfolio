/**
 * The email every administrator gets when an account is locked after too many wrong tries.
 *
 * At most one per account in ALERT_EVERY_HOURS: a stranger who keeps locking the same account
 * must not fill everyone's inbox or use up the day's emails. Every lock is still in the audit log.
 */
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import type { Ctx } from '../http/route.ts';
import { esc, type Email, type Mailer } from '../lib/mail.ts';
import { loadSettings } from './settings-store.ts';

export const ALERT_EVERY_HOURS = 6;

export interface Lock {
  userId: string;
  minutes: number;
  at: Date;
  ip: string | null;
  device: string | null;
}

/** Returns what happened, for the tests and the log. Safe with several servers: the mark is claimed before sending. */
export async function sendLockAlert(db: Db, send: Mailer, lock: Lock): Promise<'sent' | 'recently_sent' | 'nobody'> {
  const [u] = await db.select({ name: s.users.name, username: s.users.username, isActive: s.users.isActive }).from(s.users).where(eq(s.users.id, lock.userId));
  if (!u?.isActive) return 'nobody';
  const admins = await db.select({ email: s.users.email }).from(s.users).where(and(eq(s.users.role, 'admin'), eq(s.users.isActive, true), isNotNull(s.users.email)));
  const to = admins.map((a) => a.email!);
  if (!to.length) return 'nobody';

  const key = `lockAlert:${lock.userId}`;
  const at = lock.at.toISOString();
  const cutoff = new Date(lock.at.getTime() - ALERT_EVERY_HOURS * 3_600_000).toISOString();
  const claimed = await db
    .insert(s.settings)
    .values({ key, value: at })
    .onConflictDoUpdate({ target: s.settings.key, set: { value: at, updatedAt: at }, setWhere: sql`(${s.settings.value} #>> '{}')::timestamptz <= ${cutoff}::timestamptz` })
    .returning({ key: s.settings.key });
  if (!claimed.length) return 'recently_sent';
  try {
    await send(lockEmail((await loadSettings(db)).clinicName, to, u, lock));
    return 'sent';
  } catch (err) {
    // Not delivered, so the next lock may try again.
    await db.delete(s.settings).where(eq(s.settings.key, key));
    throw err;
  }
}

function lockEmail(clinic: string, to: string[], u: { name: string; username: string }, lock: Lock): Email {
  // Ghana time is UTC.
  const when = `${lock.at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} at ${lock.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}`;
  const first = `The account of ${u.name} (${u.username}) was locked on ${when} after too many wrong tries.`;
  const details = [lock.device ? `Device: ${lock.device}` : '', lock.ip ? `Internet address: ${lock.ip}` : ''].filter(Boolean);
  const next = [
    `If it was ${u.name}: nothing to do. The account opens again by itself after ${lock.minutes} minutes.`,
    `If it was not ${u.name}: someone may be guessing the password. Nobody got in with those tries, but ${u.name} should choose a new password after signing in.`,
  ];
  const small = `To keep your inbox clear, you get at most one of these emails about the same account every ${ALERT_EVERY_HOURS} hours. Every lock is in the audit log.`;
  return {
    to,
    subject: `${clinic}: the account of ${u.name} was locked`,
    text: [first, details.join('\n'), ...next, small].filter(Boolean).join('\n\n'),
    html: `<div style="font-family:system-ui,sans-serif;color:#2a2622;max-width:560px">
<p style="font-size:13px;color:#6b625a;margin:0">${esc(clinic)}</p>
<h2 style="margin:4px 0 12px;font-size:20px">An account was locked</h2>
<p>${esc(first)}</p>
${details.length ? `<p>${details.map(esc).join('<br>')}</p>` : ''}
${next.map((n) => `<p>${esc(n)}</p>`).join('\n')}
<p style="font-size:12px;color:#6b625a;margin-top:28px">${esc(small)}</p>
</div>`,
  };
}

/** Send it in the background: the person signing in never waits for, or fails because of, an email. */
export function alertLock(ctx: Ctx, userId: string, minutes: number): void {
  sendLockAlert(ctx.db, ctx.mail, { userId, minutes, at: ctx.now, ip: ctx.ip, device: ctx.device }).catch((err: unknown) => ctx.req.log.error({ err }, 'Account lock email failed'));
}
