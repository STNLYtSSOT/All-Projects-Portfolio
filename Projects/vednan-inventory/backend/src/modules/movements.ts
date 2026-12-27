/**
 * Stock leaving and moving: issues (earliest expiry first), transfers between
 * locations, and adjustments that only touch stock once an administrator
 * approves them (never the person who asked).
 *
 * Each write locks the stock rows it reads (SELECT … FOR UPDATE), so two people
 * issuing the last box at the same moment cannot both succeed. The ledger
 * trigger refuses stock going below zero in any case.
 */
import { allocateFefo, expiryStatus, type Adjustment, type Issue, type IssueLineInput, type Transfer } from '@vednan/shared';
import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { schema as s, type Db, type Tx } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { AppError, forbidden, invalidState, notFound } from '../lib/errors.ts';
import { iso, isoOrNull, like, nextDay } from '../lib/paging.ts';
import { audit } from './audit.ts';
import { inTx } from './purchasing.ts';

type Q = Db | Tx;
const insufficient = (message: string) => new AppError('INSUFFICIENT_STOCK', 409, message);

async function activeLocation(db: Q, id: string) {
  const [loc] = await db.select().from(s.locations).where(eq(s.locations.id, id));
  if (!loc) throw notFound('Location');
  if (!loc.isActive) throw invalidState(`${loc.name} is closed`);
  return loc;
}

/* ---------- Issues ---------- */

/** Batches of the products at a location with stock; locked when inside a transaction. */
async function stockAt(db: Q, locationId: string, productIds: string[], lock: boolean) {
  if (!productIds.length) return [];
  const q = db
    .select({ batchId: s.batches.id, batchNo: s.batches.batchNo, expiryDate: s.batches.expiryDate, productId: s.batches.productId, onHand: s.stockLevels.onHand })
    .from(s.stockLevels)
    .innerJoin(s.batches, eq(s.batches.id, s.stockLevels.batchId))
    .where(and(eq(s.stockLevels.locationId, locationId), inArray(s.stockLevels.productId, productIds), sql`${s.stockLevels.onHand} > 0`));
  // Always locked in the same order, so two people issuing the same medicines never wait for each other.
  return lock ? q.orderBy(s.stockLevels.batchId).for('update', { of: s.stockLevels }) : q;
}

async function planIssue(db: Q, today: string, locationId: string, lines: IssueLineInput[], lock: boolean) {
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const products = await db.select({ id: s.products.id, name: s.products.name, strength: s.products.strength }).from(s.products).where(inArray(s.products.id, productIds));
  const stock = await stockAt(db, locationId, productIds, lock);
  // Two lines for the same product must not both take the same units.
  const left = new Map(stock.map((b) => [b.batchId, b.onHand]));
  return lines.map((line, i) => {
    const product = products.find((p) => p.id === line.productId);
    if (!product) throw new AppError('VALIDATION_FAILED', 400, 'Some products were not found', { [`lines.${i}.productId`]: ['Unknown product'] });
    let candidates = stock.filter((b) => b.productId === line.productId).map((b) => ({ ...b, onHand: left.get(b.batchId) ?? 0 }));
    if (line.batchId) candidates = candidates.filter((b) => b.batchId === line.batchId);
    const r = allocateFefo(candidates, line.qty, today);
    for (const a of r.allocations) left.set(a.batch.batchId, (left.get(a.batch.batchId) ?? 0) - a.qty);
    return { line, product, ...r };
  });
}

const issueSelect = (db: Q) =>
  db
    .select({ i: s.issues, locationName: s.locations.name })
    .from(s.issues)
    .innerJoin(s.locations, eq(s.locations.id, s.issues.locationId));

