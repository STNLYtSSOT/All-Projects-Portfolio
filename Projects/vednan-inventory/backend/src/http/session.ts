/**
 * Sessions and devices. On the real servers each cookie name starts with __Host-.
 *
 * - vd_session: random token in an httpOnly cookie; only its SHA-256 is stored.
 *   A session ends after the clinic's idle time (settings) or SESSION_MAX_HOURS,
 *   whichever comes first, or when it is signed out, the user is disabled, or
 *   their secret is reset.
 * - vd_device: a long-lived random id for this browser. PIN sign-in only works
 *   on a browser an administrator has approved for that person.
 */
import { PASSWORD_ROLES, type Session } from '@vednan/shared';
import { and, eq, isNull, ne } from 'drizzle-orm';
import '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.ts';
import { schema as s, type Db } from '../db/client.ts';
import { randomToken, sha256 } from '../lib/crypto.ts';
import { loadSettings } from '../modules/settings-store.ts';

/**
 * The __Host- in front makes the browser refuse a cookie of this name from any other address,
 * so not even another site under the clinic's own domain can put its own session in someone's
 * browser. Browsers only take it over HTTPS, so not on a developer's computer.
 */
const cookieName = (name: string) => (config: Config) => (config.cookieSecure ? `__Host-${name}` : name);
export const sessionCookie = cookieName('vd_session');
export const deviceCookie = cookieName('vd_device');
/** Write last_seen_at at most once a minute per session. */
const TOUCH_EVERY_MS = 60_000;

export type UserRow = typeof s.users.$inferSelect;
export type SetupStep = Session['setupNeeded'][number];

export interface Auth {
  user: UserRow;
  sessionId: string;
  deviceId: string | null;
  deviceApproved: boolean;
  idleExpiresAt: Date;
  idleMinutes: number;
  setupNeeded: SetupStep[];
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: Auth | null;
  }
}

export function setupNeeded(u: UserRow): SetupStep[] {
  const steps: SetupStep[] = [];
  if (u.mustChangeSecret) steps.push('change_secret');
  if (PASSWORD_ROLES.includes(u.role) && !u.totpSecretEnc) steps.push('mfa');
  return steps;
}

export const cookieBase = (config: Config) => ({ httpOnly: true, secure: config.cookieSecure, sameSite: 'lax' as const, path: '/' });

/** The browser's device id, creating one (and setting the cookie) if it has none. */
export function deviceToken(req: FastifyRequest, reply: FastifyReply, config: Config): string {
  const existing = req.cookies[deviceCookie(config)];
  if (existing && /^[A-Za-z0-9_-]{30,64}$/.test(existing)) return existing;
  const token = randomToken();
  reply.setCookie(deviceCookie(config), token, { ...cookieBase(config), maxAge: 400 * 24 * 3600 });
  return token;
}

export async function findApprovedDevice(db: Db, userId: string, token: string | undefined) {
  if (!token) return null;
  const [d] = await db
    .select()
    .from(s.devices)
    .where(and(eq(s.devices.userId, userId), eq(s.devices.deviceHash, sha256(token))))
    .limit(1);
  return d ?? null;
}

export async function startSession(
  ctx: { db: Db; config: Config; req: FastifyRequest; reply: FastifyReply; now: Date },
  user: UserRow,
  deviceId: string | null,
) {
  const token = randomToken();
  const expiresAt = new Date(ctx.now.getTime() + ctx.config.sessionMaxHours * 3600_000);
  const [row] = await ctx.db
    .insert(s.sessions)
    .values({
      userId: user.id,
      tokenHash: sha256(token),
      deviceId,
      ip: ctx.req.ip,
      userAgent: ctx.req.headers['user-agent']?.slice(0, 300) ?? null,
      expiresAt: expiresAt.toISOString(),
      lastSeenAt: ctx.now.toISOString(),
    })
    .returning({ id: s.sessions.id });
  ctx.reply.setCookie(sessionCookie(ctx.config), token, { ...cookieBase(ctx.config), maxAge: ctx.config.sessionMaxHours * 3600 });
  return row!.id;
}

