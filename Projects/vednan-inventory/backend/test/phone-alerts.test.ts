/** The bell's alerts as notifications on phones: sent once, only what is new, only to people with access, and readable only by their own phone. */
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ExpiryAlert, LowStockAlert, PlaceStockAlert } from '@vednan/shared';
import { loadConfig } from '../src/config.ts';
import * as s from '../src/db/schema.ts';
import { createBackup } from '../src/lib/backup.ts';
import { sha256 } from '../src/lib/crypto.ts';
import { isPushAddress, pusherFor } from '../src/lib/push.ts';
import { notesFor, runPhoneAlerts } from '../src/modules/phone-alerts.ts';
import { adminWithMfa, Browser, changes, config, db, maker, pinUser, posted, push, storeId, useApi } from './harness.ts';

useApi();

/** A browser that allowed notifications: it has an address and its own keys. */
function aPhone(name: string, host = 'https://fcm.googleapis.com/fcm/send/') {
  const pair = createECDH('prime256v1');
  pair.generateKeys();
  const auth = randomBytes(16);
  const endpoint = `${host}${name}`;
  return { id: sha256(endpoint), pair, auth, body: { endpoint, keys: { p256dh: pair.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } } };
}
type Phone = ReturnType<typeof aPhone>;

/** Opens a message as the phone does (RFC 8291 and RFC 8188), written out here so that it checks the library too. */
function open(phone: Phone, body: Uint8Array) {
  const b = Buffer.from(body);
  const salt = b.subarray(0, 16);
  const from = b.subarray(21, 21 + b[20]!);
  const sealed = b.subarray(21 + b[20]!);
  const hkdf = (secret: Buffer, salted: Buffer, info: Buffer | string, n: number) => Buffer.from(hkdfSync('sha256', secret, salted, info, n));
  const ikm = hkdf(phone.pair.computeSecret(from), phone.auth, Buffer.concat([Buffer.from('WebPush: info\0'), phone.pair.getPublicKey(), from]), 32);
  const d = createDecipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  d.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]);
  return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString()) as { title: string; body: string; url: string; at: number; tag?: string };
}
const got = (phone: Phone) => posted.filter((p) => p.url === phone.body.endpoint).map((p) => open(phone, p.body));

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const ok = <T extends { status: number; json: any }>(r: T, status = 200) => {
  expect(r.status, JSON.stringify(r.json)).toBe(status);
  return r.json;
};

let ama: Browser;
let nana: Browser;
let store: Browser;
let category: string;
let supplierId: string;
let counterId: string;
let n = 0;
const product = async (name: string, reorderLevel = 10) => ok(await ama.call('createProduct', { body: { name, form: 'tablet', unit: 'tablet', categoryId: category, reorderLevel, reorderQty: 100 } }), 201).id as string;
/** Returns the batch. */
const buy = async (productId: string, qty: number, expiryDate = day(300)) =>
  ok(await ama.call('createInvoice', { body: { register: 'medication', supplierId, invoiceNo: `P-${++n}`, invoiceDate: day(0), receiveIntoLocationId: storeId, payments: [], lines: [{ productId, description: 'x', qty, unitCost: '1.00', batchNo: `B-${n}`, expiryDate }] } }), 201).lines[0]
    .batchId as string;
const issue = async (productId: string, qty: number) => ok(await ama.call('createIssue', { body: { locationId: storeId, issuedTo: 'Ward', lines: [{ productId, qty }] } }), 201);
const phones = () => db.select().from(s.pushSubscriptions);
const run = async (now?: Date) => {
  posted.length = 0;
  return runPhoneAlerts(db, push, now);
};

beforeAll(async () => {
  ({ browser: ama } = await adminWithMfa('ama'));
  ({ browser: nana } = await adminWithMfa('nana'));
  ({ browser: store } = await pinUser(ama, 'efua', 'storekeeper'));
  category = ok(await ama.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } }), 201).id;
  supplierId = ok(await ama.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical' } }), 201).id;
  counterId = ok(await ama.call('createLocation', { body: { name: 'Pharmacy counter', type: 'pharmacy' } }), 201).id;
});
beforeEach(() => {
  posted.length = 0;
  maker.answer = () => 201;
});

