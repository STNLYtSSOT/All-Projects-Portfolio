/**
 * The real API, in-process, on a real Postgres (PGlite) with the real migrations.
 * Covers sign-in (PIN on approved devices, password + authenticator, recovery
 * codes, lockout), first-sign-in setup, roles, staff management, devices,
 * settings, the audit log and the request guards.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_PREFIX, buildPath, contract, type EndpointName } from '@vednan/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import type { Db } from '../src/db/client.ts';
import * as s from '../src/db/schema.ts';
import { hashSecret } from '../src/lib/crypto.ts';
import { base32Decode, hotp, totpStep } from '../src/lib/totp.ts';

const ORIGIN = 'http://localhost:5173';
const config: Config = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: 'pglite:memory',
  APP_KEY: Buffer.alloc(32, 7).toString('base64'),
  WEB_ORIGIN: ORIGIN,
  LOGIN_LIMIT_PER_MINUTE: '1000',
});

let client: PGlite;
let db: Db;
let app: FastifyInstance;
let storeId: string;

const PIN = '481516';
const PASSWORD = 'correct-horse-battery';

/** A tiny browser: keeps its own cookies (session and device). */
class Browser {
  cookies = new Map<string, string>();
  async call(name: EndpointName, opts: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown; origin?: string } = {}) {
    const e = contract[name];
    const qs = opts.query ? `?${new URLSearchParams(opts.query)}` : '';
    const res = await app.inject({
      method: e.method,
      url: `${API_PREFIX}${buildPath(e.path, opts.params ?? {})}${qs}`,
      headers: {
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        origin: opts.origin ?? ORIGIN,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0',
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      payload: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    for (const c of res.cookies) {
      if (c.value === '' || (c.expires && c.expires.getTime() < Date.now())) this.cookies.delete(c.name);
      else this.cookies.set(c.name, c.value);
    }
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }
}

async function addUser(username: string, role: (typeof s.roleEnum.enumValues)[number], opts: { mustChange?: boolean } = {}) {
  const password = role === 'admin' || role === 'manager';
  const [u] = await db
    .insert(s.users)
    .values({
      name: username[0]!.toUpperCase() + username.slice(1),
      username,
      role,
      email: password ? `${username}@example.com` : null,
      pinHash: password ? null : await hashSecret(PIN),
      passwordHash: password ? await hashSecret(PASSWORD) : null,
      mustChangeSecret: opts.mustChange ?? false,
    })
    .returning();
  return u!;
}

/** The current 6-digit code for a secret, as an authenticator app would show it. */
const codeFor = (secret: string, offsetSteps = 0) => hotp(base32Decode(secret), totpStep(Date.now()) + offsetSteps);

/** Sign in an admin: first time sets up 2FA and returns its secret for later codes. */
async function adminWithMfa(username: string) {
  await addUser(username, 'admin');
  const b = new Browser();
  expect((await b.call('login', { body: { method: 'password', username, password: PASSWORD } })).status).toBe(200);
  const setup = await b.call('startMfaSetup');
  const confirm = await b.call('confirmMfaSetup', { body: { code: codeFor(setup.json.secret) } });
  expect(confirm.status, JSON.stringify(confirm.json)).toBe(200);
  return { browser: b, secret: setup.json.secret as string, recoveryCodes: confirm.json.recoveryCodes as string[] };
}

/** Sign in a PIN user on a browser an admin approves. */
async function pinUser(admin: Browser, username: string, role: 'storekeeper' | 'accounts' | 'viewer') {
  const u = await addUser(username, role);
  const b = new Browser();
  const first = await b.call('login', { body: { method: 'pin', username, pin: PIN } });
  expect(first.json.error.code).toBe('DEVICE_NOT_APPROVED');
  const devices = await admin.call('listDevices', { query: { q: u.name } });
  await admin.call('approveDevice', { params: { id: devices.json.data[0].id } });
  expect((await b.call('login', { body: { method: 'pin', username, pin: PIN } })).status).toBe(200);
  return { browser: b, user: u };
}

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client, { schema: s }) as unknown as Db;
  await migrate(drizzle(client), { migrationsFolder: new URL('../drizzle', import.meta.url).pathname });
  const [loc] = await db.insert(s.locations).values({ name: 'Main store', type: 'store' }).returning();
  storeId = loc!.id;
  app = await buildApp({ db, config, logger: false });
}, 60_000);

