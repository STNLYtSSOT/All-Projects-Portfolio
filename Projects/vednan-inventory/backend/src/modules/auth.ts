/**
 * Sign-in, sign-out, changing your own PIN or password, and authenticator setup.
 *
 * Rules (from the plan's security section):
 * - Admin and Manager: password, then a 6-digit authenticator code (or a one-time recovery code).
 * - Storekeeper, Accounts, Viewer: 6-digit PIN, only on a browser an admin approved for them.
 * - 5 wrong tries lock the account for 15 minutes, on the sign-in page and when changing a
 *   PIN or password. A try is counted before it is checked, so many sent at the same moment
 *   cannot outrun the lock. Every attempt is audited, and a lock is emailed to the administrators.
 *   Browsers the person used before, and made-up usernames, are counted apart (lib/tries.ts).
 * - Sign-in first passes the bot check, when it is switched on (lib/bot-check.ts).
 * - Wrong username, wrong secret and wrong method all get the same answer.
 */
import { holdsUsername, PASSWORD_ROLES } from '@vednan/shared';
import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { schema as s } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import {
  clearSessionCookie,
  deviceToken,
  findApprovedDevice,
  revokeUserSessions,
  sessionView,
  setupNeeded,
  startSession,
  type UserRow,
} from '../http/session.ts';
import { burnTime, decrypt, encrypt, hashSecret, recoveryCode, sha256, verifySecret } from '../lib/crypto.ts';
import { requireHuman } from '../lib/bot-check.ts';
import { AppError, invalidState, notFound } from '../lib/errors.ts';
import { newTotpSecret, otpauthUrl, verifyTotp } from '../lib/totp.ts';
import { browsers, knownBrowser, LOCK_MINUTES, MAX_ATTEMPTS, rememberBrowser, strangers } from '../lib/tries.ts';
import { loadSettings } from './settings-store.ts';
import { audit } from './audit.ts';
import { alertLock } from './lock-alert.ts';

const wrong = () => new AppError('INVALID_CREDENTIALS', 401, 'Wrong username or secret');
const iso = (d: Date) => d.toISOString();

const alreadySetUp = () => invalidState('Two-step sign-in is already set up. Ask another administrator to reset it if you changed phones.');
const lockedOut = () => new AppError('ACCOUNT_LOCKED', 423, `Too many wrong tries. Try again in ${LOCK_MINUTES} minutes or ask an administrator to unlock you.`);

/** One try, already counted. `lockedUntil` is set when it was the last one allowed. */
interface Try {
  userId: string;
  username: string;
  lockedUntil: string | null;
  /** Counted for this browser instead of for the account. */
  browser: string | null;
}

/** A browser this person used before has its own count, so nobody else can lock them out of it. */
async function countSignIn(ctx: Ctx, u: UserRow): Promise<Try> {
  const browser = knownBrowser(ctx.req, ctx.config, u);
  if (!browser) return countTry(ctx, u);
  const counted = browsers.take(browser, ctx.now);
  if (counted === 'locked') throw lockedOut();
  return { userId: u.id, username: u.username, lockedUntil: counted === 'last' ? iso(new Date(ctx.now.getTime() + LOCK_MINUTES * 60_000)) : null, browser };
}

/** Count a try before checking it; the last allowed one locks the account until it proves right. */
async function countTry(ctx: Ctx, u: UserRow): Promise<Try> {
  const until = iso(new Date(ctx.now.getTime() + LOCK_MINUTES * 60_000));
  const last = sql`${s.users.failedAttempts} + 1 >= ${MAX_ATTEMPTS}`;
  const [row] = await ctx.db
    .update(s.users)
    .set({
      failedAttempts: sql`CASE WHEN ${last} THEN 0 ELSE ${s.users.failedAttempts} + 1 END`,
      lockedUntil: sql`CASE WHEN ${last} THEN ${until}::timestamptz ELSE NULL END`,
    })
    .where(and(eq(s.users.id, u.id), or(isNull(s.users.lockedUntil), lte(s.users.lockedUntil, iso(ctx.now)))))
    .returning({ lockedUntil: s.users.lockedUntil });
  if (!row) throw lockedOut();
  return { userId: u.id, username: u.username, lockedUntil: row.lockedUntil, browser: null };
}

