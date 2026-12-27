/**
 * The bell's alerts as notifications on people's phones, also when the app is closed.
 *
 * Each person switches it on once per phone, at the bottom of the bell. From then on only what
 * is new is sent: a product that runs low or out, a place to top up, a batch with 30 days left,
 * a batch that expired. What was already told is kept in sent_alerts and forgotten as soon as
 * it is no longer true, so the next time the same product runs low is news again.
 *
 * No money and no names of staff: a notification can be read on a locked phone.
 */
import { can, ROLES, type ExpiryAlert, type LowStockAlert, type PlaceStockAlert } from '@vednan/shared';
import { and, asc, count, desc, eq, inArray, notInArray } from 'drizzle-orm';
import { schema as s, type Db, type Tx } from '../db/client.ts';
import type { Handlers } from '../http/route.ts';
import { sha256 } from '../lib/crypto.ts';
import { AppError, invalidState } from '../lib/errors.ts';
import { todayOf } from '../lib/paging.ts';
import { isPushAddress, isPushKey, type Note, type Push } from '../lib/push.ts';
import { expiring, lowStock } from './alerts.ts';
import { audit } from './audit.ts';
import { placeAlerts } from './places.ts';

/* ---------- What there is to tell ---------- */

export interface Alerts {
  low: LowStockAlert[];
  places: PlaceStockAlert[];
  batches: ExpiryAlert[];
}

async function alertsNow(db: Db, now: Date): Promise<Alerts> {
  const today = todayOf(now);
  const [low, places, batches, stocked] = await Promise.all([
    lowStock(db, today),
    placeAlerts(db, today),
    expiring(db, today, 30, true),
    db.selectDistinct({ id: s.stockLevels.productId }).from(s.stockLevels),
  ]);
  // A product that was only just added never had any stock: that is not running out.
  const everHad = new Set(stocked.map((p) => p.id));
  const short = new Set(low.map((a) => a.productId));
  return {
    low: low.filter((a) => everHad.has(a.productId)),
    // What the whole clinic is short of needs reordering, not topping up from another place.
    places: places.filter((a) => everHad.has(a.productId) && !short.has(a.productId)),
    batches,
  };
}

/** Something that ran out is also low: when a little of it comes back, "running low" is not news. */
const lowKeys = (a: LowStockAlert) => [`low:${a.productId}`, ...(a.onHand <= 0 ? [`out:${a.productId}`] : [])];
const placeKeys = (a: PlaceStockAlert) => [`low:${a.productId}:${a.locationId}`, ...(a.onHand <= 0 ? [`out:${a.productId}:${a.locationId}`] : [])];
const batchKeys = (e: ExpiryAlert) => [`${e.daysToExpiry < 0 ? 'expired' : 'soon'}:${e.batchId}`];
const keysOf = (a: Alerts) => [...a.low.flatMap(lowKeys), ...a.places.flatMap(placeKeys), ...a.batches.flatMap(batchKeys)];

/** Makes sent_alerts say what is true now, and returns what was not in it before. */
async function remember(db: Db | Tx, keys: string[]): Promise<Set<string>> {
  return db.transaction(async (tx) => {
    await tx.delete(s.sentAlerts).where(keys.length ? notInArray(s.sentAlerts.key, keys) : undefined);
    if (!keys.length) return new Set<string>();
    // Two servers overlap during an update: only one of them gets a key back.
    const added = await tx.insert(s.sentAlerts).values(keys.map((key) => ({ key }))).onConflictDoNothing().returning({ key: s.sentAlerts.key });
    return new Set(added.map((a) => a.key));
  });
}

/* ---------- In words ---------- */

const MOST_NAMES = 3;
const MOST_LETTERS = 280;

/** "A", "A and B", "A, B and 4 more". */
function list(names: string[]) {
  const all = [...new Set(names)];
  const shown = all.length > MOST_NAMES ? [...all.slice(0, MOST_NAMES - 1), `${all.length - MOST_NAMES + 1} more`] : all;
  return shown.length === 1 ? shown[0]! : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}
const are = (names: string[]) => `${list(names)} ${new Set(names).size === 1 ? 'is' : 'are'}`;
const cut = (text: string) => (text.length > MOST_LETTERS ? `${text.slice(0, MOST_LETTERS - 1).trimEnd()}…` : text);
const dayMonth = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const stock = (view: string) => `/app/stock?view=${view}`;