describe('switching it on', () => {
  it('only takes the address of a browser maker, never one inside the server’s own network', async () => {
    for (const good of ['https://fcm.googleapis.com/fcm/send/a', 'https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://db5p.notify.windows.com/w/?token=a']) expect([good, isPushAddress(good)]).toEqual([good, true]);
    const bad = ['http://fcm.googleapis.com/a', 'https://fcm.googleapis.com:8443/a', 'https://a:b@fcm.googleapis.com/a', 'https://fcm.googleapis.com.evil.com/a', 'https://evilpush.apple.com/a', 'https://localhost/a', 'https://169.254.169.254/latest', 'https://vednan-db.internal/a', 'nonsense'];
    for (const address of bad) {
      expect([address, isPushAddress(address)]).toEqual([address, false]);
      expect((await ama.call('turnOnPhoneAlerts', { body: { ...aPhone('x').body, endpoint: address } })).status, address).toBe(400);
    }
    expect((await ama.call('turnOnPhoneAlerts', { body: { ...aPhone('x').body, keys: { p256dh: 'short', auth: 'short' } } })).status).toBe(400);
    // The right length, but not a key: no message could ever be made for it.
    expect((await ama.call('turnOnPhoneAlerts', { body: { ...aPhone('x').body, keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) } } })).status).toBe(400);
    expect((await new Browser().call('turnOnPhoneAlerts', { body: aPhone('x').body })).status).toBe(401);
    expect(await phones()).toEqual([]);
  });

  it('knows the phone from then on, tests it, and forgets it when switched off, by whoever holds it', async () => {
    const phone = aPhone('one');
    expect(ok(await ama.call('phoneAlerts'))).toEqual({ publicKey: push.publicKey, on: false });
    ok(await ama.call('turnOnPhoneAlerts', { body: phone.body }));
    ok(await ama.call('turnOnPhoneAlerts', { body: phone.body }));
    expect(await phones()).toHaveLength(1);
    expect(ok(await ama.call('phoneAlerts', { query: { phone: phone.id } })).on).toBe(true);
    expect(ok(await ama.call('phoneAlerts', { query: { phone: aPhone('two').id } })).on).toBe(false);

    ok(await ama.call('testPhoneAlerts', { body: { phone: phone.id } }));
    expect(got(phone)).toMatchObject([{ title: 'Notifications work', url: '/app/stock', tag: 'test' }]);

    // Nana is signed in on it now: still on, and Nana may switch it off.
    expect(ok(await nana.call('phoneAlerts', { query: { phone: phone.id } })).on).toBe(true);
    ok(await nana.call('turnOffPhoneAlerts', { body: { phone: phone.id } }));
    expect(await phones()).toEqual([]);
    expect((await ama.call('testPhoneAlerts', { body: { phone: phone.id } })).json.error.message).toMatch(/off and on again/);

    const log = ok(await ama.call('listAudit', { query: { entity: 'user' } })).data.filter((a: { after: object }) => 'phoneAlerts' in (a.after ?? {}));
    expect(log.map((a: { userName: string; after: { phoneAlerts: boolean } }) => `${a.userName} ${a.after.phoneAlerts}`)).toEqual(['Nana false', 'Ama true']);
    expect(JSON.stringify(log)).not.toContain('googleapis');
  });

  it('keeps ten phones for one person, and drops the oldest', async () => {
    for (let i = 0; i < 12; i++) ok(await nana.call('turnOnPhoneAlerts', { body: aPhone(`many-${i}`).body }));
    const kept = (await phones()).map((p) => p.endpoint.split('-')[1]).sort((a, b) => Number(a) - Number(b));
    expect(kept).toEqual(['2', '3', '4', '5', '6', '7', '8', '9', '10', '11']);
    await db.delete(s.pushSubscriptions);
  });
});