/** The secret was right but the sign-in is not finished (code or device still needed): give the try back. */
async function returnTry(ctx: Ctx, t: Try) {
  if (t.browser) return browsers.giveBack(t.browser);
  await ctx.db
    .update(s.users)
    .set(t.lockedUntil ? { failedAttempts: MAX_ATTEMPTS - 1, lockedUntil: null } : { failedAttempts: sql`greatest(${s.users.failedAttempts} - 1, 0)` })
    .where(and(eq(s.users.id, t.userId), t.lockedUntil ? eq(s.users.lockedUntil, t.lockedUntil) : undefined));
}

async function auditFailure(ctx: Ctx, t: Try) {
  await audit(ctx, 'sign_in_failed', 'session', null, null, { username: t.username }, t.userId);
  if (!t.lockedUntil) return;
  await audit(ctx, 'lockout', 'user', t.userId, null, { minutes: LOCK_MINUTES }, t.userId);
  alertLock(ctx, t.userId, LOCK_MINUTES);
}

/** Checking the current PIN or password of someone signed in: same limit, and the lock ends their sessions. */
async function checkCurrent(ctx: Ctx, stored: string | null, secret: string, wrongSecret: AppError) {
  const u = ctx.auth!.user;
  const t = await countSignIn(ctx, u);
  if (await verifySecret(stored, secret)) return;
  await auditFailure(ctx, t);
  if (t.lockedUntil) {
    await revokeUserSessions(ctx.db, u.id, ctx.now);
    clearSessionCookie(ctx.reply, ctx.config);
    throw lockedOut();
  }
  throw wrongSecret;
}

/** Each code works once: the row is locked while it is checked and marked as used. */
async function checkSecondFactor(ctx: Ctx, userId: string, totp?: string, recovery?: string): Promise<boolean> {
  return ctx.db.transaction(async (tx) => {
    const [u] = await tx.select().from(s.users).where(eq(s.users.id, userId)).for('update');
    if (!u) throw notFound('User');
    if (!u.totpSecretEnc) return true;
    if (totp) {
      const step = verifyTotp(decrypt(ctx.config.appKey, u.totpSecretEnc), totp, ctx.now.getTime(), u.totpLastStep ?? -1);
      if (step === null) return false;
      await tx.update(s.users).set({ totpLastStep: step }).where(eq(s.users.id, u.id));
      return true;
    }
    const code = recovery!.toUpperCase();
    for (const h of u.recoveryCodeHashes) {
      if (!(await verifySecret(h, code))) continue;
      const left = u.recoveryCodeHashes.filter((x) => x !== h);
      await tx.update(s.users).set({ recoveryCodeHashes: left }).where(eq(s.users.id, u.id));
      await audit({ ...ctx, db: tx }, 'update', 'user', u.id, null, { recoveryCodeUsed: true, recoveryCodesLeft: left.length }, u.id);
      return true;
    }
    return false;
  });
}

