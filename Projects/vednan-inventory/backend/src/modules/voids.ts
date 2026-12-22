/**
 * Voiding an entry or a payment takes two people: one asks, with a reason, and an
 * administrator who is not that person approves. Until then the record counts as
 * before. Nothing is ever deleted; the request, the decision and the record before
 * and after are all in the audit log.
 */
import type { VoidRequest } from '@vednan/shared';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { schema as s, type Db, type Tx } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { conflict, forbidden, invalidState, notFound } from '../lib/errors.ts';
import { iso, isoOrNull, like, nextDay } from '../lib/paging.ts';
import { audit } from './audit.ts';
import { checkVoidable, inTx, voidInvoice } from './purchasing.ts';

type TxCtx = Parameters<Parameters<typeof inTx>[1]>[0];
const decider = alias(s.users, 'decider');

async function voidRequestViews(db: Db | Tx, where: SQL | undefined, page?: { limit: number; offset: number }): Promise<VoidRequest[]> {
  const q = db
    .select({
      v: s.voidRequests,
      register: s.invoices.register,
      invoiceNo: s.invoices.invoiceNo,
      invoiceDate: s.invoices.invoiceDate,
      total: s.invoices.total,
      supplierName: s.suppliers.name,
      paid: s.payments.amount,
      method: s.payments.method,
      requestedByName: s.users.name,
      decidedByName: decider.name,
    })
    .from(s.voidRequests)
    .innerJoin(s.invoices, eq(s.invoices.id, s.voidRequests.invoiceId))
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
    .leftJoin(s.payments, eq(s.payments.id, s.voidRequests.paymentId))
    .leftJoin(s.users, eq(s.users.id, s.voidRequests.createdBy))
    .leftJoin(decider, eq(decider.id, s.voidRequests.decidedBy))
    .where(where)
    .orderBy(sql`${s.voidRequests.createdAt} DESC`, sql`${s.voidRequests.id}`);
  const rows = page ? await q.limit(page.limit).offset(page.offset) : await q;
  return rows.map(({ v, total, paid, ...names }) => ({
    ...v,
    ...names,
    kind: v.paymentId ? 'payment' : 'invoice',
    amount: paid ?? total,
    decidedAt: isoOrNull(v.decidedAt),
    createdAt: iso(v.createdAt),
    updatedAt: iso(v.updatedAt),
  }));
}

async function oneRequest(ctx: Ctx, id: string) {
  const [v] = await voidRequestViews(ctx.db, eq(s.voidRequests.id, id));
  if (!v) throw notFound('Void request');
  return v;
}

/** Lock a payment and check it can still be voided. */
async function livePayment(ctx: TxCtx, id: string) {
  const [p] = await ctx.db.select().from(s.payments).where(eq(s.payments.id, id)).for('update');
  if (!p) throw notFound('Payment');
  if (p.status === 'voided') throw invalidState('Already voided');
  return p;
}

async function ask(ctx: Ctx, target: { invoiceId: string } | { paymentId: string }, reason: string) {
  const id = await inTx(ctx, async (tx) => {
    // Locking the record first means two people cannot both ask at the same moment.
    const paymentId = 'paymentId' in target ? target.paymentId : null;
    const invoiceId = 'paymentId' in target ? (await livePayment(tx, target.paymentId)).invoiceId : target.invoiceId;
    if (!paymentId) await checkVoidable(tx, invoiceId, true);
    const [waiting] = await tx.db
      .select({ id: s.voidRequests.id })
      .from(s.voidRequests)
      .where(and(eq(s.voidRequests.status, 'pending'), eq(s.voidRequests.invoiceId, invoiceId), paymentId ? eq(s.voidRequests.paymentId, paymentId) : isNull(s.voidRequests.paymentId)));
    if (waiting) throw conflict('Someone has already asked to void this. It is waiting for approval');
    const [v] = await tx.db.insert(s.voidRequests).values({ invoiceId, paymentId, reason, createdBy: ctx.auth!.user.id }).returning();
    await audit(tx, 'create', 'void_request', v!.id, null, v);
    return v!.id;
  });
  return oneRequest(ctx, id);
}

async function decide(ctx: Ctx, id: string, approve: boolean, note: string | null | undefined) {
  const userId = ctx.auth!.user.id;
  await inTx(ctx, async (tx) => {
    const [v] = await tx.db.select().from(s.voidRequests).where(eq(s.voidRequests.id, id)).for('update');
    if (!v) throw notFound('Void request');
    if (v.status !== 'pending') throw invalidState(`Already ${v.status}`);
    if (v.createdBy === userId) throw forbidden(approve ? 'Someone else must approve your own request' : 'Someone else must decide on your own request');
    const now = ctx.now.toISOString();
    if (approve && v.paymentId) {
      const p = await livePayment(tx, v.paymentId);
      const [after] = await tx.db.update(s.payments).set({ status: 'voided', voidedAt: now, voidedBy: userId, voidReason: v.reason }).where(eq(s.payments.id, p.id)).returning();
      await audit(tx, 'void', 'payment', p.id, p, after);
    } else if (approve) await voidInvoice(tx, v.invoiceId, v.reason);
    const [after] = await tx.db
      .update(s.voidRequests)
      .set({ status: approve ? 'approved' : 'rejected', decidedBy: userId, decidedAt: now, decisionNote: note ?? null, updatedAt: now })
      .where(eq(s.voidRequests.id, id))
      .returning();
    await audit(tx, approve ? 'approve' : 'reject', 'void_request', id, v, after);
  });
  return oneRequest(ctx, id);
}

export const voidHandlers: Handlers = {
  requestInvoiceVoid: async ({ params, body, ctx }) => ask(ctx, { invoiceId: params.id }, body.reason),
  requestPaymentVoid: async ({ params, body, ctx }) => ask(ctx, { paymentId: params.id }, body.reason),
  listVoidRequests: async ({ query, ctx }) => {
    const where = and(
      query.status ? eq(s.voidRequests.status, query.status) : undefined,
      query.invoiceId ? eq(s.voidRequests.invoiceId, query.invoiceId) : undefined,
      query.from ? sql`${s.voidRequests.createdAt} >= ${`${query.from}T00:00:00Z`}` : undefined,
      query.to ? sql`${s.voidRequests.createdAt} < ${nextDay(query.to)}` : undefined,
      query.q ? sql`(${s.suppliers.name} ILIKE ${like(query.q)} OR ${s.invoices.invoiceNo} ILIKE ${like(query.q)} OR ${s.voidRequests.reason} ILIKE ${like(query.q)})` : undefined,
    );
    const [{ total } = { total: 0 }] = await ctx.db
      .select({ total: sql<number>`count(*)::int` })
      .from(s.voidRequests)
      .innerJoin(s.invoices, eq(s.invoices.id, s.voidRequests.invoiceId))
      .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
      .where(where);
    return { data: await voidRequestViews(ctx.db, where, { limit: query.limit, offset: (query.page - 1) * query.limit }), page: query.page, limit: query.limit, total: Number(total) };
  },
  approveVoidRequest: async ({ params, body, ctx }) => decide(ctx, params.id, true, body.note),
  rejectVoidRequest: async ({ params, body, ctx }) => decide(ctx, params.id, false, body.note),
};