function stockNote(low: LowStockAlert[], places: PlaceStockAlert[]): Note | null {
  const [first] = low;
  const [place] = places;
  if (low.length + places.length === 0) return null;
  if (first && low.length + places.length === 1) {
    const left = first.onHand <= 0 ? 'None left at the clinic.' : `${first.onHand} left at the clinic, reorder at ${first.reorderLevel}.`;
    return { title: `${first.productName} is ${first.onHand <= 0 ? 'out of stock' : 'running low'}`, body: [left, first.lastSupplierName && `Last bought from ${first.lastSupplierName}.`].filter(Boolean).join(' '), url: stock('low') };
  }
  if (place && low.length + places.length === 1) {
    const left = place.onHand <= 0 ? 'None left there.' : `${place.onHand} left there, keep above ${place.minLevel}.`;
    return { title: `Top up ${place.locationName}: ${place.productName}`, body: `${left} ${place.fromLocationName ? `${place.fromLocationName} has some.` : 'None at the other places, so reorder.'}`, url: stock('topup') };
  }
  const names = (rows: { productName: string }[]) => rows.map((r) => r.productName);
  const out = names(low.filter((a) => a.onHand <= 0));
  const running = names(low.filter((a) => a.onHand > 0));
  const where = [...new Set(places.map((p) => p.locationName))];
  const products = new Set([...low, ...places].map((a) => a.productId)).size;
  return {
    title: products === 1 ? `${[...low, ...places][0]!.productName} needs attention` : `${products} products need attention`,
    body: [out.length && `${are(out)} out of stock.`, running.length && `${are(running)} running low.`, ...where.map((w) => `Top up ${w}: ${list(names(places.filter((p) => p.locationName === w)))}.`)].filter(Boolean).join(' '),
    url: stock(low.length ? 'low' : 'topup'),
  };
}

function batchNote(batches: ExpiryAlert[]): Note | null {
  const [first] = batches;
  if (!first) return null;
  const isPast = (e: ExpiryAlert) => e.daysToExpiry < 0;
  const url = stock('expiring');
  const line = (e: ExpiryAlert) => `${e.productName}, batch ${e.batchNo}, ${isPast(e) ? 'expired' : 'expires'} ${dayMonth(e.expiryDate)}.`;
  if (batches.length === 1)
    return isPast(first)
      ? { title: `${first.productName} has expired`, body: `Batch ${first.batchNo}, ${first.onHand} left. Take it off the shelf.`, url }
      : { title: `${first.productName} expires ${first.daysToExpiry === 0 ? 'today' : `on ${dayMonth(first.expiryDate)}`}`, body: `Batch ${first.batchNo}, ${first.onHand} left.`, url };
  const past = batches.filter(isPast).length;
  const title = past === 0 ? `${batches.length} batches expire within 30 days` : past === batches.length ? `${past} batches have expired` : `${past} expired, ${batches.length - past} more within 30 days`;
  const shown = batches.slice(0, batches.length > MOST_NAMES ? MOST_NAMES - 1 : MOST_NAMES);
  return { title, body: [...shown.map(line), batches.length > shown.length && `And ${batches.length - shown.length} more.`].filter(Boolean).join(' '), url };
}

/** At most two notifications, however much is new: one about stock and one about expiry dates. */
export function notesFor(alerts: Alerts, isNew: (key: string) => boolean): Note[] {
  const low = alerts.low.filter((a) => lowKeys(a).some(isNew));
  const places = alerts.places.filter((a) => placeKeys(a).some(isNew));
  const batches = alerts.batches.filter((e) => batchKeys(e).some(isNew));
  return [stockNote(low, places), batchNote(batches)].filter((n) => n !== null).map((n) => ({ ...n, title: cut(n.title), body: cut(n.body) }));
}

/* ---------- Sending ---------- */

const ALLOWED = ROLES.filter((r) => can(r, 'stock.view'));

/** Tells every phone what is new. Safe to call at any time, and from two servers at once. Returns how many got something. */
export async function runPhoneAlerts(db: Db, push: Push, now = new Date()): Promise<number> {
  const phones = await db
    .select({ id: s.pushSubscriptions.id, endpoint: s.pushSubscriptions.endpoint, p256dh: s.pushSubscriptions.p256dh, auth: s.pushSubscriptions.auth })
    .from(s.pushSubscriptions)
    .innerJoin(s.users, eq(s.users.id, s.pushSubscriptions.userId))
    .where(and(eq(s.users.isActive, true), inArray(s.users.role, ALLOWED)));
  if (!phones.length) return 0;
  const alerts = await alertsNow(db, now);
  const added = await remember(db, keysOf(alerts));
  const notes = notesFor(alerts, (key) => added.has(key));
  if (!notes.length) return 0;

  const results = await Promise.all(phones.map(async (phone) => ({ id: phone.id, got: await Promise.all(notes.map((note) => push.send(phone, note, now))) })));
  const gone = results.filter((r) => r.got.includes('gone')).map((r) => r.id);
  if (gone.length) await db.delete(s.pushSubscriptions).where(inArray(s.pushSubscriptions.id, gone));
  const sent = results.filter((r) => r.got.includes('sent')).length;
  // No phone could be reached, so nobody knows yet: the next run tries again.
  if (!sent && results.some((r) => r.got.includes('failed'))) await db.delete(s.sentAlerts).where(inArray(s.sentAlerts.key, [...added]));
  return sent;
}