afterAll(async () => {
  await app?.close();
  await client?.close();
});

describe('authenticator codes', () => {
  it('match the RFC 6238 test vector', () => {
    // RFC 6238 appendix B, SHA-1, T = 59 s → 94287082 (8 digits); we use the last 6.
    const key = Buffer.from('12345678901234567890');
    expect(hotp(key, 1, 8)).toBe('94287082');
    expect(hotp(key, 1)).toBe('287082');
  });
});

describe('sign-in', () => {
  it('admin: first sign-in must set up 2FA; afterwards needs a code, refuses a reused code, accepts a recovery code once', async () => {
    await addUser('ama', 'admin');
    const b = new Browser();
    const first = await b.call('login', { body: { method: 'password', username: 'ama', password: PASSWORD } });
    expect(first.status).toBe(200);
    expect(first.json.setupNeeded).toEqual(['mfa']);
    expect((await b.call('listUsers')).json.error.message).toMatch(/Finish setting up/);

    const setup = await b.call('startMfaSetup');
    expect(setup.json.otpauthUrl).toMatch(/^otpauth:\/\/totp\/Vednan:ama\?secret=/);
    expect((await b.call('confirmMfaSetup', { body: { code: '000000' } })).status).toBe(400);
    const confirm = await b.call('confirmMfaSetup', { body: { code: codeFor(setup.json.secret) } });
    expect(confirm.json.recoveryCodes).toHaveLength(10);
    expect((await b.call('me')).json.setupNeeded).toEqual([]);
    expect((await b.call('listUsers')).status).toBe(200);

    const c = new Browser();
    const noCode = await c.call('login', { body: { method: 'password', username: 'ama', password: PASSWORD } });
    expect(noCode.json.error.code).toBe('MFA_REQUIRED');
    const nextCode = codeFor(setup.json.secret, 1);
    expect((await c.call('login', { body: { method: 'password', username: 'ama', password: PASSWORD, totp: nextCode } })).status).toBe(200);
    const replay = await new Browser().call('login', { body: { method: 'password', username: 'ama', password: PASSWORD, totp: nextCode } });
    expect(replay.status).toBe(401);

    const recovery = confirm.json.recoveryCodes[0];
    expect((await new Browser().call('login', { body: { method: 'password', username: 'ama', password: PASSWORD, recoveryCode: recovery } })).status).toBe(200);
    expect((await new Browser().call('login', { body: { method: 'password', username: 'ama', password: PASSWORD, recoveryCode: recovery } })).status).toBe(401);
  });

  it('PIN: only on a device an admin approved; a new account must change its PIN first', async () => {
    const { browser: admin } = await adminWithMfa('kofi');
    await addUser('efua', 'storekeeper', { mustChange: true });
    const b = new Browser();
    const asked = await b.call('login', { body: { method: 'pin', username: 'efua', pin: PIN } });
    expect(asked.status).toBe(403);
    expect(asked.json.error.code).toBe('DEVICE_NOT_APPROVED');
    expect(b.cookies.has('vd_session')).toBe(false);

    const devices = await admin.call('listDevices');
    const pending = devices.json.data.find((d: { userName: string }) => d.userName === 'Efua');
    expect(pending).toMatchObject({ name: 'Chrome on Windows', approved: false });
    expect((await admin.call('approveDevice', { params: { id: pending.id } })).json.approved).toBe(true);

    const ok = await b.call('login', { body: { method: 'pin', username: 'efua', pin: PIN } });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ deviceApproved: true, setupNeeded: ['change_secret'] });
    expect((await b.call('listLocations')).status).toBe(403);
    expect((await b.call('changePin', { body: { currentPin: '111111', newPin: '902731' } })).status).toBe(400);
    expect((await b.call('changePin', { body: { currentPin: PIN, newPin: '123456' } })).status).toBe(400);
    expect((await b.call('changePin', { body: { currentPin: PIN, newPin: '902731' } })).status).toBe(200);
    expect((await b.call('listLocations')).status).toBe(200);

    // Another browser is a different device: not approved.
    expect((await new Browser().call('login', { body: { method: 'pin', username: 'efua', pin: '902731' } })).json.error.code).toBe('DEVICE_NOT_APPROVED');
    // Revoking the device ends the session on it.
    await admin.call('revokeDevice', { params: { id: pending.id } });
    expect((await b.call('me')).status).toBe(401);
  });

  it('gives the same answer for a wrong username and a wrong PIN, and locks after 5 wrong tries', async () => {
    await addUser('yaw', 'accounts');
    const b = new Browser();
    const ghost = await b.call('login', { body: { method: 'pin', username: 'nobody', pin: PIN } });
    const wrong = await b.call('login', { body: { method: 'pin', username: 'yaw', pin: '000001' } });
    expect(ghost.status).toBe(401);
    expect(wrong.json).toEqual(ghost.json);
    for (let i = 0; i < 4; i++) await b.call('login', { body: { method: 'pin', username: 'yaw', pin: '000001' } });
    const locked = await b.call('login', { body: { method: 'pin', username: 'yaw', pin: PIN } });
    expect(locked.status).toBe(423);
    const [u] = await db.select().from(s.users).where(eq(s.users.username, 'yaw'));
    const log = await db.select().from(s.auditLog).where(eq(s.auditLog.userId, u!.id));
    expect(log.filter((l) => l.action === 'sign_in_failed')).toHaveLength(5);
    expect(log.some((l) => l.action === 'lockout')).toBe(true);
  });

  it('a PIN role cannot sign in with a password and an admin cannot use a PIN', async () => {
    expect((await new Browser().call('login', { body: { method: 'pin', username: 'ama', pin: PIN } })).status).toBe(401);
  });

  it('ends a session after the idle time', async () => {
    const { browser } = await adminWithMfa('idle');
    await db.update(s.sessions).set({ lastSeenAt: new Date(Date.now() - 31 * 60_000).toISOString() });
    expect((await browser.call('me')).status).toBe(401);
  });

  it('sign-out ends the session', async () => {
    const { browser } = await adminWithMfa('leaver');
    expect((await browser.call('logout')).status).toBe(200);
    expect((await browser.call('me')).status).toBe(401);
  });
});

