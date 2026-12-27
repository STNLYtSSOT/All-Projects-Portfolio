/**
 * Security review: each test is one way in that must stay shut. They go through
 * the real API, the way an attacker (or a curious member of staff) would.
 */
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { API_PREFIX, buildPath, canAny, contract, pathParamNames, type EndpointName, type Role } from '@vednan/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import * as s from '../src/db/schema.ts';
import { createBackup, openBackup, restoreBackup, sealBackup } from '../src/lib/backup.ts';
import { Browser, PASSWORD, PIN, addUser, adminWithMfa, app, codeFor, config, db, pinUser, useApi } from './harness.ts';

useApi();

const ORIGIN = 'http://localhost:5173';
const user = async (username: string) => (await db.select().from(s.users).where(eq(s.users.username, username)))[0]!;
const guess = (username: string, pin = '000001') => new Browser().call('login', { body: { method: 'pin', username, pin } });

describe('guessing PINs and passwords', () => {
  it('counts tries that arrive at the same moment, so the lock cannot be outrun', async () => {
    await addUser('race', 'viewer');
    await Promise.all(Array.from({ length: 12 }, () => guess('race')));
    expect((await guess('race', PIN)).status).toBe(423);
  });

  it('keeps the sign-in limit when a made-up session cookie is sent with each try', async () => {
    const limited = await buildApp({ db, config: { ...config, loginLimitPerMinute: 5 }, logger: false });
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) {
      const res = await limited.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, headers: { origin: ORIGIN, cookie: `vd_session=made-up-${i}` }, payload: { method: 'pin', username: `nobody${i}`, pin: '000001' } });
      codes.push(res.statusCode);
    }
    expect(codes.slice(5)).toEqual([429, 429, 429]);
    await limited.close();
  });

  it('made-up session cookies do not get a fresh request limit each', async () => {
    const limited = await buildApp({ db, config: { ...config, requestLimitPerMinute: 60 }, logger: false });
    let last = 0;
    for (let i = 0; i < 70; i++) last = (await limited.inject({ url: '/health', headers: { cookie: `vd_session=made-up-${i}` } })).statusCode;
    expect(last).toBe(429);
    await limited.close();
  });

  it('behind the host, a forged X-Forwarded-For does not change the address that is counted and logged', async () => {
    const proxied = await buildApp({ db, config: { ...config, loginLimitPerMinute: 3, trustProxy: loadConfig({ DATABASE_URL: 'x', APP_KEY: Buffer.alloc(32).toString('base64'), TRUST_PROXY: 'true' }).trustProxy }, logger: false });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) {
      // The host's proxy adds the real address at the end of whatever the visitor sent.
      const res = await proxied.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, headers: { origin: ORIGIN, 'x-forwarded-for': `10.0.0.${i}, 41.66.1.1` }, payload: { method: 'pin', username: `nobody${i}`, pin: '000001' } });
      codes.push(res.statusCode);
    }
    expect(codes.slice(3)).toEqual([429, 429]);
    // Another real visitor has their own allowance; someone connecting past the proxy cannot pretend.
    const from = (remoteAddress: string, forwarded: string) =>
      proxied.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, remoteAddress, headers: { origin: ORIGIN, 'x-forwarded-for': forwarded }, payload: { method: 'pin', username: `from${forwarded}`, pin: '000001' } });
    expect((await from('10.1.2.3', '41.66.2.2')).statusCode).toBe(401);
    for (let i = 0; i < 3; i++) await from('203.0.113.9', `41.66.3.${i}`);
    expect((await from('203.0.113.9', '41.66.3.9')).statusCode).toBe(429);
    await proxied.close();
  });

  it('with two proxies in front, as on Render, the address before them is the one that is logged', async () => {
    const proxied = await buildApp({ db, config: { ...config, trustProxy: 2 }, logger: false });
    proxied.get('/ip', async (req) => req.ip);
    const seen = async (forwarded: string) => (await proxied.inject({ url: '/ip', remoteAddress: '10.1.2.3', headers: { 'x-forwarded-for': forwarded } })).body;
    expect(await seen('41.66.1.1, 172.70.0.1')).toBe('41.66.1.1');
    expect(await seen('1.2.3.4, 41.66.1.1, 172.70.0.1')).toBe('41.66.1.1');
    expect(await seen('5.5.5.5, 6.6.6.6, 41.66.1.1, 172.70.0.1')).toBe('41.66.1.1');
    await proxied.close();
  });

  it('someone at an unlocked screen cannot keep guessing the current PIN', async () => {
    const { browser: admin } = await adminWithMfa('unlock');
    const { browser } = await pinUser(admin, 'walkaway', 'storekeeper');
    for (let i = 0; i < 5; i++) await browser.call('changePin', { body: { currentPin: `10000${i}`, newPin: '902731' } });
    expect((await browser.call('me')).status).toBe(401);
    expect((await guess('walkaway', PIN)).status).toBe(423);
  });

  it('does not tell a stranger that an account exists but is disabled', async () => {
    const u = await addUser('gone', 'viewer');
    await db.update(s.users).set({ isActive: false }).where(eq(s.users.id, u.id));
    expect((await guess('gone')).json).toEqual((await guess('nobody')).json);
    expect((await guess('gone', PIN)).json.error.code).toBe('ACCOUNT_DISABLED');
  });
});

