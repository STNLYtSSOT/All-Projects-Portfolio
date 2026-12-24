/**
 * How the app does with years of records and many people at once.
 *
 *   npm run load-test -w backend                         fill, test, clean up
 *   npm run load-test -w backend -- --people 3,20,40     how many people, one round each
 *   npm run load-test -w backend -- --clean-up           only empty the database again (after a broken-off run)
 *
 * Run it next to the server (on Render: the service's Shell) on a NEW, EMPTY database, before the
 * first administrator is created. It refuses when there are users, and it only ever empties a
 * database that it filled itself. Each person opens a screen, waits for everything on it,
 * looks at it for a few seconds and goes on, asking for exactly what the real screens ask for.
 */
import { randomInt } from 'node:crypto';
import { Agent as HttpAgent, request as http } from 'node:http';
import { Agent as HttpsAgent, request as https } from 'node:https';
import { parseArgs } from 'node:util';
import { API_PREFIX, buildPath, contract, type EndpointName } from '@vednan/shared';
import { eq, sql } from 'drizzle-orm';
import { loadConfig } from './config.ts';
import { connect, migrate, schema as s } from './db/client.ts';
import { sessionCookie } from './http/session.ts';
import { encrypt, hashSecret, randomToken, sha256 } from './lib/crypto.ts';
import { base32Decode, hotp, newTotpSecret, totpStep } from './lib/totp.ts';
import { LOAD_TEST, loadSampleData } from './sample-data.ts';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string' },
    people: { type: 'string', default: '3,10,20,40' },
    seconds: { type: 'string', default: '40' },
    /** Shortest and longest look at a screen, in seconds. */
    pause: { type: 'string', default: '3-9' },
    /** Leave the records in, to measure again with --again. */
    keep: { type: 'boolean', default: false },
    again: { type: 'boolean', default: false },
    'clean-up': { type: 'boolean', default: false },
  },
});
const config = loadConfig();
const base = new URL(args.url ?? `http://127.0.0.1:${config.port}`);
const rounds = args.people.split(',').map(Number);
const [pauseMin, pauseMax] = args.pause.split('-').map(Number) as [number, number];
const MARK = 'loadTest';

const handle = await connect(config.databaseUrl, 4, 0);
const { db } = handle;
const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;

async function emptyAgain() {
  const [mark] = await db.select().from(s.settings).where(eq(s.settings.key, MARK));
  if (!mark) throw new Error('This database was not filled by the load test, so it is left alone.');
  await db.execute(sql`DROP SCHEMA public CASCADE`);
  await db.execute(sql`DROP SCHEMA drizzle CASCADE`);
  await db.execute(sql`CREATE SCHEMA public`);
  await migrate(handle, config.databaseUrl);
  console.log('Emptied: the database is new again.');
}

/* ---------- One person's browser ---------- */

const agent = base.protocol === 'https:' ? new HttpsAgent({ keepAlive: true, maxSockets: 500 }) : new HttpAgent({ keepAlive: true, maxSockets: 500 });
interface Seen { screen: string; ms: number }
interface Call { name: string; ms: number; status: number; bytes: number }
let calls: Call[] = [];
let screens: Seen[] = [];
let bad: string[] = [];

type Opts = { params?: Record<string, string>; query?: Record<string, string>; body?: unknown };
function call(cookie: string, name: EndpointName, opts: Opts = {}): Promise<{ status: number; json: any }> {
  const e = contract[name];
  const path = `${API_PREFIX}${buildPath(e.path, opts.params ?? {})}${opts.query ? `?${new URLSearchParams(opts.query)}` : ''}`;
  const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
  const started = performance.now();
  return new Promise((resolve) => {
    const done = (status: number, bytes: number, text: string) => {
      calls.push({ name, ms: performance.now() - started, status, bytes });
      if (status >= 400 || status === 0) bad.push(`${name} ${status} ${text.slice(0, 160)}`);
      let json = null;
      try { json = JSON.parse(text); } catch { /* a file */ }
      resolve({ status, json });
    };
    const req = (base.protocol === 'https:' ? https : http)(new URL(path, base), {
      method: e.method, agent, timeout: 60_000,
      headers: { cookie, origin: config.webOrigins[0], 'user-agent': 'Vednan load test', ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {}) },
    }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => { const all = Buffer.concat(parts); done(res.statusCode ?? 0, all.length, all.toString('utf8')); });
      res.on('error', (err) => done(0, 0, String(err)));
    });
    req.on('timeout', () => req.destroy(new Error('no answer in 60 seconds')));
    req.on('error', (err) => done(0, 0, String(err)));
    req.end(body);
  });
}

const one = <T>(xs: T[]) => xs[randomInt(xs.length)]!;
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => `${today().slice(0, 7)}-01`;
const inTwoYears = () => new Date(Date.now() + 730 * 86_400_000).toISOString().slice(0, 10);

