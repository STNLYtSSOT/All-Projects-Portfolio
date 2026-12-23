/** The three protections agreed before going live: the lock email, the bot check, and staying off search engines. */
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_PREFIX } from '@vednan/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import * as s from '../src/db/schema.ts';
import { forgetLook } from '../src/lib/bot-check.ts';
import type { Email, Mailer } from '../src/lib/mail.ts';
import { ALERT_EVERY_HOURS, sendLockAlert } from '../src/modules/lock-alert.ts';
import { PASSWORD, addUser, app, config, db, useApi } from './harness.ts';

useApi();

const ORIGIN = 'http://localhost:5173';
type App = Awaited<ReturnType<typeof buildApp>>;
const tryLogin = (on: App, username: string, password = 'not-the-password', extra: object = {}) =>
  on.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, headers: { origin: ORIGIN, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0' }, payload: { method: 'password', username, password, ...extra } });

describe('the email when an account is locked', () => {
  it('goes once to every active administrator, however many tries follow', async () => {
    await addUser('ama', 'admin');
    await addUser('kofi', 'admin');
    await addUser('esi', 'manager');
    const gone = await addUser('yaw', 'admin');
    await db.update(s.users).set({ isActive: false }).where(eq(s.users.id, gone.id));
    const sent: Email[] = [];
    const on = await buildApp({ db, config, logger: false, mail: async (e) => void sent.push(e) });
    for (let i = 0; i < 4; i++) await tryLogin(on, 'ama');
    await new Promise((r) => setTimeout(r, 100));
    expect(sent).toHaveLength(0);
    for (let i = 0; i < 4; i++) await tryLogin(on, 'ama');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.to.sort()).toEqual(['ama@example.com', 'kofi@example.com']);
    expect(sent[0]!.subject).toContain('the account of Ama was locked');
    expect(sent[0]!.text).toContain('Device: Chrome on Windows');
    expect(sent[0]!.text).not.toContain('not-the-password');
    await on.close();
  });

  it('is not repeated for the same account until some hours have passed', async () => {
    const u = await addUser('kojo', 'admin');
    const sent: Email[] = [];
    const send: Mailer = async (e) => void sent.push(e);
    const lock = (hours: number) => ({ userId: u.id, minutes: 15, at: new Date(Date.UTC(2026, 11, 24, 8) + hours * 3_600_000), ip: null, device: null });
    expect((await Promise.all([sendLockAlert(db, send, lock(0)), sendLockAlert(db, send, lock(0))])).sort()).toEqual(['recently_sent', 'sent']);
    expect(await sendLockAlert(db, send, lock(ALERT_EVERY_HOURS - 1))).toBe('recently_sent');
    expect(await sendLockAlert(db, send, lock(ALERT_EVERY_HOURS))).toBe('sent');
    expect(sent).toHaveLength(2);
    expect(sent[0]!.text).toContain('24 December 2026 at 08:00');
  });

  it('that cannot be sent does not disturb sign-in, and the next lock tries again', async () => {
    const u = await addUser('abena', 'admin');
    const on = await buildApp({ db, config, logger: false, mail: () => Promise.reject(new Error('mail is down')) });
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await tryLogin(on, 'abena')).statusCode);
    expect(codes).toEqual([401, 401, 401, 401, 401, 423]);
    await vi.waitFor(async () => expect(await db.select().from(s.settings).where(eq(s.settings.key, `lockAlert:${u.id}`))).toHaveLength(0));
    expect(await sendLockAlert(db, async () => {}, { userId: u.id, minutes: 15, at: new Date(), ip: null, device: null })).toBe('sent');
    await on.close();
  });
});

describe('the bot check on sign-in', () => {
  let on: App;
  /** What Cloudflare answers: a token is good, bad, or there is no Cloudflare. */
  let cloudflare: (url: string, token: string) => Response;
  const asked: string[] = [];
  const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

  beforeEach(async () => {
    forgetLook();
    asked.length = 0;
    cloudflare = (_url, token) => (token === 'good' ? answer({ success: true }) : answer({ success: false, 'error-codes': ['invalid-input-response'] }));
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const token = init?.body ? (JSON.parse(String(init.body)) as { response: string }).response : '';
      asked.push(token || url);
      return url.endsWith('/api.js') && token === '' ? cloudflare(url, 'good') : cloudflare(url, token);
    });
    on = await buildApp({ db, config: { ...config, turnstileSecret: 'a-secret' }, logger: false });
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await on.close();
  });

  it('is off without a key', async () => {
    await addUser('nokey', 'admin');
    expect((await tryLogin(app, 'nokey', PASSWORD)).statusCode).toBe(200);
    expect(asked).toEqual([]);
  });

  it('lets a person in, and refuses a robot before it can count a try or lock anyone', async () => {
    const u = await addUser('botty', 'admin');
    expect((await tryLogin(on, 'botty', PASSWORD, { botToken: 'good' })).statusCode).toBe(200);
    for (let i = 0; i < 8; i++) {
      const res = await tryLogin(on, 'botty', PASSWORD, i % 2 ? { botToken: 'made-up' } : {});
      expect([res.statusCode, res.json().error.code]).toEqual([403, 'BOT_CHECK']);
    }
    const [row] = await db.select().from(s.users).where(eq(s.users.id, u.id));
    expect([row!.failedAttempts, row!.lockedUntil]).toEqual([0, null]);
  });

  it.each([
    ['cannot be reached', () => { throw new Error('no route'); }],
    ['is failing', () => answer({}, 503)],
    ['has an error of its own', () => answer({ success: false, 'error-codes': ['internal-error'] })],
    ['no longer accepts the clinic\'s key', () => answer({ success: false, 'error-codes': ['invalid-input-secret'] })],
  ])('does not shut the clinic out when Cloudflare %s', async (why, fails) => {
    const name = `out-${why.length}`;
    await addUser(name, 'admin');
    cloudflare = fails as () => Response;
    expect((await tryLogin(on, name, PASSWORD, { botToken: 'good' })).statusCode).toBe(200);
    expect((await tryLogin(on, name, PASSWORD)).statusCode).toBe(200);
    // The other locks still hold.
    expect((await tryLogin(on, name)).statusCode).toBe(401);
  });

  it('looks at whether Cloudflare is up only now and then', async () => {
    for (let i = 0; i < 5; i++) await tryLogin(on, 'nobody');
    expect(asked).toHaveLength(2);
  });
});

describe('settings for going live', () => {
  const live = { NODE_ENV: 'production', DATABASE_URL: 'x', APP_KEY: Buffer.alloc(32).toString('base64'), WEB_ORIGIN: 'https://stock.example.com' };
  it('refuses test keys and a made-up sender', () => {
    expect(() => loadConfig({ ...live, TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' })).toThrow('test key');
    expect(() => loadConfig({ ...live, RESEND_API_KEY: 're_x' })).toThrow('MAIL_FROM');
    expect(loadConfig({ ...live, TURNSTILE_SECRET_KEY: '0x4AAAAAAA', RESEND_API_KEY: 're_x', MAIL_FROM: 'Vednan <alerts@clinic.test>' }).turnstileSecret).toBe('0x4AAAAAAA');
  });

  it('asks search engines not to list the API', async () => {
    expect((await app.inject({ url: '/health' })).headers['x-robots-tag']).toBe('noindex, nofollow');
  });
});