async function issueViews(db: Q, rows: { i: typeof s.issues.$inferSelect; locationName: string }[]): Promise<Issue[]> {
  if (!rows.length) return [];
  const lines = await db
    .select({ l: s.issueLines, productId: s.batches.productId, productName: s.products.name, batchNo: s.batches.batchNo, expiryDate: s.batches.expiryDate })
    .from(s.issueLines)
    .innerJoin(s.batches, eq(s.batches.id, s.issueLines.batchId))
    .innerJoin(s.products, eq(s.products.id, s.batches.productId))
    .where(inArray(s.issueLines.issueId, rows.map((r) => r.i.id)));
  return rows.map(({ i, locationName }) => ({
    id: i.id,
    locationId: i.locationId,
    locationName,
    issuedTo: i.issuedTo,
    purpose: i.purpose,
    issuedAt: iso(i.issuedAt),
    createdAt: iso(i.createdAt),
    updatedAt: iso(i.updatedAt),
    createdBy: i.createdBy,
    lines: lines.filter((x) => x.l.issueId === i.id).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.batchNo.localeCompare(b.batchNo)).map(({ l, ...names }) => ({ id: l.id, batchId: l.batchId, qty: l.qty, ...names })),
  }));
}

/* ---------- Transfers ---------- */

const toPlace = alias(s.locations, 'to_place');

async function transferViews(db: Q, where: SQL | undefined, page?: { limit: number; offset: number }): Promise<Transfer[]> {
  const q = db
    .select({ t: s.transfers, fromLocationName: s.locations.name, toLocationName: toPlace.name, createdByName: s.users.name })
    .from(s.transfers)
    .innerJoin(s.locations, eq(s.locations.id, s.transfers.fromLocationId))
    .innerJoin(toPlace, eq(toPlace.id, s.transfers.toLocationId))
    .leftJoin(s.users, eq(s.users.id, s.transfers.createdBy))
    .where(where)
    .orderBy(sql`${s.transfers.createdAt} DESC`, sql`${s.transfers.id}`);
  const rows = page ? await q.limit(page.limit).offset(page.offset) : await q;
  if (!rows.length) return [];
  const lines = await db
    .select({ transferId: s.transferLines.transferId, batchId: s.transferLines.batchId, qty: s.transferLines.qty, batchNo: s.batches.batchNo, productId: s.batches.productId, productName: s.products.name })
    .from(s.transferLines)
    .innerJoin(s.batches, eq(s.batches.id, s.transferLines.batchId))
    .innerJoin(s.products, eq(s.products.id, s.batches.productId))
    .where(inArray(s.transferLines.transferId, rows.map((r) => r.t.id)))
    .orderBy(s.products.name, s.batches.expiryDate);
  return rows.map(({ t, ...names }) => ({
    ...t,
    ...names,
    createdAt: iso(t.createdAt),
    updatedAt: iso(t.updatedAt),
    lines: lines.filter((l) => l.transferId === t.id).map(({ transferId: _t, ...l }) => l),
  }));
}

/* ---------- Adjustments ---------- */

async function adjustmentViews(db: Q, where: SQL | undefined, page?: { limit: number; offset: number }): Promise<Adjustment[]> {
  const q = db
    .select({ a: s.stockAdjustments, locationName: s.locations.name, batchNo: s.batches.batchNo, productId: s.batches.productId, productName: s.products.name, requestedByName: s.users.name })
    .from(s.stockAdjustments)
    .innerJoin(s.locations, eq(s.locations.id, s.stockAdjustments.locationId))
    .innerJoin(s.batches, eq(s.batches.id, s.stockAdjustments.batchId))
    .innerJoin(s.products, eq(s.products.id, s.batches.productId))
    .leftJoin(s.users, eq(s.users.id, s.stockAdjustments.createdBy))
    .where(where)
    .orderBy(sql`${s.stockAdjustments.createdAt} DESC`, sql`${s.stockAdjustments.id}`);
  const rows = page ? await q.limit(page.limit).offset(page.offset) : await q;
  return rows.map(({ a, ...names }) => ({
    ...a,
    ...names,
    decidedAt: isoOrNull(a.decidedAt),
    createdAt: iso(a.createdAt),
    updatedAt: iso(a.updatedAt),
  }));
}