describe('a message', () => {
  it('is signed with a key made from APP_KEY, for one maker, and stays the same after a restart', async () => {
    const phone = aPhone('signed');
    expect(pusherFor(config, () => undefined).publicKey).toBe(push.publicKey);
    expect(pusherFor(loadConfig({ DATABASE_URL: 'x', APP_KEY: Buffer.alloc(32, 8).toString('base64') }), () => undefined).publicKey).not.toBe(push.publicKey);

    expect(await push.send({ ...phone.body, ...phone.body.keys }, { title: 'Hello', body: 'There', url: '/app' }, new Date(5))).toBe('sent');
    const [sent] = posted;
    expect(open(phone, sent!.body)).toEqual({ title: 'Hello', body: 'There', url: '/app', at: 5 });
    expect(Buffer.from(sent!.body).toString()).not.toContain('Hello');
    expect(sent!.headers).toMatchObject({ TTL: '259200', Urgency: 'high', 'Content-Encoding': 'aes128gcm' });
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(sent!.headers.Authorization!)!;
    expect(k).toBe(push.publicKey);
    const [head, claims, signature] = jwt!.split('.');
    expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'mailto:alerts@example.com' });
    const raw = Buffer.from(k!, 'base64url');
    const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } });
    expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url'))).toBe(true);
  });

  it('is tried again when the maker is busy, and not when it refuses', async () => {
    const phone = aPhone('busy');
    const to = { ...phone.body, ...phone.body.keys };
    const note = { title: 'a', body: 'b', url: '/app' };
    const answers = (...list: number[]) => (maker.answer = () => list.shift()!);
    answers(503, 201);
    expect([await push.send(to, note), posted.length]).toEqual(['sent', 2]);
    answers(429, 500, 201);
    expect([await push.send(to, note), posted.length]).toEqual(['failed', 4]);
    answers(403, 201);
    expect([await push.send(to, note), posted.length]).toEqual(['failed', 5]);
    answers(410);
    expect([await push.send(to, note), posted.length]).toEqual(['gone', 6]);
  });
});

