/** The last check before the clinic's own records went in: each test is something it found, and must stay fixed. */
import { eq, sql } from 'drizzle-orm';
import { unzipSync, strFromU8 } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { API_PREFIX } from '@vednan/shared';
import { buildApp } from '../src/app.ts';
import * as s from '../src/db/schema.ts';
import type { Email } from '../src/lib/mail.ts';
import { sendBackupAlert } from '../src/modules/backup-alert.ts';
import { Browser, PASSWORD, addUser, adminWithMfa, app, codeFor, config, db, pinUser, storeId, useApi } from './harness.ts';

useApi();

const ORIGIN = 'http://localhost:5173';
const DAY = '2026-12-10';
let admin: Browser;
let productId: string;
let supplierId: string;

beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  const cat = await admin.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } });
  productId = (await admin.call('createProduct', { body: { name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', categoryId: cat.json.id, reorderLevel: 10 } })).json.id;
  supplierId = (await admin.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical' } })).json.id;
});

const service = (total: string, extra: Record<string, unknown> = {}) => ({ register: 'service', invoiceDate: DAY, lines: [{ description: 'Cleaning', qty: 1, unitCost: total }], ...extra });
const add = (body: Record<string, unknown>, who = admin) => who.call('createInvoice', { body });
const login = (b: Browser, username: string, password: string, extra: object = {}) => b.call('login', { body: { method: 'password', username, password, ...extra } });

describe('locking an account', () => {
  it('locks a made-up username after as many tries as a real one', async () => {
    await addUser('real', 'admin');
    const answers = async (username: string) => {
      const out: string[] = [];
      for (let i = 0; i < 7; i++) out.push((await login(new Browser(), username, 'not-the-password')).json.error.code);
      return out;
    };
    expect(await answers('made.up')).toEqual(await answers('real'));
  });

  it('does not lock the owner out of the browser they always use', async () => {
    const { browser, secret } = await adminWithMfa('owner');
    await browser.call('logout');
    for (let i = 0; i < 6; i++) await login(new Browser(), 'owner', 'guessing-from-far');
    expect((await login(new Browser(), 'owner', PASSWORD)).status).toBe(423);
    expect((await login(browser, 'owner', PASSWORD)).json.error.code).toBe('MFA_REQUIRED');
    expect((await login(browser, 'owner', PASSWORD, { totp: codeFor(secret, 1) })).status).toBe(200);
    // Their sign-in does not open the account for the stranger.
    expect((await login(new Browser(), 'owner', PASSWORD)).status).toBe(423);
  });

  it('gives such a browser five tries too, and none of it counts once the password is reset', async () => {
    const { browser } = await adminWithMfa('shared.desk');
    await browser.call('logout');
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await login(browser, 'shared.desk', 'wrong-password-1')).status);
    expect(codes).toEqual([401, 401, 401, 401, 401, 423]);
    expect((await login(browser, 'shared.desk', PASSWORD)).status).toBe(423);
    // Another browser is not held up by it.
    expect((await login(new Browser(), 'shared.desk', PASSWORD)).json.error.code).toBe('MFA_REQUIRED');
    const [u] = await db.select().from(s.users).where(eq(s.users.username, 'shared.desk'));
    await admin.call('resetUserSecret', { params: { id: u!.id }, body: { password: 'a-fresh-password-9' } });
    for (let i = 0; i < 5; i++) await login(new Browser(), 'shared.desk', 'guessing-from-far');
    expect((await login(browser, 'shared.desk', 'a-fresh-password-9')).status).toBe(423);
  });

  it('refuses a forged mark of a known browser', async () => {
    const { browser } = await adminWithMfa('marked');
    const [name] = [...browser.cookies].find(([k]) => k.startsWith('vd_known_'))!;
    for (let i = 0; i < 5; i++) await login(new Browser(), 'marked', 'guessing-from-far');
    const forger = new Browser();
    forger.cookies.set(name, `AAAAAAAAAAAAAAAAAAAAAA.${'A'.repeat(43)}`);
    expect((await login(forger, 'marked', PASSWORD)).status).toBe(423);
  });
});

describe('accounts', () => {
  it('two administrators cannot demote each other at the same moment', async () => {
    const a = await adminWithMfa('first.admin');
    const b = await adminWithMfa('second.admin');
    const id = async (username: string) => (await db.select().from(s.users).where(eq(s.users.username, username)))[0]!.id;
    const [ida, idb] = [await id('first.admin'), await id('second.admin')];
    const others = await db.update(s.users).set({ isActive: false }).where(sql`${s.users.role} = 'admin' AND ${s.users.username} NOT IN ('first.admin', 'second.admin')`).returning({ id: s.users.id });
    const both = await Promise.all([a.browser.call('updateUser', { params: { id: idb }, body: { role: 'manager' } }), b.browser.call('updateUser', { params: { id: ida }, body: { role: 'manager' } })]);
    expect(both.map((r) => r.status).filter((c) => c === 200)).toHaveLength(1);
    expect(await db.select().from(s.users).where(sql`${s.users.role} = 'admin' AND ${s.users.isActive}`)).toHaveLength(1);
    for (const o of others) await db.update(s.users).set({ isActive: true }).where(eq(s.users.id, o.id));
  });

  it('shows recovery codes once, even when the authenticator is confirmed twice', async () => {
    await addUser('doubleclick', 'admin');
    const b = new Browser();
    await login(b, 'doubleclick', PASSWORD);
    const { secret } = (await b.call('startMfaSetup')).json;
    const both = await Promise.all([1, 2, 3].map(() => b.call('confirmMfaSetup', { body: { code: codeFor(secret) } })));
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('tells every administrator when an account is added, changed or removed', async () => {
    const sent: Email[] = [];
    const on = await buildApp({ db, config, logger: false, mail: async (e) => void sent.push(e) });
    const cookie = [...admin.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const send = (method: 'POST' | 'PATCH', url: string, payload: object) => on.inject({ method, url: `${API_PREFIX}${url}`, headers: { origin: ORIGIN, cookie }, payload });
    const made = (await send('POST', '/users', { name: 'New Person', username: 'new.person', email: 'new@example.com', role: 'admin', password: 'first-password-7' })).json().user;
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.to).toEqual(expect.arrayContaining(['ama@example.com', 'new@example.com']));
    expect(sent[0]!.text).toContain('Ama (ama) added an account for New Person (new.person), on ');
    expect(sent[0]!.text).not.toContain('first-password-7');
    // The address that was replaced hears of it as well.
    await send('PATCH', `/users/${made.id}`, { email: 'other@example.com' });
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]!.to).toEqual(expect.arrayContaining(['new@example.com', 'other@example.com']));
    await send('POST', `/users/${made.id}/reset-pin`, { password: 'second-password-7', newPhone: true });
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2]!.text).toContain('a new password and lets them set up the phone codes again');
    // A new greeting is nobody's concern.
    await send('PATCH', `/users/${made.id}`, { greetingName: 'Newbie' });
    await send('POST', `/users/${made.id}/disable`, { reason: 'Test' });
    await vi.waitFor(() => expect(sent).toHaveLength(4));
    expect(sent[3]!.text).toContain('removed the access of New Person');
    await on.close();
  });

  it('emails a failed nightly backup at most once a day', async () => {
    const sent: Email[] = [];
    const at = (iso: string) => sendBackupAlert(db, async (e) => void sent.push(e), new Date(iso));
    expect([await at('2027-01-05T02:00:00Z'), await at('2027-01-05T02:10:00Z'), await at('2027-01-06T02:00:00Z')]).toEqual(['sent', 'recently_sent', 'sent']);
    expect(sent[0]!.text).toContain('5 January 2027 at 02:00');
    await expect(sendBackupAlert(db, () => Promise.reject(new Error('mail is down')), new Date('2027-01-07T02:00:00Z'))).rejects.toThrow('mail is down');
    expect(await at('2027-01-07T02:10:00Z')).toBe('sent');
  });
});