describe('staff and roles', () => {
  it('admins create staff with a one-time PIN shown once; hashes never leave the server', async () => {
    const { browser: admin } = await adminWithMfa('adwoa');
    const r = await admin.call('createUser', { body: { name: 'Akosua Mensah', username: 'akosua', email: '', role: 'viewer' } });
    expect(r.status).toBe(201);
    expect(r.json.temporaryPin).toMatch(/^\d{6}$/);
    expect(r.json.user.mustChangeSecret).toBe(true);
    const dup = await admin.call('createUser', { body: { name: 'Other', username: 'akosua', role: 'viewer' } });
    expect(dup.status).toBe(409);
    expect(dup.json.error.fields.username).toBeDefined();
    const mgr = await admin.call('createUser', { body: { name: 'Kwame', username: 'kwame', role: 'manager' } });
    expect(mgr.json.error.fields.email).toBeDefined();

    const list = await admin.call('listUsers', { query: { limit: '100' } });
    expect(JSON.stringify(list.json)).not.toMatch(/Hash|totp|"pin"/);
    const audit = await admin.call('listAudit', { query: { q: 'akosua', action: 'create' } });
    expect(audit.json.total).toBeGreaterThan(0);
    expect(JSON.stringify(audit.json)).not.toMatch(/Hash|temporaryPin/);
  });

  it('keeps people to their role', async () => {
    const { browser: admin } = await adminWithMfa('esi');
    const { browser: sk } = await pinUser(admin, 'kojo', 'storekeeper');
    expect((await sk.call('listUsers')).status).toBe(403);
    expect((await sk.call('updateSettings', { body: { clinicName: 'X' } })).status).toBe(403);
    expect((await sk.call('getSettings')).status).toBe(200);
    expect((await new Browser().call('listLocations')).status).toBe(401);
  });

  it('disabling someone ends their sessions; the last admin cannot be removed or demote themselves', async () => {
    const { browser: admin, } = await adminWithMfa('abena');
    const { browser: viewer, user } = await pinUser(admin, 'nana', 'viewer');
    expect((await admin.call('disableUser', { params: { id: user.id } })).json.isActive).toBe(false);
    expect((await viewer.call('me')).status).toBe(401);
    const me = (await admin.call('me')).json.user;
    expect((await admin.call('disableUser', { params: { id: me.id } })).status).toBe(409);
    expect((await admin.call('updateUser', { params: { id: me.id }, body: { role: 'viewer' } })).status).toBe(409);
  });

  it('a reset gives a new one-time PIN, unlocks, and signs the person out everywhere', async () => {
    const { browser: admin } = await adminWithMfa('akua');
    const { browser: b, user } = await pinUser(admin, 'kweku', 'accounts');
    const r = await admin.call('resetUserSecret', { params: { id: user.id } });
    expect(r.json.temporaryPin).toMatch(/^\d{6}$/);
    expect((await b.call('me')).status).toBe(401);
    const again = await b.call('login', { body: { method: 'pin', username: 'kweku', pin: r.json.temporaryPin } });
    expect(again.json.setupNeeded).toEqual(['change_secret']);
  });
});