async function oneAdjustment(db: Q, id: string) {
  const [a] = await adjustmentViews(db, eq(s.stockAdjustments.id, id));
  if (!a) throw notFound('Adjustment');
  return a;
}

async function decide(ctx: Ctx, id: string, approve: boolean, note: string | null | undefined) {
  const userId = ctx.auth!.user.id;
  await inTx(ctx, async (tx) => {
    const [a] = await tx.db.select().from(s.stockAdjustments).where(eq(s.stockAdjustments.id, id)).for('update');
    if (!a) throw notFound('Adjustment');
    if (a.status !== 'pending') throw invalidState(`Already ${a.status}`);
    if (a.createdBy === userId) throw forbidden(approve ? 'Someone else must approve your own request' : 'Someone else must decide on your own request');
    if (approve) {
      const [batch] = await tx.db.select({ productId: s.batches.productId }).from(s.batches).where(eq(s.batches.id, a.batchId));
      await tx.db.insert(s.stockMovements).values({
        batchId: a.batchId,
        productId: batch!.productId,
        locationId: a.locationId,
        qty: a.qtyChange,
        type: a.type,
        reason: a.reason,
        refType: 'adjustment',
        refId: a.id,
        movedAt: ctx.now.toISOString(),
        createdBy: userId,
      });
    }
    const [after] = await tx.db
      .update(s.stockAdjustments)
      .set({ status: approve ? 'approved' : 'rejected', decidedBy: userId, decidedAt: ctx.now.toISOString(), decisionNote: note ?? null })
      .where(eq(s.stockAdjustments.id, id))
      .returning();
    await audit(tx, approve ? 'approve' : 'reject', 'adjustment', id, a, after);
  });
  return oneAdjustment(ctx.db, id);
}