const signIn: NonNullable<Handlers['login']> = async ({ body, ctx }) => {
  await requireHuman(ctx.config, body.botToken, ctx.req.log);
  const [u] = await ctx.db.select().from(s.users).where(eq(s.users.username, body.username)).limit(1);
  const secret = body.method === 'pin' ? body.pin : body.password;
  if (!u) {
    if (strangers.take(body.username, ctx.now) === 'locked') throw lockedOut();
    await burnTime(secret);
    throw wrong();
  }
  const attempt = await countSignIn(ctx, u);
  const usesPassword = PASSWORD_ROLES.includes(u.role);
  const ok = body.method === 'pin' ? !usesPassword && (await verifySecret(u.pinHash, body.pin)) : usesPassword && (await verifySecret(u.passwordHash, body.password));
  if (!ok) {
    await auditFailure(ctx, attempt);
    throw wrong();
  }
  // Said only to someone who knows the secret, so a stranger cannot learn who works here.
  if (!u.isActive) {
    await returnTry(ctx, attempt);
    throw new AppError('ACCOUNT_DISABLED', 403, 'Your access has been removed. Ask an administrator.');
  }

  const token = deviceToken(ctx.req, ctx.reply, ctx.config);
  let deviceId: string | null = null;
  if (body.method === 'password') {
    if (u.totpSecretEnc && !body.totp && !body.recoveryCode) {
      await returnTry(ctx, attempt);
      throw new AppError('MFA_REQUIRED', 401, 'Enter the code from your authenticator app');
    }
    if (!(await checkSecondFactor(ctx, u.id, body.totp, body.recoveryCode))) {
      await auditFailure(ctx, attempt);
      throw new AppError('INVALID_CREDENTIALS', 401, 'That code is not right. Codes change every 30 seconds.', { totp: ['Wrong code'] });
    }
  } else {
    // PIN sign-in: only on a browser an administrator approved for this person.
    const device = await findApprovedDevice(ctx.db, u.id, token);
    if (!device) {
      await ctx.db.insert(s.devices).values({ userId: u.id, name: ctx.device ?? 'Unknown device', deviceHash: sha256(token), lastSeenAt: iso(ctx.now), note: `Asked from ${ctx.ip ?? 'unknown address'}` });
      await audit(ctx, 'create', 'device', null, null, { name: ctx.device, requestedFor: u.username }, u.id);
    }
    if (!device?.approvedAt || device.revokedAt) {
      await returnTry(ctx, attempt);
      throw new AppError('DEVICE_NOT_APPROVED', 403, 'This device is not approved for PIN sign-in yet. Ask an administrator.');
    }
    deviceId = device.id;
    await ctx.db.update(s.devices).set({ lastSeenAt: iso(ctx.now) }).where(eq(s.devices.id, device.id));
  }

  // From a known browser the account's own count stays as it is: those were someone else's tries.
  if (attempt.browser) browsers.forget(attempt.browser);
  const [fresh] = await ctx.db
    .update(s.users)
    .set({ ...(attempt.browser ? {} : { failedAttempts: 0, lockedUntil: null }), lastLoginAt: iso(ctx.now) })
    .where(eq(s.users.id, u.id))
    .returning();
  if (usesPassword) rememberBrowser(ctx.req, ctx.reply, ctx.config, fresh!);
  const sessionId = await startSession(ctx, fresh!, deviceId);
  await audit(ctx, 'sign_in', 'session', sessionId, null, { method: body.method }, u.id);
  const settings = await loadSettings(ctx.db);
  return sessionView({
    user: fresh!,
    sessionId,
    deviceId,
    deviceApproved: body.method === 'pin',
    idleExpiresAt: new Date(ctx.now.getTime() + settings.sessionIdleMinutes * 60_000),
    idleMinutes: settings.sessionIdleMinutes,
    setupNeeded: setupNeeded(fresh!),
  });
};