export function clearSessionCookie(reply: FastifyReply, config: Config) {
  reply.clearCookie(sessionCookie(config), cookieBase(config));
}

/** End every open session of a user (disable, secret reset, PIN change), optionally keeping the current one. */
export async function revokeUserSessions(db: Db, userId: string, now: Date, keepSessionId?: string) {
  await db
    .update(s.sessions)
    .set({ revokedAt: now.toISOString() })
    .where(and(eq(s.sessions.userId, userId), isNull(s.sessions.revokedAt), keepSessionId ? ne(s.sessions.id, keepSessionId) : undefined));
}

export function sessionView(auth: Auth): Session {
  return { user: userView(auth.user), idleExpiresAt: auth.idleExpiresAt.toISOString(), idleMinutes: auth.idleMinutes, deviceApproved: auth.deviceApproved, setupNeeded: auth.setupNeeded };
}

/** The user as the API sends it: never a hash or secret. */
export function userView(u: UserRow) {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    greetingName: u.greetingName,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    mfaEnabled: !!u.totpSecretEnc,
    mustChangeSecret: u.mustChangeSecret,
    lastLoginAt: u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : null,
    lockedUntil: u.lockedUntil ? new Date(u.lockedUntil).toISOString() : null,
    createdAt: new Date(u.createdAt).toISOString(),
    updatedAt: new Date(u.updatedAt).toISOString(),
    createdBy: u.createdBy,
  };
}

/** Reads the session cookie on every request and attaches req.auth (or null). */
export function sessionPlugin(app: FastifyInstance, deps: { db: Db; config: Config; liveSessions: Set<string> }) {
  const { liveSessions } = deps;
  app.decorateRequest('auth', null);
  app.addHook('preHandler', async (req, reply) => {
    req.auth = null;
    const token = req.cookies[sessionCookie(deps.config)];
    if (!token) return;
    const tokenHash = sha256(token);
    const [row] = await deps.db
      .select({ session: s.sessions, user: s.users })
      .from(s.sessions)
      .innerJoin(s.users, eq(s.users.id, s.sessions.userId))
      .where(and(eq(s.sessions.tokenHash, tokenHash), isNull(s.sessions.revokedAt)))
      .limit(1);
    const now = new Date();
    if (!row) {
      liveSessions.delete(tokenHash);
      return clearSessionCookie(reply, deps.config);
    }
    const settings = await loadSettings(deps.db);
    const idleMs = settings.sessionIdleMinutes * 60_000;
    const lastSeen = new Date(row.session.lastSeenAt).getTime();
    const expired = new Date(row.session.expiresAt).getTime() <= now.getTime() || lastSeen + idleMs <= now.getTime() || !row.user.isActive;
    if (expired) {
      liveSessions.delete(tokenHash);
      await deps.db.update(s.sessions).set({ revokedAt: now.toISOString() }).where(eq(s.sessions.id, row.session.id));
      return clearSessionCookie(reply, deps.config);
    }
    // Sessions that simply stop being used are never seen again, so start over now and then.
    if (liveSessions.size > 5000) liveSessions.clear();
    liveSessions.add(tokenHash);
    if (now.getTime() - lastSeen > TOUCH_EVERY_MS) await deps.db.update(s.sessions).set({ lastSeenAt: now.toISOString() }).where(eq(s.sessions.id, row.session.id));
    const device = await findApprovedDevice(deps.db, row.user.id, req.cookies[deviceCookie(deps.config)]);
    req.auth = {
      user: row.user,
      sessionId: row.session.id,
      deviceId: row.session.deviceId,
      deviceApproved: !!device?.approvedAt && !device.revokedAt,
      idleExpiresAt: new Date(Math.min(now.getTime() + idleMs, new Date(row.session.expiresAt).getTime())),
      idleMinutes: settings.sessionIdleMinutes,
      setupNeeded: setupNeeded(row.user),
    };
  });
}