interface World { store: string; suppliers: string[]; products: string[] }

/** What people do, how often (out of 100), and what each screen asks the server for. */
function journeys(c: string, w: World): Record<string, [share: number, visit: () => Promise<unknown>]> {
  const get = (name: EndpointName, query?: Record<string, string>, params?: Record<string, string>) => call(c, name, { query, params });
  const bell = () => [get('lowStockAlerts'), get('placeStockAlerts'), get('expiringAlerts', { days: '30' })];
  return {
    'Dashboard': [16, () => Promise.all([get('dashboardSummary'), ...bell()])],
    'Stock': [12, () => Promise.all([get('dashboardSummary'), get('lowStockAlerts'), get('expiringAlerts', { days: '90' }), get('placeStockAlerts'), get('listProducts', { limit: '5' })])],
    'Stock search': [10, () => get('listProducts', { limit: '25', q: one(['para', 'amox', 'syr', 'met']) })],
    'Product details': [6, () => { const id = one(w.products); return Promise.all([get('getProduct', undefined, { id }), get('listProductBatches', undefined, { id }), get('listProductMovements', { page: '1', limit: '15' }, { id }), get('listProductPlaces', undefined, { id })]); }],
    'Register': [14, () => get('listInvoices', { register: one(['medication', 'general', 'service']), page: String(1 + randomInt(4)), limit: '25' })],
    'Register search': [6, () => get('listInvoices', { register: 'medication', q: one(['INV-0012', 'sample', 'para', 'gcb']), limit: '25' })],
    'Payments & cheques': [7, () => Promise.all([get('listCheques', { status: 'pending', limit: '25' }), get('listCheques', { status: 'pending', limit: '100' }), get('listPayments', { limit: '25' })])],
    'Supplier statement': [4, () => { const id = one(w.suppliers); return Promise.all([get('listSuppliers', { limit: '25' }), get('getSupplier', undefined, { id }), get('supplierStatement', undefined, { id })]); }],
    'Save a purchase': [10, async () => {
      await Promise.all([get('listProducts', { limit: '100', active: 'true' }), get('listSuppliers', { limit: '100' }), get('listLocations'), get('listBanks')]);
      const qty = 10 + randomInt(90);
      await call(c, 'createInvoice', { body: { register: 'medication', supplierId: one(w.suppliers), invoiceNo: `LT-${randomToken(6)}`, invoiceDate: today(), receiveIntoLocationId: w.store,
        lines: [{ productId: one(w.products), description: 'Load test medicine', qty, lineTotal: (qty * 2).toFixed(2), batchNo: randomToken(6), expiryDate: inTwoYears() }], payments: [{ method: 'cash', amount: (qty * 2).toFixed(2), paidOn: today() }] } });
    }],
    'Issue stock': [10, async () => {
      const list = await get('listProducts', { limit: '100', active: 'true', locationId: w.store });
      const some = (list.json?.data ?? []).filter((p: any) => p.onHand > 50);
      if (!some.length) return;
      const lines = [{ productId: one<any>(some).id, qty: 1 + randomInt(3) }];
      await call(c, 'previewIssue', { body: { locationId: w.store, lines } });
      await call(c, 'createIssue', { body: { locationId: w.store, issuedTo: 'Ward A', lines } });
      await get('listIssues', { limit: '6' });
    }],
    'Audit log': [2, () => get('listAudit', { limit: '25' })],
    'Report on screen': [2, () => get('getReport', { format: 'json', from: monthStart(), to: today() }, { name: one(['monthly-spend', 'supplier-summary', 'payment-summary', 'stock-valuation']) })],
    'Register PDF, this month': [1, () => get('registerBook', { format: 'pdf', from: monthStart(), to: today() })],
  };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const at = (xs: number[], q: number) => { const v = [...xs].sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(v.length * q))] ?? 0; };
const secs = (ms: number) => (ms / 1000).toFixed(2).padStart(6);

