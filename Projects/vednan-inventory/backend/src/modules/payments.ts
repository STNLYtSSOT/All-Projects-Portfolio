/**
 * Payments after the invoice was recorded, and cheques: clear, bounce, void.
 *
 * A pending cheque counts as paid (the clinic has handed it over). When it
 * bounces or is voided it stops counting, so the invoice is owed again.
 */
import { and, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { schema as s } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { AppError, invalidState, notFound } from '../lib/errors.ts';
import { like } from '../lib/paging.ts';
import { audit } from './audit.ts';
import { addPayment, inTx, paymentViews } from './purchasing.ts';

const PAYMENT_SORT: Record<string, AnyPgColumn> = {
  paidOn: s.payments.paidOn,
  amount: s.payments.amount,
  method: s.payments.method,
  status: s.payments.status,
  chequeNo: s.payments.chequeNo,
  createdAt: s.payments.createdAt,
  supplierName: s.suppliers.name,
};

async function paymentPage(ctx: Ctx, where: SQL | undefined, query: { page: number; limit: number; sort?: string }) {
  const [{ total } = { total: 0 }] = await ctx.db
    .select({ total: sql<number>`count(*)::int` })
    .from(s.payments)
    .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
    .leftJoin(s.banks, eq(s.banks.id, s.payments.bankId))
    .where(where);
  const sort = query.sort ?? '-paidOn';
  const desc = sort.startsWith('-');
  const key = PAYMENT_SORT[desc ? sort.slice(1) : sort] ?? s.payments.paidOn;
  const data = await paymentViews(ctx.db, where, {
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
    order: [desc ? sql`${key} DESC NULLS LAST` : sql`${key} ASC NULLS LAST`, sql`${s.payments.createdAt} DESC`, sql`${s.payments.id}`],
  });
  return { data, page: query.page, limit: query.limit, total: Number(total) };
}

async function onePayment(ctx: Ctx, id: string) {
  const [p] = await paymentViews(ctx.db, eq(s.payments.id, id));
  if (!p) throw notFound('Payment');
  return p;
}

/** Change one payment under a row lock, with an audit entry. */
async function changePayment(ctx: Ctx, id: string, action: 'clear_cheque' | 'update' | 'void', check: (p: typeof s.payments.$inferSelect) => void, set: Partial<typeof s.payments.$inferInsert>) {
  await inTx(ctx, async (tx) => {
    const [p] = await tx.db.select().from(s.payments).where(eq(s.payments.id, id)).for('update');
    if (!p) throw notFound('Payment');
    check(p);
    const [after] = await tx.db.update(s.payments).set(set).where(eq(s.payments.id, id)).returning();
    await audit(tx, action, 'payment', id, p, after);
  });
  return onePayment(ctx, id);
}

const search = (q: string) =>
  sql`(${s.suppliers.name} ILIKE ${like(q)} OR ${s.payments.chequeNo} ILIKE ${like(q)} OR ${s.payments.momoRef} ILIKE ${like(q)} OR ${s.payments.transferRef} ILIKE ${like(q)} OR ${s.banks.name} ILIKE ${like(q)} OR ${s.invoices.invoiceNo} ILIKE ${like(q)})`;

export const paymentHandlers: Handlers = {
  listPayments: async ({ query, ctx }) =>
    paymentPage(
      ctx,
      and(
        query.method ? eq(s.payments.method, query.method) : undefined,
        query.status ? eq(s.payments.status, query.status) : undefined,
        query.register ? eq(s.invoices.register, query.register) : undefined,
        query.supplierId ? eq(s.invoices.supplierId, query.supplierId) : undefined,
        query.bankId ? eq(s.payments.bankId, query.bankId) : undefined,
        query.from ? gte(s.payments.paidOn, query.from) : undefined,
        query.to ? lte(s.payments.paidOn, query.to) : undefined,
        query.q ? search(query.q) : undefined,
      ),
      query,
    ),

  listCheques: async ({ query, ctx }) =>
    paymentPage(
      ctx,
      and(
        eq(s.payments.method, 'cheque'),
        query.status === 'all' ? undefined : eq(s.payments.status, query.status),
        query.bankId ? eq(s.payments.bankId, query.bankId) : undefined,
        query.from ? gte(s.payments.paidOn, query.from) : undefined,
        query.to ? lte(s.payments.paidOn, query.to) : undefined,
        query.q ? search(query.q) : undefined,
      ),
      query,
    ),

  createPayment: async ({ body, ctx }) => {
    const { invoiceId, ...payment } = body;
    const id = await inTx(ctx, async (tx) => (await addPayment(tx, invoiceId, payment)).id);
    return onePayment(ctx, id);
  },

  clearCheque: async ({ params, body, ctx }) =>
    changePayment(
      ctx,
      params.id,
      'clear_cheque',
      (p) => {
        if (p.method !== 'cheque' || p.status !== 'pending') throw invalidState('Only pending cheques can be cleared');
        if (body.clearedOn < p.paidOn) throw new AppError('VALIDATION_FAILED', 400, 'Cleared date is before the cheque was paid', { clearedOn: ['Too early'] });
        if (body.clearedOn > ctx.now.toISOString().slice(0, 10)) throw new AppError('VALIDATION_FAILED', 400, 'Cleared date is in the future', { clearedOn: ['Cannot be in the future'] });
      },
      { status: 'cleared', clearedOn: body.clearedOn, clearedBy: ctx.auth!.user.id },
    ),

  bounceCheque: async ({ params, body, ctx }) =>
    changePayment(
      ctx,
      params.id,
      'update',
      (p) => {
        if (p.method !== 'cheque' || p.status !== 'pending') throw invalidState('Only pending cheques can bounce');
      },
      { status: 'bounced', voidReason: body.reason },
    ),

  voidPayment: async ({ params, body, ctx }) =>
    changePayment(
      ctx,
      params.id,
      'void',
      (p) => {
        if (p.status === 'voided') throw invalidState('Already voided');
      },
      { status: 'voided', voidedAt: ctx.now.toISOString(), voidedBy: ctx.auth!.user.id, voidReason: body.reason },
    ),
};