/* ---------- Switching it on and off ---------- */

/** More than anyone uses. The oldest makes room, for example after years of new phones. */
const MOST_PHONES = 10;

/** Someone lost their phone, or their access was removed: nothing may arrive there any more. */
export const forgetPhones = (db: Db | Tx, userId: string) => db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.userId, userId));

export const phoneAlertHandlers: Handlers = {
  phoneAlerts: async ({ query, ctx }) => {
    const found = query.phone ? await ctx.db.select({ id: s.pushSubscriptions.id }).from(s.pushSubscriptions).where(eq(s.pushSubscriptions.endpointHash, query.phone)) : [];
    return { publicKey: ctx.push.publicKey, on: found.length > 0 };
  },

  turnOnPhoneAlerts: async ({ body, ctx }) => {
    if (!isPushAddress(body.endpoint) || !isPushKey(body.keys.p256dh)) throw new AppError('VALIDATION_FAILED', 400, 'Notifications do not work in this browser. Use Chrome, Edge, Firefox or Safari.');
    const me = ctx.auth!.user.id;
    const [{ phones } = { phones: 0 }] = await ctx.db.select({ phones: count() }).from(s.pushSubscriptions);
    // The first phone starts with what is in the bell now, instead of being told all of it at once.
    if (!phones) await remember(ctx.db, keysOf(await alertsNow(ctx.db, ctx.now)));
    const phone = { userId: me, endpoint: body.endpoint, endpointHash: sha256(body.endpoint), ...body.keys, createdAt: ctx.now.toISOString() };
    await ctx.db.transaction(async (tx) => {
      const [known] = await tx.select({ userId: s.pushSubscriptions.userId }).from(s.pushSubscriptions).where(eq(s.pushSubscriptions.endpointHash, phone.endpointHash)).for('update');
      await tx.insert(s.pushSubscriptions).values(phone).onConflictDoUpdate({ target: s.pushSubscriptions.endpointHash, set: phone });
      const mine = await tx.select({ id: s.pushSubscriptions.id }).from(s.pushSubscriptions).where(eq(s.pushSubscriptions.userId, me)).orderBy(desc(s.pushSubscriptions.createdAt), asc(s.pushSubscriptions.id));
      const tooMany = mine.slice(MOST_PHONES).map((p) => p.id);
      if (tooMany.length) await tx.delete(s.pushSubscriptions).where(inArray(s.pushSubscriptions.id, tooMany));
      if (known?.userId !== me) await audit({ ...ctx, db: tx }, 'update', 'user', me, null, { phoneAlerts: true });
    });
    return { ok: true };
  },

  /** Whoever holds the phone may switch it off, also when a colleague switched it on. */
  turnOffPhoneAlerts: async ({ body, ctx }) => {
    const removed = await ctx.db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.endpointHash, body.phone)).returning({ id: s.pushSubscriptions.id });
    if (removed.length) await audit(ctx, 'update', 'user', ctx.auth!.user.id, null, { phoneAlerts: false });
    return { ok: true };
  },

  testPhoneAlerts: async ({ body, ctx }) => {
    const [phone] = await ctx.db.select().from(s.pushSubscriptions).where(eq(s.pushSubscriptions.endpointHash, body.phone));
    const result = phone ? await ctx.push.send(phone, { title: 'Notifications work', body: 'New alerts from the bell will arrive here like this, also when Vednan is closed.', url: '/app/stock', tag: 'test' }, ctx.now) : 'gone';
    if (result === 'gone') {
      if (phone) await ctx.db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, phone.id));
      throw invalidState('This phone stopped taking notifications. Switch it off and on again.');
    }
    if (result === 'failed') throw invalidState('The notification could not be sent. Try again in a few minutes.');
    return { ok: true };
  },
};