describe('what phones are told', () => {
  const phone = aPhone('ama');
  let paracetamol: string;
  let ibuprofen: string;

  it('starts with nothing: what is in the bell already is not news', async () => {
    paracetamol = await product('Paracetamol');
    ibuprofen = await product('Ibuprofen');
    await buy(ibuprofen, 5);
    ok(await ama.call('turnOnPhoneAlerts', { body: phone.body }));
    expect([await run(), posted.length]).toEqual([0, 0]);
  });

  it('hears once that something runs low, once that it ran out, and again only after it was back', async () => {
    await buy(paracetamol, 40);
    expect(await run()).toBe(0);
    await issue(paracetamol, 32);
    expect(await run()).toBe(1);
    expect(got(phone)).toMatchObject([{ title: 'Paracetamol is running low', body: '8 left at the clinic, reorder at 10. Last bought from Ernest Chemists.', url: '/app/stock?view=low' }]);
    expect(await run()).toBe(0);
    await issue(paracetamol, 1);
    expect(await run()).toBe(0);
    await issue(paracetamol, 7);
    await run();
    expect(got(phone)).toMatchObject([{ title: 'Paracetamol is out of stock', body: 'None left at the clinic. Last bought from Ernest Chemists.' }]);
    // A few came in: still low, but better than before, so nothing to say.
    await buy(paracetamol, 3);
    expect(await run()).toBe(0);
    await buy(paracetamol, 50);
    expect(await run()).toBe(0);
    await issue(paracetamol, 45);
    await run();
    expect(got(phone).map((m) => m.title)).toEqual(['Paracetamol is running low']);
  });

  it('says nothing of a product that was only just added', async () => {
    await product('Brand new');
    expect(await run()).toBe(0);
  });

  it('puts several things in one message', async () => {
    const more = await Promise.all(['Amoxicillin', 'Cefixime'].map((name) => product(name)));
    for (const p of more) await buy(p, 20);
    await run();
    await issue(more[0]!, 20);
    await issue(more[1]!, 15);
    await issue(ibuprofen, 5);
    await run();
    expect(got(phone)).toHaveLength(1);
    expect(got(phone)).toMatchObject([{ title: '3 products need attention', body: 'Amoxicillin and Ibuprofen are out of stock. Cefixime is running low.' }]);
  });

  it('says what to top up, but not while the whole clinic is short of it', async () => {
    const saline = await product('Saline');
    const batchId = await buy(saline, 100);
    ok(await store.call('createTransfer', { body: { fromLocationId: storeId, toLocationId: counterId, lines: [{ batchId, qty: 10 }] } }), 201);
    ok(await ama.call('updateProductPlace', { params: { id: saline, locationId: counterId }, body: { minLevel: 5 } }));
    await run();
    ok(await ama.call('createIssue', { body: { locationId: counterId, issuedTo: 'Ward', lines: [{ productId: saline, qty: 7 }] } }), 201);
    await run();
    expect(got(phone)).toMatchObject([{ title: 'Top up Pharmacy counter: Saline', body: '3 left there, keep above 5. Main store has some.', url: '/app/stock?view=topup' }]);
    await issue(saline, 88);
    await run();
    expect(got(phone).map((m) => m.title)).toEqual(['Saline is running low']);
    // New stock is in the main store, and the counter is still nearly empty: worth saying again.
    await buy(saline, 200);
    await run();
    expect(got(phone).map((m) => m.title)).toEqual(['Top up Pharmacy counter: Saline']);
  });

  it('says it when a batch reaches its last 30 days, and when it expires', async () => {
    const drops = await product('Eye drops', 1);
    await buy(drops, 6, day(32));
    expect(await run()).toBe(0);
    const at = (days: number) => new Date(Date.now() + days * 86_400_000);
    await run(at(2));
    expect(got(phone)).toMatchObject([{ body: expect.stringMatching(/^Batch B-\d+, 6 left\.$/), url: '/app/stock?view=expiring' }]);
    expect(got(phone)[0]!.title).toMatch(/^Eye drops expires on \d+ \w+$/);
    expect(await run(at(20))).toBe(0);
    await run(at(33));
    // Expired stock does not count, so the product itself is out as well.
    expect(got(phone).map((m) => m.title).sort()).toEqual(['Eye drops has expired', 'Eye drops is out of stock']);
    await run();
  });

  it('tries again when no phone could be reached, and forgets a phone that is gone', async () => {
    const other = aPhone('nana', 'https://web.push.apple.com/');
    ok(await nana.call('turnOnPhoneAlerts', { body: other.body }));
    const gauze = await product('Gauze');
    await buy(gauze, 30);
    await issue(gauze, 25);
    maker.answer = () => 503;
    expect(await run()).toBe(0);
    maker.answer = (url) => (url.includes('apple') ? 410 : 201);
    expect(await run()).toBe(1);
    expect(got(phone).map((m) => m.title)).toEqual(['Gauze is running low']);
    expect((await phones()).map((p) => p.endpoint)).toEqual([phone.body.endpoint]);
    expect(await run()).toBe(0);
  });

  it('is not part of a backup, so a practice copy never sends anything', async () => {
    const { data } = await createBackup(db);
    const tables = gunzipSync(data).toString();
    expect(tables).toContain('Paracetamol');
    expect(tables).not.toContain('googleapis');
  });
});

