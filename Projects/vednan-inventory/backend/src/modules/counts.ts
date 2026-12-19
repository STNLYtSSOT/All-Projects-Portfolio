/**
 * Stock counts: start (snapshot what the system expects on the shelf), enter
 * what was counted, submit, and have someone else approve. Approval posts one
 * `adjust` movement per batch that differs.
 *
 * The difference is worked out against the stock at the moment the count was
 * submitted, not the snapshot, so anything issued or received while people were
 * counting is not counted twice.
 */
import { addMoney, multiplyMoney, type StockCountDetail } from '@vednan/shared';
import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { schema as s, type Db, type Tx } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { AppError, forbidden, invalidState, notFound } from '../lib/errors.ts';
import { iso, isoOrNull, like } from '../lib/paging.ts';
import { audit } from './audit.ts';
import { inTx } from './purchasing.ts';

type Q = Db | Tx;
type CountRow = typeof s.stockCounts.$inferSelect;

async function countViews(db: Q, counts: (CountRow & { locationName: string })[], withLines: boolean): Promise<StockCountDetail[]> {
  if (!counts.length) return [];
  const lines = await db
    .select({ l: s.stockCountLines, batchNo: s.batches.batchNo, productId: s.batches.productId, productName: s.products.name, expiryDate: s.batches.expiryDate, unitCost: s.batches.unitCost })
    .from(s.stockCountLines)
    .innerJoin(s.batches, eq(s.batches.id, s.stockCountLines.batchId))
    .innerJoin(s.products, eq(s.products.id, s.batches.productId))
    .where(inArray(s.stockCountLines.countId, counts.map((c) => c.id)))
    .orderBy(asc(s.products.name), asc(s.batches.expiryDate), asc(s.batches.batchNo));
  return counts.map((c) => {
    const mine = lines.filter((x) => x.l.countId === c.id);
    const view = mine.map(({ l, unitCost: _u, ...b }) => ({
      id: l.id,
      batchId: l.batchId,
      ...b,
      expected: l.expected,
      counted: l.counted,
      difference: l.counted === null ? null : l.counted - l.expected,
    }));
    return {
      id: c.id,
      locationId: c.locationId,
      locationName: c.locationName,
      status: c.status,
      notes: c.notes,
      countedAt: isoOrNull(c.countedAt),
      submittedBy: c.submittedBy,
      approvedBy: c.approvedBy,
      approvedAt: isoOrNull(c.approvedAt),
      lineCount: mine.length,
      linesCounted: mine.filter((x) => x.l.counted !== null).length,
      varianceValue: addMoney('0', ...mine.filter((x) => x.l.counted !== null && x.l.counted !== x.l.expected).map((x) => multiplyMoney(x.unitCost, x.l.counted! - x.l.expected))),
      createdAt: iso(c.createdAt),
      updatedAt: iso(c.updatedAt),
      createdBy: c.createdBy,
      lines: withLines ? view : [],
    };
  });
}

const countSelect = (db: Q) =>
  db
    .select({ c: s.stockCounts, locationName: s.locations.name })
    .from(s.stockCounts)
    .innerJoin(s.locations, eq(s.locations.id, s.stockCounts.locationId));

async function oneCount(db: Q, id: string) {
  const [row] = await countSelect(db).where(eq(s.stockCounts.id, id));
  if (!row) throw notFound('Count');
  const [view] = await countViews(db, [{ ...row.c, locationName: row.locationName }], true);
  return view!;
}

async function lockCount(tx: Tx, id: string) {
  const [c] = await tx.select().from(s.stockCounts).where(eq(s.stockCounts.id, id)).for('update');
  if (!c) throw notFound('Count');
  return c;
}

const requireDraft = (c: CountRow) => {
  if (c.status !== 'draft') throw invalidState('Only draft counts can be changed');
};