export const authHandlers: Handlers = {
  login: async (asked) => {
    const answerAt = performance.now() + asked.ctx.config.signInRefusalMs;
    try {
      return await signIn(asked);
    } catch (err) {
      // Not for "now the code", which only comes after the right password.
      if (!(err instanceof AppError && err.code === 'MFA_REQUIRED')) await new Promise((r) => setTimeout(r, answerAt - performance.now()));
      throw err;
    }
  },

  logout: async ({ ctx }) => {
    const a = ctx.auth!;
    await ctx.db.update(s.sessions).set({ revokedAt: iso(ctx.now) }).where(eq(s.sessions.id, a.sessionId));
    await audit(ctx, 'sign_out', 'session', a.sessionId, null, null);
    clearSessionCookie(ctx.reply, ctx.config);
    return { ok: true as const };
  },

  me: async ({ ctx }) => sessionView(ctx.auth!),

  changePin: async ({ body, ctx }) => {
    const u = ctx.auth!.user;
    if (PASSWORD_ROLES.includes(u.role)) throw invalidState('Your account signs in with a password');
    await checkCurrent(ctx, u.pinHash, body.currentPin, new AppError('INVALID_CREDENTIALS', 400, 'Your current PIN is wrong', { currentPin: ['Wrong PIN'] }));
    await ctx.db.update(s.users).set({ pinHash: await hashSecret(body.newPin), mustChangeSecret: false, failedAttempts: 0, lockedUntil: null }).where(eq(s.users.id, u.id));
    await revokeUserSessions(ctx.db, u.id, ctx.now, ctx.auth!.sessionId);
    await audit(ctx, 'update', 'user', u.id, null, { pinChanged: true });
    return { ok: true as const };
  },

  changePassword: async ({ body, ctx }) => {
    const u = ctx.auth!.user;
    if (!PASSWORD_ROLES.includes(u.role)) throw invalidState('Your account signs in with a PIN');
    if (body.newPassword === body.currentPassword) throw new AppError('VALIDATION_FAILED', 400, 'Choose a new password', { newPassword: ['Must differ from the current one'] });
    if (holdsUsername(body.newPassword, u.username))
      throw new AppError('VALIDATION_FAILED', 400, 'Do not use your username in the password', { newPassword: ['Contains your username'] });
    await checkCurrent(ctx, u.passwordHash, body.currentPassword, new AppError('INVALID_CREDENTIALS', 400, 'Your old password is wrong', { currentPassword: ['This is not your old password'] }));
    const [changed] = await ctx.db.update(s.users).set({ passwordHash: await hashSecret(body.newPassword), mustChangeSecret: false, failedAttempts: 0, lockedUntil: null }).where(eq(s.users.id, u.id)).returning();
    rememberBrowser(ctx.req, ctx.reply, ctx.config, changed!);
    await revokeUserSessions(ctx.db, u.id, ctx.now, ctx.auth!.sessionId);
    await audit(ctx, 'update', 'user', u.id, null, { passwordChanged: true });
    return { ok: true as const };
  },

  startMfaSetup: async ({ ctx }) => {
    const u = ctx.auth!.user;
    if (!PASSWORD_ROLES.includes(u.role)) throw invalidState('Only Admin and Manager accounts use an authenticator app');
    // Once 2FA is on, changing it needs an administrator reset, so a stolen session cannot swap the phone.
    if (u.totpSecretEnc) throw alreadySetUp();
    const secret = newTotpSecret();
    const [started] = await ctx.db
      .update(s.users)
      .set({ totpPendingEnc: encrypt(ctx.config.appKey, secret) })
      .where(and(eq(s.users.id, u.id), isNull(s.users.totpSecretEnc)))
      .returning({ id: s.users.id });
    if (!started) throw alreadySetUp();
    return { secret, otpauthUrl: otpauthUrl(secret, u.username) };
  },

  confirmMfaSetup: async ({ body, ctx }) => {
    const u = ctx.auth!.user;
    if (!u.totpPendingEnc) throw invalidState('Start the authenticator setup first');
    const secret = decrypt(ctx.config.appKey, u.totpPendingEnc);
    const step = verifyTotp(secret, body.code, ctx.now.getTime());
    if (step === null) throw new AppError('VALIDATION_FAILED', 400, 'That code is not right', { code: ['Wrong code. Check the time on your phone and try the newest code.'] });
    const codes = Array.from({ length: 10 }, recoveryCode);
    const hashes = await Promise.all(codes.map((c) => hashSecret(c)));
    // Only the first of two confirmations counts. Otherwise a double click would show recovery
    // codes that the second one had already replaced.
    const [confirmed] = await ctx.db
      .update(s.users)
      .set({ totpSecretEnc: u.totpPendingEnc, totpPendingEnc: null, totpLastStep: step, recoveryCodeHashes: hashes })
      .where(and(eq(s.users.id, u.id), isNull(s.users.totpSecretEnc), eq(s.users.totpPendingEnc, u.totpPendingEnc)))
      .returning({ id: s.users.id });
    if (!confirmed) throw invalidState('This was already confirmed, or the setup was started again. Reload the page.');
    await audit(ctx, 'update', 'user', u.id, null, { mfaEnabled: true });
    return { recoveryCodes: codes };
  },
};
