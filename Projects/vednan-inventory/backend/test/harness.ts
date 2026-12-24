/** Shared test set-up: the real API in-process on PGlite, plus a tiny cookie-keeping browser. */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect } from 'vitest';
import { API_PREFIX, buildPath, contract, type EndpointName } from '@vednan/shared';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import type { Db } from '../src/db/client.ts';
import * as s from '../src/db/schema.ts';
import { hashSecret } from '../src/lib/crypto.ts';
import { pusherFor } from '../src/lib/push.ts';
import { base32Decode, hotp, totpStep } from '../src/lib/totp.ts';

const ORIGIN = 'http://localhost:5173';
export const config: Config = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: 'pglite:memory',
  APP_KEY: Buffer.alloc(32, 7).toString('base64'),
  WEB_ORIGIN: ORIGIN,
  LOGIN_LIMIT_PER_MINUTE: '1000',
});

/** What would have gone to Google, Apple or Mozilla, and what they answer. */
export const posted: { url: string; headers: Record<string, string>; body: Uint8Array }[] = [];
export const maker = { answer: (_url: string): number => 201 };
export const push = pusherFor(config, () => undefined, {
  pausesMs: [0],
  post: async (url, headers, body) => {
    posted.push({ url, headers, body });
    return maker.answer(url);
  },
});
/** How many requests changed something. */
export const changes = { n: 0 };

let client: PGlite;
export let db: Db;
export let app: FastifyInstance;
export let storeId: string;

export const PIN = '481516';
export const PASSWORD = 'correct-horse-battery';

/** A tiny browser: keeps its own cookies (session and device). */
export class Browser {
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
    const isJson = String(res.headers['content-type'] ?? '').includes('json');
    return { status: res.statusCode, json: res.body && isJson ? JSON.parse(res.body) : null, headers: res.headers, raw: res.rawPayload };
  }
}

export async function addUser(username: string, role: (typeof s.roleEnum.enumValues)[number], opts: { mustChange?: boolean } = {}) {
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
export const codeFor = (secret: string, offsetSteps = 0) => hotp(base32Decode(secret), totpStep(Date.now()) + offsetSteps);

/** Sign in an admin: first time sets up 2FA and returns its secret for later codes. */
export async function adminWithMfa(username: string, role: 'admin' | 'manager' = 'admin') {
  await addUser(username, role);
  const b = new Browser();
  expect((await b.call('login', { body: { method: 'password', username, password: PASSWORD } })).status).toBe(200);
  const setup = await b.call('startMfaSetup');
  const confirm = await b.call('confirmMfaSetup', { body: { code: codeFor(setup.json.secret) } });
  expect(confirm.status, JSON.stringify(confirm.json)).toBe(200);
  return { browser: b, secret: setup.json.secret as string, recoveryCodes: confirm.json.recoveryCodes as string[] };
}

/** Delete an entry or a payment, which must work. */
export async function deleteRecord(by: Browser, target: { invoice: string } | { payment: string }, reason: string) {
  const r = 'invoice' in target ? await by.call('deleteInvoice', { params: { id: target.invoice }, body: { reason } }) : await by.call('deletePayment', { params: { id: target.payment }, body: { reason } });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return r.json;
}

/** Sign in a PIN user on a browser an admin approves. */
export async function pinUser(admin: Browser, username: string, role: 'storekeeper' | 'accounts' | 'viewer' | 'manager') {
  const u = await addUser(username, role);
  const b = new Browser();
  const first = await b.call('login', { body: { method: 'pin', username, pin: PIN } });
  expect(first.json.error.code).toBe('DEVICE_NOT_APPROVED');
  const devices = await admin.call('listDevices', { query: { q: u.name } });
  await admin.call('approveDevice', { params: { id: devices.json.data[0].id } });
  expect((await b.call('login', { body: { method: 'pin', username, pin: PIN } })).status).toBe(200);
  return { browser: b, user: u };
}

/** Each test file gets its own in-memory database with the real migrations. */
export function useApi() {
  beforeAll(async () => {
    client = new PGlite();
    db = drizzle(client, { schema: s }) as unknown as Db;
    await migrate(drizzle(client), { migrationsFolder: new URL('../drizzle', import.meta.url).pathname });
    const [loc] = await db.insert(s.locations).values({ name: 'Main store', type: 'store' }).returning();
    storeId = loc!.id;
    app = await buildApp({ db, config, logger: false, push, onChange: () => changes.n++ });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await client?.close();
  });
}