describe('cookies and requests', () => {
  it('ties the cookies to the exact address on the real servers', async () => {
    const live = await buildApp({ db, config: { ...config, cookieSecure: true }, logger: false });
    await addUser('live', 'admin');
    const res = await live.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, headers: { origin: ORIGIN }, payload: { method: 'password', username: 'live', password: PASSWORD } });
    expect(res.cookies.length).toBeGreaterThanOrEqual(3);
    for (const c of res.cookies) {
      expect(c.name).toMatch(/^__Host-vd_/);
      expect(c).toMatchObject({ secure: true, httpOnly: true, path: '/' });
      expect(c.domain).toBeUndefined();
    }
    const cookie = res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    expect((await live.inject({ url: `${API_PREFIX}/auth/me`, headers: { cookie } })).statusCode).toBe(200);
    expect((await live.inject({ url: `${API_PREFIX}/auth/me`, headers: { cookie: cookie.replaceAll('__Host-', '') } })).statusCode).toBe(401);
    await live.close();
  });

  it('refuses a change that does not say which site it comes from', async () => {
    const cookie = [...admin.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const post = (headers: Record<string, string>) => app.inject({ method: 'POST', url: `${API_PREFIX}/banks`, headers: { cookie, ...headers }, payload: { name: 'Origin Bank' } });
    expect((await post({})).statusCode).toBe(403);
    expect((await post({ origin: 'null' })).statusCode).toBe(403);
    expect((await post({ origin: ORIGIN })).statusCode).toBe(201);
  });

  it('answers what cannot be saved as a mistake in what was sent, not as a fault of the server', async () => {
    const cookie = [...admin.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const post = (payload: string, type = 'application/json') => app.inject({ method: 'POST', url: `${API_PREFIX}/banks`, headers: { cookie, origin: ORIGIN, 'content-type': type }, payload });
    expect((await post(JSON.stringify({ name: 'Zero \u0000 sign' }))).statusCode).toBe(400);
    expect((await post('name=Form', 'application/x-www-form-urlencoded')).statusCode).toBe(415);
    expect((await post(JSON.stringify({ name: 'x'.repeat(2_000_000) }))).statusCode).toBe(413);
    expect((await admin.call('listAudit', { query: { from: '2026-01-01', to: '9999-12-31' } })).status).toBe(200);
  });

  it('finds a sign such as % or _ as typed, not as "anything"', async () => {
    expect((await admin.call('listUsers', { query: { q: '%' } })).json.total).toBe(0);
    expect((await admin.call('listUsers', { query: { q: '_' } })).json.total).toBe(0);
  });
});