async function round(cookies: string[], world: World) {
  calls = []; screens = []; bad = [];
  const end = Date.now() + Number(args.seconds) * 1000;
  const from = performance.now();
  await Promise.all(cookies.map(async (c) => {
    const all = Object.entries(journeys(c, world));
    await wait(randomInt(1 + pauseMax * 1000));
    while (Date.now() < end) {
      let n = randomInt(100);
      const [screen, [, visit]] = all.find(([, [share]]) => (n -= share) < 0)!;
      const t = performance.now();
      await visit();
      screens.push({ screen, ms: performance.now() - t });
      await wait(1000 * pauseMin + randomInt(1 + 1000 * (pauseMax - pauseMin)));
    }
  }));
  const took = (performance.now() - from) / 1000;
  const ms = screens.map((x) => x.ms);
  console.log(`\n${cookies.length} people at once: ${screens.length} screens, ${(calls.length / took).toFixed(1)} requests a second, ${bad.length} errors, ${(calls.reduce((a, x) => a + x.bytes, 0) / screens.length / 1024).toFixed(0)} KB a screen`);
  console.log(`  every screen          half in ${secs(at(ms, 0.5))} s   95% in ${secs(at(ms, 0.95))} s   slowest ${secs(Math.max(...ms))} s`);
  for (const name of Object.keys(journeys('', world))) {
    const x = screens.filter((v) => v.screen === name).map((v) => v.ms);
    if (x.length) console.log(`  ${name.padEnd(25)} ${String(x.length).padStart(4)}x  half ${secs(at(x, 0.5))}  95% ${secs(at(x, 0.95))}`);
  }
  for (const b of new Set(bad.slice(0, 8))) console.log(`  ! ${b}`);
}

try {
  if (args['clean-up']) await emptyAgain();
  else {
    await migrate(handle, config.databaseUrl);
    const many = Math.max(...rounds);
    const password = randomToken(16);
    const totp = newTotpSecret();
    const secrets = { passwordHash: await hashSecret(password), totpSecretEnc: encrypt(config.appKey, totp) };
    const [filled] = await db.select().from(s.settings).where(eq(s.settings.key, MARK));
    let users: string[];
    if (args.again) {
      if (!filled) throw new Error('There is nothing to use again. Run without --again.');
      users = (await db.update(s.users).set({ ...secrets, totpLastStep: null }).returning({ id: s.users.id })).map((u) => u.id);
      if (users.length < many) throw new Error(`This database was filled for ${users.length} people. Give --people at most that.`);
    } else {
      if (filled) throw new Error('An earlier load test left its records here. Use them with --again, or remove them with --clean-up.');
      console.log(`Filling the empty database with ${LOAD_TEST.invoices} purchases over ${Math.round(LOAD_TEST.days / 365)} years...`);
      const t = Date.now();
      users = await loadSampleData(db, LOAD_TEST, Array.from({ length: many }, (_, i) => ({ name: `Load Test ${i + 1}`, username: `loadtest${i + 1}`, role: 'admin' as const, ...secrets, mustChangeSecret: false })));
      await db.insert(s.settings).values({ key: MARK, value: new Date().toISOString() });
      await db.execute(sql`ANALYZE`);
      console.log(`Filled in ${((Date.now() - t) / 1000).toFixed(0)} s.`);
    }
    const [size] = rowsOf<{ db: string; moves: number }>(await db.execute(sql`SELECT pg_size_pretty(pg_database_size(current_database())) AS db, (SELECT count(*)::int FROM stock_movements) AS moves`));
    console.log(`${size!.moves} stock entries, ${size!.db} on disk.`);

    const cookies: string[] = [];
    for (const userId of users) {
      const token = randomToken();
      await db.insert(s.sessions).values({ userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 6 * 3_600_000).toISOString() });
      cookies.push(`${sessionCookie(config)}=${token}`);
    }
    const [store] = await db.select({ id: s.locations.id }).from(s.locations).where(eq(s.locations.name, 'Main store'));
    const world: World = { store: store!.id, suppliers: (await db.select({ id: s.suppliers.id }).from(s.suppliers).where(eq(s.suppliers.kind, 'medical'))).map((x) => x.id), products: (await db.select({ id: s.products.id }).from(s.products)).map((x) => x.id) };

    // The start of a shift: everyone signs in in the same moment. Passwords are slow to check on purpose.
    const signIns = config.turnstileSecret ? 0 : Math.min(many, config.loginLimitPerMinute);
    calls = []; bad = [];
    const code = hotp(base32Decode(totp), totpStep(Date.now()));
    if (!signIns) console.log('\nSigning in is left out: the bot check is on, and this is a bot.');
    else await Promise.all(Array.from({ length: signIns }, (_, i) => call('', 'login', { body: { method: 'password', username: `loadtest${i + 1}`, password, totp: code } })));
    if (signIns) console.log(`\n${signIns} people signing in in the same second: half in ${secs(at(calls.map((x) => x.ms), 0.5))} s, slowest ${secs(Math.max(...calls.map((x) => x.ms)))} s, ${bad.length} errors${bad[0] ? ` (${bad[0]})` : ''}`);

    for (const n of rounds) await round(cookies.slice(0, n), world);
    console.log('');
    if (args.keep) console.log('Kept the sample records (--keep). Empty the database again with --clean-up.');
    else await emptyAgain();
  }
} catch (e) {
  console.error((e as Error).message);
  const cause = (e as { cause?: Error }).cause;
  if (cause) console.error(cause.message);
  process.exitCode = 1;
} finally {
  agent.destroy();
  await handle.close();
}