describe('who gets them', () => {
  const user = async (username: string) => (await db.select().from(s.users).where(eq(s.users.username, username)))[0]!.id;

  it('stops at once when access is removed or the phone is lost', async () => {
    await adminWithMfa('adwoa').then(async ({ browser }) => ok(await browser.call('turnOnPhoneAlerts', { body: aPhone('adwoa').body })));
    ok(await ama.call('disableUser', { params: { id: await user('adwoa') }, body: { reason: 'Left the clinic' } }));
    ok(await nana.call('turnOnPhoneAlerts', { body: aPhone('nana-2').body }));
    const nanaId = await user('nana');
    ok(await ama.call('resetUserSecret', { params: { id: nanaId }, body: { password: 'a-new-password-1' } }));
    expect((await phones()).map((p) => p.endpoint.split('/').at(-1)).sort()).toEqual(['ama', 'nana-2']);
    ok(await ama.call('resetUserSecret', { params: { id: nanaId }, body: { password: 'a-new-password-2', newPhone: true } }));
    expect((await phones()).map((p) => p.endpoint.split('/').at(-1))).toEqual(['ama']);
  });

  it('looks for news after a change, and not after looking or signing in', async () => {
    changes.n = 0;
    ok(await ama.call('lowStockAlerts'));
    ok(await ama.call('testPhoneAlerts', { body: { phone: aPhone('ama').id } }));
    expect(changes.n).toBe(0);
    await product('Zinc');
    expect(changes.n).toBe(1);
  });
});

describe('the words', () => {
  const low = (productName: string, onHand = 2): LowStockAlert => ({ productId: productName, productName, categoryName: '', unit: 'tablet', onHand, reorderLevel: 10, reorderQty: 0, suggestedOrderQty: 0, lastSupplierId: null, lastSupplierName: null });
  const place = (productName: string, locationName: string): PlaceStockAlert => ({ productId: productName, productName, unit: 'tablet', locationId: locationName, locationName, onHand: 0, minLevel: null, status: 'out', elsewhere: 0, fromLocationId: null, fromLocationName: null });
  const batch = (productName: string, daysToExpiry: number): ExpiryAlert => ({ batchId: productName, batchNo: 'X1', productId: productName, productName, expiryDate: '2027-01-18', daysToExpiry, expiryStatus: 'within_30', onHand: 4, value: '1.00' });
  const words = (a: { low?: LowStockAlert[]; places?: PlaceStockAlert[]; batches?: ExpiryAlert[] }) => notesFor({ low: [], places: [], batches: [], ...a }, () => true).map((n) => [n.title, n.body]);

  it('read well for one, a few and many', () => {
    expect(words({ low: ['A', 'B', 'C', 'D', 'E'].map((x) => low(x)) })).toEqual([['5 products need attention', 'A, B and 3 more are running low.']]);
    expect(words({ low: [low('A', 0), low('B'), low('C'), low('D')] })).toEqual([['4 products need attention', 'A is out of stock. B, C and D are running low.']]);
    expect(words({ low: [low('A')], places: [place('B', 'Ward'), place('C', 'Counter')] })).toEqual([['3 products need attention', 'A is running low. Top up Ward: B. Top up Counter: C.']]);
    expect(words({ places: [place('B', 'Ward'), place('B', 'Counter')] })).toEqual([['B needs attention', 'Top up Ward: B. Top up Counter: B.']]);
    expect(words({ places: [place('B', 'Ward')] })).toEqual([['Top up Ward: B', 'None left there. None at the other places, so reorder.']]);
    expect(words({ batches: [batch('A', 0)] })).toEqual([['A expires today', 'Batch X1, 4 left.']]);
    expect(words({ batches: [batch('A', 25), batch('B', 25)] })).toEqual([['2 batches expire within 30 days', 'A, batch X1, expires 18 Jan. B, batch X1, expires 18 Jan.']]);
    expect(words({ batches: [batch('A', -1), batch('B', 25), batch('C', 25), batch('D', 25)] })).toEqual([['1 expired, 3 more within 30 days', 'A, batch X1, expired 18 Jan. B, batch X1, expires 18 Jan. And 2 more.']]);
    expect(words({})).toEqual([]);
  });

  it('never get longer than a phone shows', () => {
    const [[title, body] = []] = words({ low: [low('L'.repeat(400)), low('M'.repeat(400))] });
    expect(title).toBe('2 products need attention');
    expect(body).toHaveLength(280);
  });
});