export const movementHandlers: Handlers = {
  previewIssue: async ({ body, ctx }) => {
    const today = ctx.now.toISOString().slice(0, 10);
    await activeLocation(ctx.db, body.locationId);
    const plan = await planIssue(ctx.db, today, body.locationId, body.lines, false);
    return {
      lines: plan.map((p) => {
        const soon = p.allocations.find((a) => expiryStatus(a.batch.expiryDate, today) === 'within_30');
        return {
          productId: p.product.id,
          productName: p.product.name,
          requested: p.line.qty,
          available: p.available,
          allocations: p.allocations.map((a) => ({ batchId: a.batch.batchId, batchNo: a.batch.batchNo, expiryDate: a.batch.expiryDate, expiryStatus: expiryStatus(a.batch.expiryDate, today), qty: a.qty })),
          ok: p.shortBy === 0,
          warning: p.skippedExpired > 0 ? `${p.skippedExpired} expired units were skipped` : soon ? `Batch ${soon.batch.batchNo} expires within 30 days` : null,
        };
      }),
    };
  },

  createIssue: async ({ body, ctx }) => {
    const userId = ctx.auth!.user.id;
    const today = ctx.now.toISOString().slice(0, 10);
    if (body.issuedAt && Date.parse(body.issuedAt) > ctx.now.getTime() + 5 * 60_000)
      throw new AppError('VALIDATION_FAILED', 400, 'The issue time is in the future', { issuedAt: ['Cannot be in the future'] });
    const id = await inTx(ctx, async (tx) => {
      await activeLocation(tx.db, body.locationId);
      const plan = await planIssue(tx.db, today, body.locationId, body.lines, true);
      const short = plan.filter((p) => p.shortBy > 0);
      if (short.length) throw insufficient(short.map((p) => `${p.product.name}: ${p.available} available, ${p.line.qty} requested`).join('; '));
      const issuedAt = body.issuedAt ?? ctx.now.toISOString();
      const [issue] = await tx.db.insert(s.issues).values({ locationId: body.locationId, issuedTo: body.issuedTo, purpose: body.purpose ?? null, issuedAt, createdBy: userId }).returning();
      const lines = plan.flatMap((p) => p.allocations.map((a) => ({ batchId: a.batch.batchId, productId: p.product.id, qty: a.qty })));
      await tx.db.insert(s.issueLines).values(lines.map((l) => ({ issueId: issue!.id, batchId: l.batchId, qty: l.qty })));
      await tx.db.insert(s.stockMovements).values(
        lines.map((l) => ({ batchId: l.batchId, productId: l.productId, locationId: body.locationId, qty: -l.qty, type: 'issue' as const, refType: 'issue' as const, refId: issue!.id, movedAt: issuedAt, createdBy: userId })),
      );
      await audit(tx, 'create', 'issue', issue!.id, null, { issuedTo: body.issuedTo, purpose: body.purpose ?? null, lines });
      return issue!.id;
    });
    const [view] = await issueViews(ctx.db, await issueSelect(ctx.db).where(eq(s.issues.id, id)));
    return view!;
  },

  listIssues: async ({ query, ctx }) => {
    const where = and(
      query.locationId ? eq(s.issues.locationId, query.locationId) : undefined,
      query.from ? sql`${s.issues.issuedAt} >= ${`${query.from}T00:00:00Z`}` : undefined,
      query.to ? sql`${s.issues.issuedAt} < ${nextDay(query.to)}` : undefined,
      query.q ? sql`(${s.issues.issuedTo} ILIKE ${like(query.q)} OR ${s.issues.purpose} ILIKE ${like(query.q)})` : undefined,
    );
    const [{ total } = { total: 0 }] = await ctx.db.select({ total: sql<number>`count(*)::int` }).from(s.issues).where(where);
    const rows = await issueSelect(ctx.db)
      .where(where)
      .orderBy(sql`${s.issues.issuedAt} DESC`, sql`${s.issues.id}`)
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
    return { data: await issueViews(ctx.db, rows), page: query.page, limit: query.limit, total: Number(total) };
  },

  listTransfers: async ({ query, ctx }) => {
    const where = and(
      query.locationId ? or(eq(s.transfers.fromLocationId, query.locationId), eq(s.transfers.toLocationId, query.locationId)) : undefined,
      query.from ? sql`${s.transfers.createdAt} >= ${`${query.from}T00:00:00Z`}` : undefined,
      query.to ? sql`${s.transfers.createdAt} < ${nextDay(query.to)}` : undefined,
      query.q ? sql`${s.transfers.notes} ILIKE ${like(query.q)}` : undefined,
    );
    const [{ total } = { total: 0 }] = await ctx.db.select({ total: sql<number>`count(*)::int` }).from(s.transfers).where(where);
    return { data: await transferViews(ctx.db, where, { limit: query.limit, offset: (query.page - 1) * query.limit }), page: query.page, limit: query.limit, total: Number(total) };
  },

  createTransfer: async ({ body, ctx }) => {
    const userId = ctx.auth!.user.id;
    const id = await inTx(ctx, async (tx) => {
      await activeLocation(tx.db, body.fromLocationId);
      await activeLocation(tx.db, body.toLocationId);
      const ids = [...new Set(body.lines.map((l) => l.batchId))];
      const batches = await tx.db.select({ id: s.batches.id, batchNo: s.batches.batchNo, productId: s.batches.productId }).from(s.batches).where(inArray(s.batches.id, ids));
      const levels = await tx.db
        .select({ batchId: s.stockLevels.batchId, onHand: s.stockLevels.onHand })
        .from(s.stockLevels)
        .where(and(eq(s.stockLevels.locationId, body.fromLocationId), inArray(s.stockLevels.batchId, ids)))
        .orderBy(s.stockLevels.batchId)
        .for('update');
      const need = new Map<string, number>();
      for (const l of body.lines) need.set(l.batchId, (need.get(l.batchId) ?? 0) + l.qty);
      for (const [batchId, qty] of need) {
        const b = batches.find((x) => x.id === batchId);
        if (!b) throw notFound('Batch');
        const have = levels.find((x) => x.batchId === batchId)?.onHand ?? 0;
        if (have < qty) throw insufficient(`Batch ${b.batchNo} has only ${have} there`);
      }
      const [t] = await tx.db.insert(s.transfers).values({ fromLocationId: body.fromLocationId, toLocationId: body.toLocationId, notes: body.notes ?? null, createdBy: userId }).returning();
      await tx.db.insert(s.transferLines).values(body.lines.map((l) => ({ transferId: t!.id, batchId: l.batchId, qty: l.qty })));
      const movedAt = ctx.now.toISOString();
      await tx.db.insert(s.stockMovements).values(
        body.lines.flatMap((l) => {
          const productId = batches.find((b) => b.id === l.batchId)!.productId;
          const base = { batchId: l.batchId, productId, refType: 'transfer' as const, refId: t!.id, movedAt, createdBy: userId, reason: body.notes ?? null };
          return [
            { ...base, locationId: body.fromLocationId, qty: -l.qty, type: 'transfer_out' as const },
            { ...base, locationId: body.toLocationId, qty: l.qty, type: 'transfer_in' as const },
          ];
        }),
      );
      await audit(tx, 'create', 'transfer', t!.id, null, { ...t, lines: body.lines });
      return t!.id;
    });
    return (await transferViews(ctx.db, eq(s.transfers.id, id)))[0]!;
  },

  listAdjustments: async ({ query, ctx }) => {
    const where = and(
      query.status ? eq(s.stockAdjustments.status, query.status) : undefined,
      query.from ? sql`${s.stockAdjustments.createdAt} >= ${`${query.from}T00:00:00Z`}` : undefined,
      query.to ? sql`${s.stockAdjustments.createdAt} < ${nextDay(query.to)}` : undefined,
      query.q ? sql`(${s.products.name} ILIKE ${like(query.q)} OR ${s.stockAdjustments.reason} ILIKE ${like(query.q)})` : undefined,
    );
    const [{ total } = { total: 0 }] = await ctx.db
      .select({ total: sql<number>`count(*)::int` })
      .from(s.stockAdjustments)
      .innerJoin(s.batches, eq(s.batches.id, s.stockAdjustments.batchId))
      .innerJoin(s.products, eq(s.products.id, s.batches.productId))
      .where(where);
    const data = await adjustmentViews(ctx.db, where, { limit: query.limit, offset: (query.page - 1) * query.limit });
    return { data, page: query.page, limit: query.limit, total: Number(total) };
  },

  createAdjustment: async ({ body, ctx }) => {
    const id = await inTx(ctx, async (tx) => {
      await activeLocation(tx.db, body.locationId);
      const [batch] = await tx.db.select({ id: s.batches.id }).from(s.batches).where(eq(s.batches.id, body.batchId));
      if (!batch) throw notFound('Batch');
      if (body.qtyChange < 0) {
        const [lvl] = await tx.db.select({ onHand: s.stockLevels.onHand }).from(s.stockLevels).where(and(eq(s.stockLevels.batchId, body.batchId), eq(s.stockLevels.locationId, body.locationId)));
        if ((lvl?.onHand ?? 0) + body.qtyChange < 0) throw insufficient('Not enough of this batch at that location');
      }
      const [a] = await tx.db.insert(s.stockAdjustments).values({ ...body, createdBy: ctx.auth!.user.id }).returning();
      await audit(tx, 'create', 'adjustment', a!.id, null, a);
      return a!.id;
    });
    return oneAdjustment(ctx.db, id);
  },

  approveAdjustment: async ({ params, body, ctx }) => decide(ctx, params.id, true, body.note),
  rejectAdjustment: async ({ params, body, ctx }) => decide(ctx, params.id, false, body.note),
};
