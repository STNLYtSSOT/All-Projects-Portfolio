/**
 * Stock at each place: the main store, the pharmacy counter, a ward. How much of a
 * product is usable there, the minimum the clinic wants to keep there, and which
 * places need topping up from another.
 */
import { placeStatus, stockStatus, type PlaceStockAlert, type ProductPlace } from '@vednan/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { schema as s, type Db, type Tx } from '../db/client.ts';
import type { Ctx } from '../http/route.ts';
import { notFound } from '../lib/errors.ts';
import { audit } from './audit.ts';

type Q = Db | Tx;

export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const out = new Map<string, T[]>();
  for (const r of rows) out.set(key(r), [...(out.get(key(r)) ?? []), r]);
  return out;
}

/** Usable stock per product and place. A place that ran out stays listed with 0. */
export async function placeLevels(db: Q, today: string, productId?: string) {
  const rows = await db
    .select({
      productId: s.stockLevels.productId,
      locationId: s.stockLevels.locationId,
      locationName: s.locations.name,
      onHand: sql<number>`coalesce(sum(${s.stockLevels.onHand}) filter (where ${s.batches.expiryDate} >= ${today}), 0)::int`,
    })
    .from(s.stockLevels)
    .innerJoin(s.batches, eq(s.batches.id, s.stockLevels.batchId))
    .innerJoin(s.locations, eq(s.locations.id, s.stockLevels.locationId))
    .where(productId ? eq(s.stockLevels.productId, productId) : undefined)
    .groupBy(s.stockLevels.productId, s.stockLevels.locationId, s.locations.name, s.locations.createdAt)
    .orderBy(asc(s.locations.createdAt));
  return rows.map((r) => ({ ...r, onHand: Number(r.onHand) }));
}

export const minimums = (db: Q, productId?: string) =>
  db
    .select({ productId: s.locationMinimums.productId, locationId: s.locationMinimums.locationId, minLevel: s.locationMinimums.minLevel })
    .from(s.locationMinimums)
    .where(productId ? eq(s.locationMinimums.productId, productId) : undefined);

const openPlaces = (db: Q) => db.select().from(s.locations).where(eq(s.locations.isActive, true)).orderBy(asc(s.locations.createdAt));

export async function productPlaces(db: Q, today: string, productId: string): Promise<ProductPlace[]> {
  const [places, levels, mins] = await Promise.all([openPlaces(db), placeLevels(db, today, productId), minimums(db, productId)]);
  return places.map((l) => {
    const onHand = levels.find((x) => x.locationId === l.id)?.onHand ?? 0;
    const minLevel = mins.find((x) => x.locationId === l.id)?.minLevel ?? null;
    return { locationId: l.id, locationName: l.name, locationType: l.type, onHand, minLevel, status: stockStatus(onHand, minLevel ?? 0) };
  });
}

export async function setMinimum(ctx: Ctx, productId: string, locationId: string, minLevel: number | null) {
  const [place] = await ctx.db.select({ id: s.locations.id }).from(s.locations).where(eq(s.locations.id, locationId));
  if (!place) throw notFound('Location');
  const key = and(eq(s.locationMinimums.productId, productId), eq(s.locationMinimums.locationId, locationId));
  await ctx.db.transaction(async (tx) => {
    const [before] = await tx.select().from(s.locationMinimums).where(key).for('update');
    if ((before?.minLevel ?? null) === minLevel) return;
    if (minLevel === null) await tx.delete(s.locationMinimums).where(key);
    else
      await tx
        .insert(s.locationMinimums)
        .values({ productId, locationId, minLevel, createdBy: ctx.auth!.user.id })
        .onConflictDoUpdate({ target: [s.locationMinimums.productId, s.locationMinimums.locationId], set: { minLevel, updatedAt: ctx.now.toISOString() } });
    await audit({ ...ctx, db: tx }, 'update', 'product', productId, { locationId, minLevel: before?.minLevel ?? null }, { locationId, minLevel });
  });
}

/** Places that need topping up, emptiest first. */
export async function placeAlerts(db: Db, today: string): Promise<PlaceStockAlert[]> {
  const [places, levels, mins, products] = await Promise.all([
    openPlaces(db),
    placeLevels(db, today),
    minimums(db),
    db.select({ id: s.products.id, name: s.products.name, strength: s.products.strength, unit: s.products.unit }).from(s.products).where(eq(s.products.isActive, true)),
  ]);
  const levelsOf = groupBy(levels, (l) => l.productId);
  const minsOf = groupBy(mins, (m) => m.productId);
  const out: PlaceStockAlert[] = [];
  for (const p of products) {
    const here = levelsOf.get(p.id) ?? [];
    for (const place of places) {
      const level = here.find((l) => l.locationId === place.id);
      const minLevel = minsOf.get(p.id)?.find((m) => m.locationId === place.id)?.minLevel ?? null;
      if (!level && minLevel === null) continue; // never kept there
      const others = here.filter((l) => l.locationId !== place.id && l.onHand > 0 && places.some((x) => x.id === l.locationId)).sort((a, b) => b.onHand - a.onHand);
      const onHand = level?.onHand ?? 0;
      const elsewhere = others.reduce((n, l) => n + l.onHand, 0);
      const status = placeStatus({ onHand, minLevel, elsewhere, isPharmacy: place.type === 'pharmacy' });
      if (status === 'ok') continue;
      out.push({
        productId: p.id,
        productName: [p.name, p.strength].filter(Boolean).join(' '),
        unit: p.unit,
        locationId: place.id,
        locationName: place.name,
        onHand,
        minLevel,
        status,
        elsewhere,
        fromLocationId: others[0]?.locationId ?? null,
        fromLocationName: others[0]?.locationName ?? null,
      });
    }
  }
  return out.sort((a, b) => a.onHand / Math.max(1, a.minLevel ?? 1) - b.onHand / Math.max(1, b.minLevel ?? 1) || a.productName.localeCompare(b.productName));
}
