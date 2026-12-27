/**
 * Two counts of wrong sign-in tries, next to the one each account has in the database:
 *
 * - Usernames that do not exist. They lock after the same number of tries as real ones, so
 *   "locked" does not tell a stranger that they found a real username.
 * - Browsers that have signed in to an account before. They have their own count, so a stranger
 *   who keeps an account locked (all it takes is the username) cannot keep its owner out.
 *   Such a browser shows a signed cookie, which stops counting when the password changes.
 *
 * Kept in memory: a restart forgets them, which costs nothing but a few extra tries.
 */
import { createHmac, hkdfSync } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.ts';
import { cookieBase, type UserRow } from '../http/session.ts';
import { randomToken, safeEqual, sha256 } from './crypto.ts';

export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

/** Enough for any real day; a robot that makes up names pushes out only the oldest. */
const MOST = 5_000;

export class Tries {
  private kept = new Map<string, { n: number; until: number }>();

  /** Count a try before it is checked. 'locked' means it may not be checked at all; 'last' that it is the last one allowed. */
  take(key: string, now: Date): 'locked' | 'last' | 'counted' {
    const c = this.kept.get(key) ?? { n: 0, until: 0 };
    if (c.until > now.getTime()) return 'locked';
    const last = c.n + 1 >= MAX_ATTEMPTS;
    this.kept.delete(key);
    if (this.kept.size >= MOST) this.kept.delete(this.kept.keys().next().value!);
    this.kept.set(key, last ? { n: 0, until: now.getTime() + LOCK_MINUTES * 60_000 } : { n: c.n + 1, until: 0 });
    return last ? 'last' : 'counted';
  }

  /** The secret was right, but the sign-in is not finished. */
  giveBack(key: string) {
    const c = this.kept.get(key);
    if (c) this.kept.set(key, { n: c.until ? MAX_ATTEMPTS - 1 : Math.max(0, c.n - 1), until: 0 });
  }

  forget(startsWith: string) {
    for (const key of this.kept.keys()) if (key.startsWith(startsWith)) this.kept.delete(key);
  }
}

export const strangers = new Tries();
export const browsers = new Tries();

/** One cookie per person, because colleagues share the clinic's computers. */
const cookieFor = (config: Config, u: UserRow) => `${config.cookieSecure ? '__Host-' : ''}vd_known_${sha256(u.id).slice(0, 12)}`;
const DAYS = 180;

function sign(config: Config, u: UserRow, id: string) {
  const key = Buffer.from(hkdfSync('sha256', config.appKey, '', 'vednan-known-browser-v1', 32));
  return createHmac('sha256', key).update(`${u.id}.${id}.${sha256(u.passwordHash ?? '')}`).digest('base64url');
}

/** The key to count this browser's tries under, if it has signed in to this account since the last password change. */
export function knownBrowser(req: FastifyRequest, config: Config, u: UserRow): string | null {
  const [id, mark] = (req.cookies[cookieFor(config, u)] ?? '').split('.');
  return id && mark && safeEqual(mark, sign(config, u, id)) ? `${u.id}:${id}` : null;
}

export function rememberBrowser(req: FastifyRequest, reply: FastifyReply, config: Config, u: UserRow) {
  const id = knownBrowser(req, config, u)?.split(':')[1] ?? randomToken(16);
  reply.setCookie(cookieFor(config, u), `${id}.${sign(config, u, id)}`, { ...cookieBase(config), maxAge: DAYS * 24 * 3600 });
}