describe('settings', () => {
  it('are saved while the phone and address of the clinic are empty', async () => {
    const now = (await admin.call('getSettings')).json;
    const r = await admin.call('updateSettings', { body: { clinicName: 'Vednan Medical Centre', clinicPhone: null, clinicAddress: null, sessionIdleMinutes: 25 } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ clinicPhone: null, clinicAddress: null, sessionIdleMinutes: 25 });
    expect((await admin.call('me')).json.idleMinutes).toBe(25);
    await admin.call('updateSettings', { body: { clinicPhone: '0241234567', sessionIdleMinutes: now.sessionIdleMinutes } });
    expect((await admin.call('updateSettings', { body: { clinicPhone: null } })).json.clinicPhone).toBeNull();
  });
});

describe('entries', () => {
  it('refuses a mistyped year and an impossible amount', async () => {
    for (const invoiceDate of ['0202-12-10', '1999-12-31', '2062-12-10']) expect((await add(service('10.00', { invoiceDate }))).status, invoiceDate).toBe(400);
    const pay = (paidOn: string) => add(service('10.00', { payments: [{ amount: '10.00', method: 'cash', paidOn }] }));
    expect((await pay('0026-12-10')).status).toBe(400);
    for (const cost of ['1000000000.01', '999999999999.99', '99999999999999999999.00']) expect((await add(service(cost))).status, cost).toBe(400);
    const many = { ...service('1.00'), lines: Array.from({ length: 3 }, () => ({ description: 'Cleaning', qty: 1, unitCost: '900000000.00' })) };
    expect((await add(many)).status).toBe(400);
  });

  it('keeps a service reference to one entry, also when saved twice at once or typed in later', async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => add(service('10.00', { invoiceNo: 'REF-1' }))));
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const other = (await add(service('10.00', { invoiceNo: 'REF-2' }))).json;
    const change = (invoiceNo: string) => admin.call('updateInvoice', { params: { id: other.id }, body: { register: 'service', invoiceNo } });
    expect((await change('ref-1')).status).toBe(409);
    expect((await change('REF-3')).status).toBe(200);
    expect((await change('REF-3')).status).toBe(200);
  });

  it('does not let a second editor overwrite the first without seeing the change', async () => {
    const e = (await add(service('10.00', { notes: 'as saved', payments: [{ amount: '4.00', method: 'cash', paidOn: DAY }] }))).json;
    const change = (body: object) => admin.call('updateInvoice', { params: { id: e.id }, body: { register: 'service', ...body } });
    expect((await change({ openedAs: e.updatedAt, notes: 'the first' })).status).toBe(200);
    const late = await change({ openedAs: e.updatedAt, notes: 'the second' });
    expect(late.status).toBe(409);
    expect((await admin.call('getInvoice', { params: { id: e.id } })).json.notes).toBe('the first');
    const p = e.payments[0];
    const pay = (amount: string) => change({ payments: [{ id: p.id, openedAs: p.updatedAt, amount, method: 'cash', paidOn: DAY }] });
    expect((await pay('5.00')).status).toBe(200);
    expect((await pay('6.00')).status).toBe(409);
  });
});

