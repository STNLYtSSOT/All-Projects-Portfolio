/**
 * The email every administrator gets when an account is locked after too many wrong tries.
 *
 * At most one per account in ALERT_EVERY_HOURS: a stranger who keeps locking the same account
 * must not fill everyone's inbox or use up the day's emails. Every lock is still in the audit log.
 */
import { eq, sql } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import type { Ctx } from '../http/route.ts';
import type { Email, Mailer } from '../lib/mail.ts';
import { adminEmails, letter, whenText } from './admin-mail.ts';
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
  const to = await adminEmails(db);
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

const lockEmail = (clinic: string, to: string[], u: { name: string; username: string }, lock: Lock): Email =>
  letter({
    clinic,
    to,
    subject: `the account of ${u.name} was locked`,
    heading: 'An account was locked',
    first: `The account of ${u.name} (${u.username}) was locked on ${whenText(lock.at)} after too many wrong tries.`,
    details: [lock.device ? `Device: ${lock.device}` : '', lock.ip ? `Internet address: ${lock.ip}` : ''].filter(Boolean),
    next: [
      `If it was ${u.name}: nothing to do. The account opens again by itself after ${lock.minutes} minutes.`,
      `If it was not ${u.name}: someone may be guessing the password. Nobody got in with those tries. ${u.name} can still sign in on a computer or phone they signed in with before, and should then choose a new password.`,
    ],
    small: `To keep your inbox clear, you get at most one of these emails about the same account every ${ALERT_EVERY_HOURS} hours. Every lock is in the audit log.`,
  });

/** Send it in the background: the person signing in never waits for, or fails because of, an email. */
export function alertLock(ctx: Ctx, userId: string, minutes: number): void {
  sendLockAlert(ctx.db, ctx.mail, { userId, minutes, at: ctx.now, ip: ctx.ip, device: ctx.device }).catch((err: unknown) => ctx.req.log.error({ err }, 'Account lock email failed'));
}
