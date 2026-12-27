/**
 * Staff accounts and the devices allowed to use PIN sign-in (Admin only).
 * New accounts and resets get a password typed by the administrator, or a one-time PIN,
 * and must choose their own at the next sign-in. Removing access keeps history; nothing
 * is deleted.
 */
import { holdsUsername, PASSWORD_ROLES, type Role } from '@vednan/shared';
import { and, asc, count, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { revokeUserSessions, userView, type UserRow } from '../http/session.ts';
import { hashSecret, randomToken, tempPin } from '../lib/crypto.ts';
import { AppError, conflict, forbidden, invalidState, notFound } from '../lib/errors.ts';
import { like } from '../lib/paging.ts';
import { browsers } from '../lib/tries.ts';
import { alertAccount } from './account-alert.ts';
import { audit } from './audit.ts';
import { forgetPhones } from './phone-alerts.ts';

const iso = (d: Date) => d.toISOString();
const usesPassword = (r: Role) => PASSWORD_ROLES.includes(r);

async function getUser(ctx: Ctx, id: string): Promise<UserRow> {
  const [u] = await ctx.db.select().from(s.users).where(eq(s.users.id, id)).limit(1);
  if (!u) throw notFound('User');
  return u;
}

/**
 * The ids of everyone who runs the app now. Their rows stay locked until the change is done, so
 * two administrators taking away each other's access at the same moment cannot both succeed.
 */
async function lockAdmins(tx: Pick<Db, 'select'>, me: string) {
  const admins = await tx.select({ id: s.users.id }).from(s.users).where(and(eq(s.users.role, 'admin'), eq(s.users.isActive, true))).orderBy(asc(s.users.id)).for('update');
  if (!admins.some((a) => a.id === me)) throw forbidden('Your own access was removed');
  return admins.map((a) => a.id);
}

/** The first or reset secret for the account's sign-in method: the password typed for them, or a one-time PIN. */
async function newSecret(role: Role, username: string, password: string | undefined) {
  if (usesPassword(role)) {
    if (!password) throw new AppError('VALIDATION_FAILED', 400, 'Type a password for them', { password: ['Type a password'] });
    if (holdsUsername(password, username)) throw new AppError('VALIDATION_FAILED', 400, 'Do not use their username in the password', { password: ['Contains their username'] });
    return { set: { passwordHash: await hashSecret(password) }, temporaryPin: null };
  }
  const temporaryPin = tempPin();
  return { set: { pinHash: await hashSecret(temporaryPin) }, temporaryPin };
}

function uniqueViolation(err: unknown): string | null {
  const e = (err as { cause?: { code?: string; constraint?: string }; code?: string; constraint?: string }) ?? {};
  const code = e.cause?.code ?? e.code;
  return code === '23505' ? (e.cause?.constraint ?? e.constraint ?? 'unique') : null;
}

function deviceView(d: typeof s.devices.$inferSelect, userName: string) {
  return {
    id: d.id,
    userId: d.userId,
    userName,
    name: d.name,
    approved: !!d.approvedAt && !d.revokedAt,
    approvedBy: d.approvedBy,
    lastSeenAt: d.lastSeenAt ? iso(new Date(d.lastSeenAt)) : null,
    revokedAt: d.revokedAt ? iso(new Date(d.revokedAt)) : null,
    note: d.note,
    createdAt: iso(new Date(d.createdAt)),
  };
}

export const userHandlers: Handlers = {
  listUsers: async ({ query, ctx }) => {
    const where: (SQL | undefined)[] = [
      query.role ? eq(s.users.role, query.role) : undefined,
      query.active ? eq(s.users.isActive, query.active === 'true') : undefined,
      query.q ? or(ilike(s.users.name, like(query.q)), ilike(s.users.username, like(query.q))) : undefined,
    ];
    const cond = and(...where);
    const [{ total } = { total: 0 }] = await ctx.db.select({ total: count() }).from(s.users).where(cond);
    const order = query.sort === '-lastLoginAt' ? desc(s.users.lastLoginAt) : query.sort === 'role' ? asc(s.users.role) : asc(s.users.name);
    const rows = await ctx.db
      .select()
      .from(s.users)
      .where(cond)
      .orderBy(order, asc(s.users.id))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
    return { data: rows.map(userView), page: query.page, limit: query.limit, total };
  },

  createUser: async ({ body, ctx }) => {
    const secret = await newSecret(body.role, body.username, body.password);
    let u: UserRow | undefined;
    try {
      [u] = await ctx.db
        .insert(s.users)
        .values({ name: body.name, username: body.username, email: body.email ?? null, role: body.role, mustChangeSecret: true, createdBy: ctx.auth!.user.id, ...secret.set })
        .returning();
    } catch (err) {
      const c = uniqueViolation(err);
      if (c?.includes('username')) throw conflict('That username is taken', { username: ['Already in use'] });
      if (c?.includes('email')) throw conflict('That email is already used by another account', { email: ['Already in use'] });
      throw err;
    }
    await audit(ctx, 'create', 'user', u!.id, null, userView(u!));
    alertAccount(ctx, { person: u!, did: `added an account for ${u!.name} (${u!.username})` });
    return { user: userView(u!), temporaryPin: secret.temporaryPin };
  },

  updateUser: async ({ params, body, ctx }) => {
    const u = await getUser(ctx, params.id);
    const me = ctx.auth!.user;
    const roleChange = body.role !== undefined && body.role !== u.role;
    if (roleChange && u.id === me.id) throw invalidState('You cannot change your own role');
    const nextRole = body.role ?? u.role;
    const nextEmail = body.email === undefined ? u.email : body.email;
    if (usesPassword(nextRole) && !nextEmail) throw conflict('Admins and managers need an email', { email: ['Needed for sign-in alerts and 2FA setup'] });

    const patch: Partial<typeof s.users.$inferInsert> = { name: body.name, greetingName: body.greetingName, email: body.email, role: body.role, updatedAt: iso(ctx.now) };
    if (roleChange && usesPassword(nextRole) !== usesPassword(u.role)) {
      // Switching between PIN and password sign-in: the old secret stops working. A random
      // unusable secret is set until an administrator issues a one-time one with "New PIN/password".
      const unusable = await hashSecret(randomToken());
      Object.assign(
        patch,
        usesPassword(nextRole)
          ? { passwordHash: unusable, pinHash: null, mustChangeSecret: true }
          : { pinHash: unusable, passwordHash: null, totpSecretEnc: null, totpPendingEnc: null, recoveryCodeHashes: [], mustChangeSecret: true },
      );
    }
    let next: UserRow;
    try {
      next = await ctx.db.transaction(async (tx) => {
        if (roleChange && u.role === 'admin') {
          const admins = await lockAdmins(tx, me.id);
          if (admins.every((id) => id === u.id)) throw invalidState('Keep at least one active administrator');
        }
        // Only if nobody changed their role in the meantime: what is above was worked out from it.
        const [row] = await tx.update(s.users).set(patch).where(and(eq(s.users.id, u.id), eq(s.users.role, u.role))).returning();
        if (!row) throw invalidState('Someone else has just changed this account. Reload the page and try again.');
        if (roleChange) await revokeUserSessions(tx, u.id, ctx.now);
        await audit({ ...ctx, db: tx }, roleChange ? 'role_change' : 'update', 'user', u.id, userView(u), userView(row));
        return row;
      });
    } catch (err) {
      if (uniqueViolation(err)?.includes('email')) throw conflict('That email is already used by another account', { email: ['Already in use'] });
      throw err;
    }
    if (roleChange) alertAccount(ctx, { person: u, did: `changed what ${u.name} (${u.username}) may do in the app` });
    if (next.email !== u.email) alertAccount(ctx, { person: u, did: `changed the email address of ${u.name} (${u.username}) to ${next.email ?? 'none'}`, alsoTo: u.isActive ? u.email : null });
    return userView(next);
  },

  disableUser: async ({ params, body, ctx }) => {
    const u = await getUser(ctx, params.id);
    const me = ctx.auth!.user.id;
    if (u.id === me) throw invalidState('You cannot remove your own access');
    const next = await ctx.db.transaction(async (tx) => {
      // At least this administrator is left, because nobody can remove their own access.
      await lockAdmins(tx, me);
      const [row] = await tx.update(s.users).set({ isActive: false, updatedAt: iso(ctx.now) }).where(and(eq(s.users.id, u.id), eq(s.users.isActive, true))).returning();
      if (!row) throw invalidState('Their access was already removed');
      await revokeUserSessions(tx, u.id, ctx.now);
      await forgetPhones(tx, u.id);
      await audit({ ...ctx, db: tx }, 'disable', 'user', u.id, { isActive: true }, { isActive: false, reason: body.reason });
      return row;
    });
    alertAccount(ctx, { person: u, did: `removed the access of ${u.name} (${u.username})` });
    return userView(next);
  },

  enableUser: async ({ params, ctx }) => {
    const u = await getUser(ctx, params.id);
    const [next] = await ctx.db.update(s.users).set({ isActive: true, failedAttempts: 0, lockedUntil: null, updatedAt: iso(ctx.now) }).where(eq(s.users.id, u.id)).returning();
    await audit(ctx, 'enable', 'user', u.id, { isActive: u.isActive }, { isActive: true });
    browsers.forget(u.id);
    if (!u.isActive) alertAccount(ctx, { person: u, did: `gave ${u.name} (${u.username}) their access back` });
    return userView(next!);
  },

  resetUserSecret: async ({ params, body, ctx }) => {
    const u = await getUser(ctx, params.id);
    if (u.id === ctx.auth!.user.id) throw forbidden('Change your own password from your account menu');
    const secret = await newSecret(u.role, u.username, body.password);
    // Someone who lost their phone sets up the authenticator again, after choosing a password.
    // Otherwise the phone code still protects the account while others know its password.
    const newPhone = usesPassword(u.role) && body.newPhone === true;
    const mfa = newPhone ? { totpSecretEnc: null, totpPendingEnc: null, totpLastStep: null, recoveryCodeHashes: [] } : {};
    await ctx.db
      .update(s.users)
      .set({ ...secret.set, ...mfa, mustChangeSecret: true, failedAttempts: 0, lockedUntil: null, updatedAt: iso(ctx.now) })
      .where(eq(s.users.id, u.id));
    await revokeUserSessions(ctx.db, u.id, ctx.now);
    if (newPhone) await forgetPhones(ctx.db, u.id);
    await audit(ctx, 'reset_pin', 'user', u.id, null, { by: ctx.auth!.user.username, method: secret.temporaryPin ? 'pin' : 'password', ...(newPhone ? { mfaReset: true } : {}) });
    browsers.forget(u.id);
    alertAccount(ctx, { person: u, did: `gave ${u.name} (${u.username}) a new ${secret.temporaryPin ? 'PIN' : 'password'}${newPhone ? ' and lets them set up the phone codes again' : ''}` });
    return { temporaryPin: secret.temporaryPin };
  },

  listDevices: async ({ query, ctx }) => {
    const cond = query.q ? or(ilike(s.devices.name, like(query.q)), ilike(s.users.name, like(query.q))) : undefined;
    const [{ total } = { total: 0 }] = await ctx.db.select({ total: count() }).from(s.devices).innerJoin(s.users, eq(s.users.id, s.devices.userId)).where(cond);
    const rows = await ctx.db
      .select({ d: s.devices, userName: s.users.name })
      .from(s.devices)
      .innerJoin(s.users, eq(s.users.id, s.devices.userId))
      .where(cond)
      // Waiting for approval first, then most recently used.
      .orderBy(sql`(${s.devices.approvedAt} IS NULL AND ${s.devices.revokedAt} IS NULL) DESC`, desc(s.devices.lastSeenAt), asc(s.devices.id))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
    return { data: rows.map((r) => deviceView(r.d, r.userName)), page: query.page, limit: query.limit, total };
  },

  approveDevice: async ({ params, ctx }) => {
    const [row] = await ctx.db
      .update(s.devices)
      .set({ approvedBy: ctx.auth!.user.id, approvedAt: iso(ctx.now), revokedAt: null })
      .where(eq(s.devices.id, params.id))
      .returning();
    if (!row) throw notFound('Device');
    const [owner] = await ctx.db.select({ name: s.users.name }).from(s.users).where(eq(s.users.id, row.userId));
    await audit(ctx, 'approve', 'device', row.id, null, { name: row.name, for: owner?.name });
    return deviceView(row, owner?.name ?? '');
  },

  revokeDevice: async ({ params, ctx }) => {
    const [row] = await ctx.db
      .update(s.devices)
      .set({ revokedAt: iso(ctx.now) })
      .where(and(eq(s.devices.id, params.id), isNull(s.devices.revokedAt)))
      .returning();
    if (!row) throw notFound('Device');
    // End PIN sessions that came from this device.
    await ctx.db
      .update(s.sessions)
      .set({ revokedAt: iso(ctx.now) })
      .where(and(eq(s.sessions.deviceId, row.id), isNull(s.sessions.revokedAt)));
    const [owner] = await ctx.db.select({ name: s.users.name }).from(s.users).where(eq(s.users.id, row.userId));
    await audit(ctx, 'update', 'device', row.id, { approved: true }, { approved: false, revoked: true });
    return deviceView(row, owner?.name ?? '');
  },
};