describe('reports', () => {
  it('list the newest months however old the first entry is', async () => {
    await add(service('70.00', { invoiceDate: '2001-01-15' }));
    await add(service('30.00', { invoiceDate: '2026-11-02' }));
    const all = (await admin.call('getReport', { params: { name: 'monthly-spend' }, query: { format: 'json' } })).json;
    expect(all.rows[0]).toMatchObject({ month: '2001-01', total: '70.00' });
    expect(all.rows.find((r: { month: string }) => r.month === '2026-11')).toMatchObject({ service: '30.00', total: '30.00' });
    const year = (await admin.call('getReport', { params: { name: 'monthly-spend' }, query: { format: 'json', from: '2001-01-01', to: '2001-03-31' } })).json;
    expect(year.rows.map((r: { month: string; total: string }) => [r.month, r.total])).toEqual([['2001-01', '70.00'], ['2001-02', '0.00'], ['2001-03', '0.00']]);
  });

  it('say so when a movement history is too long to show whole', async () => {
    await add({ register: 'medication', supplierId, invoiceDate: DAY, lines: [{ productId, description: 'Paracetamol', qty: 9000, unitCost: '1.00', batchNo: 'B1', expiryDate: '2028-06-30' }], receiveIntoLocationId: storeId });
    const report = () => admin.call('getReport', { params: { name: 'movement-history' }, query: { format: 'json' } });
    expect((await report()).json.note).toBeNull();
    await db.execute(sql`
      INSERT INTO stock_movements (batch_id, product_id, location_id, qty, type, ref_type, ref_id, moved_at)
      SELECT m.batch_id, m.product_id, m.location_id, -1, 'issue', m.ref_type, m.ref_id, now() - n * interval '1 second'
      FROM (SELECT * FROM stock_movements LIMIT 1) m, generate_series(1, 5000) n`);
    const long = (await report()).json;
    expect(long.rows).toHaveLength(5000);
    expect(long.note).toMatch(/^Only the newest 5,000 movements are here, back to /);
    const xlsx = await admin.call('getReport', { params: { name: 'movement-history' }, query: { format: 'xlsx' } });
    expect(strFromU8(unzipSync(new Uint8Array(xlsx.raw))['xl/worksheets/sheet1.xml']!)).toContain('Only the newest 5,000 movements');
  }, 30_000);
});

describe('long lists', () => {
  it('hold the 101st medicine too', async () => {
    await db.execute(sql`INSERT INTO products (name, form, unit, category_id) SELECT 'Filler ' || n, p.form, p.unit, p.category_id FROM products p, generate_series(1, 150) n WHERE p.id = ${productId}`);
    const all = (await admin.call('listProducts', { query: { limit: '500', active: 'true' } })).json;
    expect(all.total).toBe(151);
    expect(all.data).toHaveLength(151);
    expect((await admin.call('listProducts', { query: { limit: '501' } })).status).toBe(400);
  });
});

it('still approves devices for the desk roles', async () => {
  await pinUser(admin, 'desk', 'storekeeper');
});