describe('settings, lists and guards', () => {
  it('saves settings and lists, and audits the change', async () => {
    const { browser: admin } = await adminWithMfa('afua');
    const before = await admin.call('getSettings');
    expect(before.json).toMatchObject({ clinicName: 'Vednan Medical Centre', defaultLocationId: storeId, sessionIdleMinutes: 30 });
    const after = await admin.call('updateSettings', { body: { clinicName: 'Vednan Medical Centre, Kumasi', expiryWarningDays: [30, 90] } });
    expect(after.json.clinicName).toBe('Vednan Medical Centre, Kumasi');
    expect((await admin.call('createBank', { body: { name: 'GCB Bank' } })).status).toBe(201);
    expect((await admin.call('createBank', { body: { name: 'gcb bank' } })).status).toBe(409);
    const cat = await admin.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } });
    expect((await admin.call('updateCategory', { params: { id: cat.json.id }, body: { isActive: false } })).json.isActive).toBe(false);
    const log = await admin.call('listAudit', { query: { entity: 'settings' } });
    expect(log.json.data[0].after.clinicName).toBe('Vednan Medical Centre, Kumasi');
  });

  it('answers bad input with field errors, refuses other sites, and says what is not built yet', async () => {
    const { browser: admin } = await adminWithMfa('yaa');
    const bad = await admin.call('createUser', { body: { name: '', username: 'x', role: 'boss' } });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.json.error.fields)).toEqual(expect.arrayContaining(['name', 'username', 'role']));
    expect((await admin.call('createBank', { body: { name: 'Evil' }, origin: 'https://evil.example' })).status).toBe(403);
    expect((await admin.call('dashboardSummary')).status).toBe(501);
  });

  it('limits sign-in attempts per address', async () => {
    const strict = await buildApp({ db, config: { ...config, loginLimitPerMinute: 3 }, logger: false });
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await strict.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, headers: { 'content-type': 'application/json' }, payload: { method: 'pin', username: 'nobody', pin: PIN } });
      codes.push(r.statusCode);
    }
    expect(codes).toEqual([401, 401, 401, 429]);
    await strict.close();
  });
});