export const countHandlers: Handlers = {
  listCounts: async ({ query, ctx }) => {
    const where: SQL | undefined = and(
      query.status ? eq(s.stockCounts.status, query.status) : undefined,
      query.locationId ? eq(s.stockCounts.locationId, query.locationId) : undefined,
      query.q ? sql`(${s.locations.name} ILIKE ${like(query.q)} OR ${s.stockCounts.notes} ILIKE ${like(query.q)})` : undefined,
    );
    const [{ total } = { total: 0 }] = await ctx.db
      .select({ total: sql<number>`count(*)::int` })
      .from(s.stockCounts)
      .innerJoin(s.locations, eq(s.locations.id, s.stockCounts.locationId))
      .where(where);
    const rows = await countSelect(ctx.db)
      .where(where)
      .orderBy(sql`${s.stockCounts.createdAt} DESC`, sql`${s.stockCounts.id}`)
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
    const data = (await countViews(ctx.db, rows.map((r) => ({ ...r.c, locationName: r.locationName })), false)).map(({ lines: _l, ...c }) => c);
    return { data, page: query.page, limit: query.limit, total: Number(total) };
  },

  createCount: async ({ body, ctx }) => {
    const id = await inTx(ctx, async (tx) => {
      const [loc] = await tx.db.select().from(s.locations).where(eq(s.locations.id, body.locationId));
      if (!loc) throw notFound('Location');
      if (!loc.isActive) throw invalidState(`${loc.name} is closed`);
      const levels = await tx.db
        .select({ batchId: s.stockLevels.batchId, onHand: s.stockLevels.onHand })
        .from(s.stockLevels)
        .innerJoin(s.products, eq(s.products.id, s.stockLevels.productId))
        .where(and(eq(s.stockLevels.locationId, body.locationId), sql`${s.stockLevels.onHand} > 0`, body.categoryId ? eq(s.products.categoryId, body.categoryId) : undefined));
      if (!levels.length) throw invalidState('There is no stock here to count');
      const [c] = await tx.db
        .insert(s.stockCounts)
        .values({ locationId: body.locationId, categoryId: body.categoryId ?? null, notes: body.notes ?? null, createdBy: ctx.auth!.user.id })
        .returning();
      await tx.db.insert(s.stockCountLines).values(levels.map((l) => ({ countId: c!.id, batchId: l.batchId, expected: l.onHand })));
      await audit(tx, 'create', 'count', c!.id, null, { locationId: c!.locationId, lines: levels.length });
      return c!.id;
    });
    return oneCount(ctx.db, id);
  },

  getCount: async ({ params, ctx }) => oneCount(ctx.db, params.id),

  updateCountLines: async ({ params, body, ctx }) => {
    await inTx(ctx, async (tx) => {
      requireDraft(await lockCount(tx.db, params.id));
      const ids = body.lines.map((l) => l.lineId);
      const found = await tx.db.select({ id: s.stockCountLines.id }).from(s.stockCountLines).where(and(eq(s.stockCountLines.countId, params.id), inArray(s.stockCountLines.id, ids)));
      if (found.length !== new Set(ids).size) throw new AppError('VALIDATION_FAILED', 400, 'Some lines are not part of this count', { lines: ['Unknown line'] });
      for (const l of body.lines) await tx.db.update(s.stockCountLines).set({ counted: l.counted }).where(eq(s.stockCountLines.id, l.lineId));
      await tx.db.update(s.stockCounts).set({ updatedAt: ctx.now.toISOString() }).where(eq(s.stockCounts.id, params.id));
    });
    return oneCount(ctx.db, params.id);
  },

  submitCount: async ({ params, ctx }) => {
    await inTx(ctx, async (tx) => {
      const c = await lockCount(tx.db, params.id);
      requireDraft(c);
      const [{ left } = { left: 0 }] = await tx.db
        .select({ left: sql<number>`count(*)::int` })
        .from(s.stockCountLines)
        .where(and(eq(s.stockCountLines.countId, c.id), sql`${s.stockCountLines.counted} IS NULL`));
      if (Number(left) > 0) throw invalidState('Count every line before submitting');
      const [after] = await tx.db
        .update(s.stockCounts)
        .set({ status: 'submitted', countedAt: sql`now()`, submittedBy: ctx.auth!.user.id, approvedBy: null, approvedAt: null })
        .where(eq(s.stockCounts.id, c.id))
        .returning();
      await audit(tx, 'update', 'count', c.id, { status: c.status }, { status: after!.status });
    });
    return oneCount(ctx.db, params.id);
  },

  approveCount: async ({ params, body, ctx }) => {
    const userId = ctx.auth!.user.id;
    await inTx(ctx, async (tx) => {
      const c = await lockCount(tx.db, params.id);
      if (c.status !== 'submitted') throw invalidState('Only submitted counts can be approved');
      if (c.submittedBy === userId) throw forbidden('Someone else must approve your own count');
      // Stock at the moment of submission = stock now minus what moved since.
      const lines = await tx.db
        .select({
          batchId: s.stockCountLines.batchId,
          productId: s.batches.productId,
          counted: s.stockCountLines.counted,
          now: sql<number>`coalesce((SELECT on_hand FROM stock_levels sl WHERE sl.batch_id = ${s.stockCountLines.batchId} AND sl.location_id = ${c.locationId}), 0)::int`,
          since: sql<number>`coalesce((SELECT sum(qty) FROM stock_movements m WHERE m.batch_id = ${s.stockCountLines.batchId} AND m.location_id = ${c.locationId} AND m.created_at > ${c.countedAt}), 0)::int`,
        })
        .from(s.stockCountLines)
        .innerJoin(s.batches, eq(s.batches.id, s.stockCountLines.batchId))
        .where(eq(s.stockCountLines.countId, c.id));
      const moves = lines
        .map((l) => ({ ...l, diff: (l.counted ?? 0) - (Number(l.now) - Number(l.since)) }))
        .filter((l) => l.diff !== 0)
        .map((l) => ({
          batchId: l.batchId,
          productId: l.productId,
          locationId: c.locationId,
          qty: l.diff,
          type: 'adjust' as const,
          reason: body.note ?? 'Stock count',
          refType: 'count' as const,
          refId: c.id,
          movedAt: ctx.now.toISOString(),
          createdBy: userId,
        }));
      if (moves.length) await tx.db.insert(s.stockMovements).values(moves);
      await tx.db
        .update(s.stockCounts)
        .set({ status: 'approved', approvedBy: userId, approvedAt: ctx.now.toISOString(), decisionNote: body.note ?? null })
        .where(eq(s.stockCounts.id, c.id));
      await audit(tx, 'approve', 'count', c.id, { status: 'submitted' }, { status: 'approved', adjustments: moves.map((m) => ({ batchId: m.batchId, qty: m.qty })) });
    });
    return oneCount(ctx.db, params.id);
  },

  rejectCount: async ({ params, body, ctx }) => {
    await inTx(ctx, async (tx) => {
      const c = await lockCount(tx.db, params.id);
      if (c.status !== 'submitted') throw invalidState('Only submitted counts can be sent back');
      if (c.submittedBy === ctx.auth!.user.id) throw forbidden('Someone else must decide on your own count');
      // Sent back for a recount: it becomes a draft again.
      await tx.db
        .update(s.stockCounts)
        .set({ status: 'draft', submittedBy: null, countedAt: null, decisionNote: body.note ?? null, notes: body.note ?? c.notes })
        .where(eq(s.stockCounts.id, c.id));
      await audit(tx, 'reject', 'count', c.id, { status: 'submitted' }, { status: 'draft', note: body.note ?? null });
    });
    return oneCount(ctx.db, params.id);
  },
};