describe('two-step sign-in', () => {
  it('one code opens one session, even when sent twice at once', async () => {
    const { secret } = await adminWithMfa('twice');
    const body = { method: 'password', username: 'twice', password: PASSWORD, totp: codeFor(secret, 1) };
    const both = await Promise.all([1, 2, 3].map(() => new Browser().call('login', { body })));
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('one recovery code opens one session, even when sent twice at once', async () => {
    const { recoveryCodes } = await adminWithMfa('spare');
    const body = { method: 'password', username: 'spare', password: PASSWORD, recoveryCode: recoveryCodes[0] };
    const both = await Promise.all([1, 2, 3].map(() => new Browser().call('login', { body })));
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await user('spare')).recoveryCodeHashes).toHaveLength(9);
  });

  it('a reset by another administrator lets someone who lost their phone set up a new one', async () => {
    const { browser: admin } = await adminWithMfa('helper');
    await adminWithMfa('lostphone', 'manager');
    const reset = (body: object) => user('lostphone').then((u) => admin.call('resetUserSecret', { params: { id: u.id }, body }));
    const b = new Browser();
    const signIn = (password: string) => b.call('login', { body: { method: 'password', username: 'lostphone', password } });
    // Only the password forgotten: the phone code is still asked for.
    expect((await reset({ password: 'forgotten it again' })).status).toBe(200);
    expect((await signIn('forgotten it again')).json.error.code).toBe('MFA_REQUIRED');
    expect((await reset({ password: 'phone in the taxi', newPhone: true })).status).toBe(200);
    const r = await signIn('phone in the taxi');
    expect(r.status).toBe(200);
    expect(r.json.setupNeeded).toEqual(['change_secret', 'mfa']);
    expect((await b.call('listSuppliers')).status).toBe(403);
  });
});

describe('roles', () => {
  const names = Object.keys(contract) as EndpointName[];
  const hit = (b: Browser, name: EndpointName) =>
    b.call(name, { params: Object.fromEntries(pathParamNames(contract[name].path).map((p) => [p, crypto.randomUUID()])), body: contract[name].method === 'GET' ? undefined : {} });

  it('nothing but sign-in answers a visitor who is not signed in', async () => {
    const open: string[] = [];
    for (const n of names) if (contract[n].access !== 'public' && (await hit(new Browser(), n)).status !== 401) open.push(n);
    expect(open).toEqual([]);
    expect(names.filter((n) => contract[n].access === 'public')).toEqual(['login']);
  });

  it('every endpoint refuses every role that lacks its permission', async () => {
    const { browser: admin } = await adminWithMfa('matrix');
    const people: Partial<Record<Role, Browser>> = { manager: (await adminWithMfa('mx.manager', 'manager')).browser };
    for (const role of ['storekeeper', 'accounts', 'viewer'] as const) people[role] = (await pinUser(admin, `mx.${role}`, role)).browser;
    const wrong: string[] = [];
    let checked = 0;
    for (const [role, b] of Object.entries(people) as [Role, Browser][])
      for (const n of names) {
        const { access } = contract[n];
        if (typeof access === 'string' || canAny(role, access)) continue;
        checked++;
        if ((await hit(b, n)).status !== 403) wrong.push(`${role}: ${n}`);
      }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(50);
  });
});

describe('backups', () => {
  it('are unreadable without the key, refuse changes, and restore with it', async () => {
    const { data } = await createBackup(db);
    const sealed = sealBackup(config.appKey, data);
    expect(sealed.includes(Buffer.from([0x1f, 0x8b, 0x08]))).toBe(false);
    expect(openBackup(config.appKey, sealed).equals(data)).toBe(true);
    expect(openBackup(config.appKey, data).equals(data)).toBe(true); // files from before this change
    expect(() => openBackup(Buffer.alloc(32, 9), sealed)).toThrow(/APP_KEY/);
    const touched = Buffer.from(sealed);
    touched[touched.length - 1]! ^= 1;
    expect(() => openBackup(config.appKey, touched)).toThrow(/APP_KEY/);
    await expect(restoreBackup(db, openBackup(config.appKey, sealed))).rejects.toThrow(/already has users/);
  });
});

describe('server settings', () => {
  const base = { DATABASE_URL: 'x', APP_KEY: Buffer.alloc(32, 3).toString('base64') };
  it('cookies are HTTPS-only whenever the web app is on HTTPS, even if NODE_ENV was forgotten', () => {
    expect(loadConfig({ ...base, WEB_ORIGIN: 'https://stock.example.com' }).cookieSecure).toBe(true);
    expect(loadConfig(base).cookieSecure).toBe(false);
  });
  it('production will not start with a local or plain-HTTP web address', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/WEB_ORIGIN/);
    expect(loadConfig({ ...base, NODE_ENV: 'production', WEB_ORIGIN: 'https://stock.example.com' }).webOrigins).toEqual(['https://stock.example.com']);
  });
  it('sends the security headers', async () => {
    const h = (await app.inject({ url: '/health' })).headers;
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['strict-transport-security']).toBeDefined();
    expect(h['x-content-type-options']).toBe('nosniff');
  });
});

describe('copies left on a device', () => {
  it('tells browsers never to keep an answer, whether it worked or not', async () => {
    const { browser: admin } = await adminWithMfa('copies');
    for (const url of ['/auth/me', '/suppliers', '/dashboard/summary', '/no-such-thing']) {
      const res = await app.inject({ method: 'GET', url: `${API_PREFIX}${url}` });
      expect([url, res.headers['cache-control']]).toEqual([url, 'no-store']);
    }
    expect((await admin.call('listSuppliers')).headers['cache-control']).toBe('no-store');
  });
});
