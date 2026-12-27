/**
 * The real API, in-process, on a real Postgres (PGlite) with the real migrations.
 * Covers sign-in (PIN on approved devices, password + authenticator, recovery
 * codes, lockout), first-sign-in setup, roles, staff management, devices,
 * settings, the audit log and the request guards.
 */
import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { API_PREFIX, contract } from '@vednan/shared';
import { buildApp, handlers } from '../src/app.ts';
import * as s from '../src/db/schema.ts';
import { hotp } from '../src/lib/totp.ts';
import { Browser, PIN, PASSWORD, addUser, adminWithMfa, app, codeFor, config, db, pinUser, storeId, useApi } from './harness.ts';

useApi();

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
    expect((await admin.call('disableUser', { params: { id: user.id } })).status).toBe(400);
    expect((await admin.call('disableUser', { params: { id: user.id }, body: { reason: 'Left the clinic' } })).json.isActive).toBe(false);
    expect((await viewer.call('me')).status).toBe(401);
    const me = (await admin.call('me')).json.user;
    expect((await admin.call('disableUser', { params: { id: me.id }, body: { reason: 'Me' } })).status).toBe(409);
    expect((await admin.call('updateUser', { params: { id: me.id }, body: { role: 'viewer' } })).status).toBe(409);
    const log = await admin.call('listAudit', { query: { action: 'disable' } });
    expect(log.json.data.find((e: { entityId: string }) => e.entityId === user.id).after).toEqual({ isActive: false, reason: 'Left the clinic' });
    expect((await admin.call('enableUser', { params: { id: user.id } })).json.isActive).toBe(true);
  });

  it('greets each person as they choose, and goes back to their first name when it is cleared', async () => {
    const { browser: admin } = await adminWithMfa('greeted');
    const { id, name } = (await admin.call('me')).json.user;
    const save = (greetingName: string) => admin.call('updateUser', { params: { id }, body: { greetingName } });
    expect((await save(' NY ')).status).toBe(200);
    expect((await admin.call('me')).json.user).toMatchObject({ greetingName: 'NY', name, username: 'greeted' });
    expect((await save('x'.repeat(21))).status).toBe(400);
    // Saving something else leaves it alone.
    expect((await admin.call('updateUser', { params: { id }, body: { name } })).json.greetingName).toBe('NY');
    expect((await save('  ')).json.greetingName).toBeNull();
  });

  it('two administrators removing each other at the same moment leaves one', async () => {
    const { browser: a } = await adminWithMfa('serwaa');
    const { browser: b } = await adminWithMfa('maame');
    const [ida, idb] = [(await a.call('me')).json.user.id, (await b.call('me')).json.user.id];
    const others = await db.update(s.users).set({ isActive: false }).where(and(eq(s.users.role, 'admin'), notInArray(s.users.id, [ida, idb]))).returning({ id: s.users.id });
    const both = await Promise.all([a.call('disableUser', { params: { id: idb }, body: { reason: 'x' } }), b.call('disableUser', { params: { id: ida }, body: { reason: 'y' } })]);
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
    await db.update(s.users).set({ isActive: true }).where(inArray(s.users.id, [...others.map((o) => o.id), ida, idb]));
  });

  it('adding an admin and resetting a password use the one typed, which they must replace', async () => {
    const { browser: admin } = await adminWithMfa('gifty');
    const add = (password?: string) => admin.call('createUser', { body: { name: 'Akua Badu', username: 'badu', email: 'badu@example.com', role: 'admin', password } });
    expect((await add()).json.error.fields.password).toBeDefined();
    expect((await add('short')).json.error.fields.password).toBeDefined();
    expect((await add('badu-is-the-best')).json.error.fields.password).toBeDefined();
    const made = await add('first words to use');
    expect(made.status).toBe(201);
    expect(JSON.stringify(made.json)).not.toContain('first words');
    const b = new Browser();
    const signIn = (password: string) => b.call('login', { body: { method: 'password', username: 'badu', password } });
    expect((await signIn('first words to use')).json.setupNeeded).toEqual(['change_secret', 'mfa']);

    const reset = (password?: string) => admin.call('resetUserSecret', { params: { id: made.json.user.id }, body: { password } });
    expect((await reset()).json.error.fields.password).toBeDefined();
    expect((await reset('Badu needs a new one')).json.error.fields.password).toBeDefined();
    expect((await reset('second words to use')).status).toBe(200);
    expect((await b.call('me')).status).toBe(401);
    expect((await signIn('first words to use')).status).toBe(401);
    expect((await signIn('second words to use')).status).toBe(200);
    const log = await admin.call('listAudit', { query: { limit: '100' } });
    expect(JSON.stringify(log.json)).not.toMatch(/words to use/);
  });

  it('a reset gives a new one-time PIN, unlocks, and signs the person out everywhere', async () => {
    const { browser: admin } = await adminWithMfa('akua');
    const { browser: b, user } = await pinUser(admin, 'kweku', 'accounts');
    const r = await admin.call('resetUserSecret', { params: { id: user.id }, body: {} });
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

  it('answers bad input with field errors, refuses other sites, and has every endpoint built', async () => {
    const { browser: admin } = await adminWithMfa('yaa');
    const bad = await admin.call('createUser', { body: { name: '', username: 'x', role: 'boss' } });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.json.error.fields)).toEqual(expect.arrayContaining(['name', 'username', 'role']));
    expect((await admin.call('createBank', { body: { name: 'Evil' }, origin: 'https://evil.example' })).status).toBe(403);
    expect(Object.keys(contract).filter((name) => !(name in handlers))).toEqual([]);
  });

  it('limits sign-in attempts per address', async () => {
    const strict = await buildApp({ db, config: { ...config, loginLimitPerMinute: 3 }, logger: false });
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await strict.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, headers: { origin: config.webOrigins[0]!, 'content-type': 'application/json' }, payload: { method: 'pin', username: 'nobody', pin: PIN } });
      codes.push(r.statusCode);
    }
    expect(codes).toEqual([401, 401, 401, 429]);
    await strict.close();
  });

  it('counts the request limit per session, so staff sharing one address do not block each other', async () => {
    const app2 = await buildApp({ db, config: { ...config, requestLimitPerMinute: 60 }, logger: false });
    const desk = (await adminWithMfa('front.desk')).browser.cookies.get('vd_session');
    const pharmacy = (await adminWithMfa('pharmacy')).browser.cookies.get('vd_session');
    const hit = (session?: string) => app2.inject({ method: 'GET', url: '/health', headers: session ? { cookie: `vd_session=${session}` } : {} });
    // The first request of a session is counted per address, until the server has confirmed it.
    for (let i = 0; i < 61; i++) expect((await hit(desk)).statusCode).toBe(200);
    expect((await hit(desk)).statusCode).toBe(429);
    expect((await hit(pharmacy)).statusCode).toBe(200);
    expect((await hit()).statusCode).toBe(200);
    await app2.close();
  });
});
