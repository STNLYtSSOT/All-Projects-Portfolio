/**
 * Products (with live stock figures), their batches and movement history,
 * suppliers (with what was invoiced, paid and is owed) and supplier statements.
 *
 * Stock figures come from stock_levels, which a database trigger keeps equal to
 * the sum of the append-only movement ledger. "On hand" for a product counts
 * usable stock only: expired batches still on the shelf are shown separately.
 */
import { addMoney, expiryStatus, daysUntil, multiplyMoney, stockStatus, subtractMoney, toPesewas, type ProductListItem, type SupplierListItem } from '@vednan/shared';
import { and, asc, count, desc, eq, gte, inArray, lt, ne, sql, type SQL } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { conflict, notFound } from '../lib/errors.ts';
import { iso, like, nextDay, paginate, todayOf } from '../lib/paging.ts';
import { shared } from '../lib/shared-answers.ts';
import { audit } from './audit.ts';
import { groupBy, minimums, placeLevels, productPlaces, setMinimum } from './places.ts';

type ProductRow = typeof s.products.$inferSelect;
type SupplierRow = typeof s.suppliers.$inferSelect;

export const productOut = (p: ProductRow) => ({ ...p, createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt) });
export const supplierOut = (x: SupplierRow) => ({ ...x, createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt) });

const pgCode = (err: unknown) => (err as { cause?: { code?: string } }).cause?.code ?? (err as { code?: string }).code;

/* ---------- Products ---------- */

/**
 * Every product with its usable stock, value and nearest expiry. With a
 * location, the figures are for that place alone and only what is kept there is listed.
 */
export function productViews(db: Db, today: string, locationId?: string): Promise<ProductListItem[]> {
  return shared(db, `products ${today} ${locationId}`, () => readProductViews(db, today, undefined, locationId));
}

async function readProductViews(db: Db, today: string, where?: SQL, locationId?: string): Promise<ProductListItem[]> {
  const rows = await db
    .select({
      p: s.products,
      categoryName: s.categories.name,
      onHand: sql<number>`coalesce(sum(${s.stockLevels.onHand}) filter (where ${s.batches.expiryDate} >= ${today}), 0)::int`,
      stockValue: sql<string>`coalesce(sum(${s.stockLevels.onHand} * ${s.batches.unitCost}) filter (where ${s.batches.expiryDate} >= ${today}), 0)::numeric(14,2)::text`,
      nearestExpiry: sql<string | null>`min(${s.batches.expiryDate})::text`,
    })
    .from(s.products)
    .innerJoin(s.categories, eq(s.categories.id, s.products.categoryId))
    .leftJoin(s.stockLevels, and(eq(s.stockLevels.productId, s.products.id), sql`${s.stockLevels.onHand} > 0`, locationId ? eq(s.stockLevels.locationId, locationId) : undefined))
    .leftJoin(s.batches, eq(s.batches.id, s.stockLevels.batchId))
    .where(where)
    .groupBy(s.products.id, s.categories.name);
  const levels = await placeLevels(db, today);
  const mins = locationId ? await minimums(db) : [];
  const minHere = new Map(mins.filter((m) => m.locationId === locationId).map((m) => [m.productId, m.minLevel]));
  const byProduct = groupBy(levels, (l) => l.productId);
  return rows
    .filter(({ p }) => !locationId || minHere.has(p.id) || byProduct.get(p.id)?.some((l) => l.locationId === locationId))
    .map(({ p, categoryName, onHand, stockValue, nearestExpiry }) => ({
      ...productOut(p),
      categoryName,
      onHand: Number(onHand),
      byLocation: (byProduct.get(p.id) ?? []).filter((l) => l.onHand > 0).map(({ productId: _p, ...l }) => l),
      stockValue,
      stockStatus: stockStatus(Number(onHand), locationId ? (minHere.get(p.id) ?? 0) : p.reorderLevel),
      nearestExpiry,
      nearestExpiryStatus: nearestExpiry ? expiryStatus(nearestExpiry, today) : null,
    }));
}

async function oneProduct(ctx: Ctx, id: string) {
  const [p] = await readProductViews(ctx.db, todayOf(ctx.now), eq(s.products.id, id));
  if (!p) throw notFound('Product');
  return p;
}

async function saveProduct<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (pgCode(err) === '23505') {
      const msg = String((err as { cause?: { message?: string } }).cause?.message ?? (err as Error).message);
      if (msg.includes('barcode')) throw conflict('Another product already has this barcode', { barcode: ['Already used'] });
      throw conflict('This product already exists', { name: ['Already in the catalogue with this strength and form'] });
    }
    if (pgCode(err) === '23503') throw conflict('That category does not exist', { categoryId: ['Unknown category'] });
    throw err;
  }
}

/** Batches of a product with stock per location, earliest expiry first. */
export async function batchViews(db: Db, today: string, productId: string, includeEmpty: boolean) {
  const batches = await db
    .select({ b: s.batches, supplierName: s.suppliers.name })
    .from(s.batches)
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.batches.supplierId))
    .where(eq(s.batches.productId, productId))
    .orderBy(asc(s.batches.expiryDate), asc(s.batches.batchNo));
  if (!batches.length) return [];
  const levels = await db
    .select({ batchId: s.stockLevels.batchId, locationId: s.stockLevels.locationId, locationName: s.locations.name, onHand: s.stockLevels.onHand })
    .from(s.stockLevels)
    .innerJoin(s.locations, eq(s.locations.id, s.stockLevels.locationId))
    .where(and(inArray(s.stockLevels.batchId, batches.map((x) => x.b.id)), ne(s.stockLevels.onHand, 0)))
    .orderBy(asc(s.locations.createdAt));
  return batches
    .map(({ b, supplierName }) => {
      const byLocation = levels.filter((l) => l.batchId === b.id).map(({ locationId, locationName, onHand }) => ({ locationId, locationName, onHand }));
      const onHand = byLocation.reduce((n, l) => n + l.onHand, 0);
      return {
        ...b,
        createdAt: iso(b.createdAt),
        updatedAt: iso(b.updatedAt),
        supplierName,
        onHand,
        value: multiplyMoney(b.unitCost, onHand),
        daysToExpiry: daysUntil(b.expiryDate, today),
        expiryStatus: expiryStatus(b.expiryDate, today),
        byLocation,
      };
    })
    .filter((b) => includeEmpty || b.onHand > 0);
}

/** Movements, newest first, with names; paged in SQL because the ledger only grows. */
export async function movementPage(
  ctx: Ctx,
  query: { page: number; limit: number; from?: string; to?: string; type?: string; locationId?: string; batchId?: string; q?: string },
  productId?: string,
) {
  const where = and(
    productId ? eq(s.stockMovements.productId, productId) : undefined,
    query.type ? eq(s.stockMovements.type, query.type as never) : undefined,
    query.locationId ? eq(s.stockMovements.locationId, query.locationId) : undefined,
    query.batchId ? eq(s.stockMovements.batchId, query.batchId) : undefined,
    query.from ? gte(s.stockMovements.movedAt, `${query.from}T00:00:00Z`) : undefined,
    query.to ? lt(s.stockMovements.movedAt, nextDay(query.to)) : undefined,
    query.q ? sql`(${s.products.name} ILIKE ${like(query.q)} OR ${s.batches.batchNo} ILIKE ${like(query.q)} OR ${s.stockMovements.reason} ILIKE ${like(query.q)})` : undefined,
  );
  const base = ctx.db
    .select({ total: count() })
    .from(s.stockMovements)
    .innerJoin(s.batches, eq(s.batches.id, s.stockMovements.batchId))
    .innerJoin(s.products, eq(s.products.id, s.stockMovements.productId))
    .where(where);
  const [{ total } = { total: 0 }] = await base;
  const rows = await ctx.db
    .select({ m: s.stockMovements, productName: s.products.name, batchNo: s.batches.batchNo, locationName: s.locations.name, createdByName: s.users.name })
    .from(s.stockMovements)
    .innerJoin(s.batches, eq(s.batches.id, s.stockMovements.batchId))
    .innerJoin(s.products, eq(s.products.id, s.stockMovements.productId))
    .innerJoin(s.locations, eq(s.locations.id, s.stockMovements.locationId))
    .leftJoin(s.users, eq(s.users.id, s.stockMovements.createdBy))
    .where(where)
    .orderBy(desc(s.stockMovements.movedAt), desc(s.stockMovements.createdAt), desc(s.stockMovements.id))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);
  return {
    data: rows.map(({ m, ...names }) => ({
      id: m.id,
      productId: m.productId,
      batchId: m.batchId,
      locationId: m.locationId,
      qty: m.qty,
      type: m.type,
      reason: m.reason,
      refType: m.refType,
      refId: m.refId,
      movedAt: iso(m.movedAt),
      createdBy: m.createdBy,
      ...names,
    })),
    page: query.page,
    limit: query.limit,
    total,
  };
}

/* ---------- Suppliers ---------- */

/** Every supplier (or one, or one kind) with what was invoiced and paid. Money owed counts pending cheques as paid: the clinic has handed them over. */
export async function supplierViews(db: Db, where?: SQL, id?: string): Promise<SupplierListItem[]> {
  // Added up once for all suppliers, not once per supplier.
  const live = and(ne(s.invoices.status, 'voided'), id ? eq(s.invoices.supplierId, id) : sql`${s.invoices.supplierId} IS NOT NULL`);
  const inv = db
    .select({ supplierId: s.invoices.supplierId, n: sql<number>`count(*)::int`.as('n'), total: sql<string>`sum(${s.invoices.total})`.as('total'), last: sql<string>`max(${s.invoices.invoiceDate})::text`.as('last') })
    .from(s.invoices)
    .where(live)
    .groupBy(s.invoices.supplierId)
    .as('inv');
  const paid = db
    .select({ supplierId: s.invoices.supplierId, amount: sql<string>`sum(${s.payments.amount})`.as('amount') })
    .from(s.payments)
    .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
    .where(and(live, inArray(s.payments.status, ['pending', 'cleared'])))
    .groupBy(s.invoices.supplierId)
    .as('paid');
  const rows = await db
    .select({
      x: s.suppliers,
      invoiceCount: sql<number>`coalesce(${inv.n}, 0)`,
      totalInvoiced: sql<string>`coalesce(${inv.total}, 0)::numeric(14,2)::text`,
      totalPaid: sql<string>`coalesce(${paid.amount}, 0)::numeric(14,2)::text`,
      lastInvoiceDate: sql<string | null>`${inv.last}`,
    })
    .from(s.suppliers)
    .leftJoin(inv, eq(inv.supplierId, s.suppliers.id))
    .leftJoin(paid, eq(paid.supplierId, s.suppliers.id))
    .where(id ? eq(s.suppliers.id, id) : where);
  return rows.map(({ x, invoiceCount, totalInvoiced, totalPaid, lastInvoiceDate }) => ({
    ...supplierOut(x),
    invoiceCount: Number(invoiceCount),
    totalInvoiced,
    totalPaid,
    balance: subtractMoney(totalInvoiced, totalPaid),
    lastInvoiceDate,
  }));
}

async function oneSupplier(ctx: Ctx, id: string) {
  const [x] = await supplierViews(ctx.db, undefined, id);
  if (!x) throw notFound('Supplier');
  return x;
}

async function saveSupplier<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (pgCode(err) === '23505') throw conflict('A supplier with this name already exists', { name: ['Already exists'] });
    throw err;
  }
}

const methodLabel = (m: string) => ({ cheque: 'Cheque', momo: 'MoMo', cash: 'Cash', bank_transfer: 'Bank transfer' })[m] ?? m;

export const catalogueHandlers: Handlers = {
  listProducts: async ({ query, ctx }) => {
    const rows = (
      await productViews(ctx.db, todayOf(ctx.now), query.locationId)
    ).filter((p) => (!query.categoryId || p.categoryId === query.categoryId) && (!query.active || p.isActive === (query.active === 'true')) && (!query.stockStatus || p.stockStatus === query.stockStatus));
    return paginate(rows, query, (p) => `${p.name} ${p.genericName ?? ''} ${p.strength ?? ''} ${p.barcode ?? ''}`, 'name');
  },
  getProduct: async ({ params, ctx }) => oneProduct(ctx, params.id),
  createProduct: async ({ body, ctx }) => {
    const [p] = await saveProduct(() => ctx.db.insert(s.products).values({ ...body, createdBy: ctx.auth!.user.id }).returning());
    await audit(ctx, 'create', 'product', p!.id, null, p);
    return productOut(p!);
  },
  updateProduct: async ({ params, body, ctx }) => {
    const [before] = await ctx.db.select().from(s.products).where(eq(s.products.id, params.id));
    if (!before) throw notFound('Product');
    const [p] = await saveProduct(() => ctx.db.update(s.products).set({ ...body, updatedAt: ctx.now.toISOString() }).where(eq(s.products.id, params.id)).returning());
    await audit(ctx, 'update', 'product', p!.id, before, p);
    return productOut(p!);
  },
  listProductBatches: async ({ params, query, ctx }) => {
    await oneProduct(ctx, params.id);
    return batchViews(ctx.db, todayOf(ctx.now), params.id, query.includeEmpty === 'true');
  },
  listProductMovements: async ({ params, query, ctx }) => {
    await oneProduct(ctx, params.id);
    return movementPage(ctx, query, params.id);
  },
  listProductPlaces: async ({ params, ctx }) => {
    await oneProduct(ctx, params.id);
    return productPlaces(ctx.db, todayOf(ctx.now), params.id);
  },
  updateProductPlace: async ({ params, body, ctx }) => {
    await oneProduct(ctx, params.id);
    await setMinimum(ctx, params.id, params.locationId, body.minLevel);
    return productPlaces(ctx.db, todayOf(ctx.now), params.id);
  },

  listSuppliers: async ({ query, ctx }) => {
    const rows = (
      await supplierViews(ctx.db, and(query.kind ? eq(s.suppliers.kind, query.kind) : undefined, query.active ? eq(s.suppliers.isActive, query.active === 'true') : undefined))
    ).filter((x) => query.withBalance !== 'true' || toPesewas(x.balance) > 0);
    return paginate(rows, query, (x) => `${x.name} ${x.phone ?? ''} ${x.contactPerson ?? ''}`, 'name');
  },
  getSupplier: async ({ params, ctx }) => oneSupplier(ctx, params.id),
  createSupplier: async ({ body, ctx }) => {
    const [x] = await saveSupplier(() => ctx.db.insert(s.suppliers).values({ ...body, createdBy: ctx.auth!.user.id }).returning());
    await audit(ctx, 'create', 'supplier', x!.id, null, x);
    return supplierOut(x!);
  },
  updateSupplier: async ({ params, body, ctx }) => {
    const [before] = await ctx.db.select().from(s.suppliers).where(eq(s.suppliers.id, params.id));
    if (!before) throw notFound('Supplier');
    const [x] = await saveSupplier(() => ctx.db.update(s.suppliers).set({ ...body, updatedAt: ctx.now.toISOString() }).where(eq(s.suppliers.id, params.id)).returning());
    await audit(ctx, 'update', 'supplier', x!.id, before, x);
    return supplierOut(x!);
  },
  supplierStatement: async ({ params, query, ctx }) => {
    const [supplier] = await ctx.db.select().from(s.suppliers).where(eq(s.suppliers.id, params.id));
    if (!supplier) throw notFound('Supplier');
    const invs = await ctx.db
      .select({
        i: s.invoices,
        lines: sql<number>`(SELECT count(*)::int FROM invoice_lines l WHERE l.invoice_id = invoices.id)`,
        first: sql<string | null>`(SELECT l.description FROM invoice_lines l WHERE l.invoice_id = invoices.id ORDER BY l.line_no LIMIT 1)`,
      })
      .from(s.invoices)
      .where(and(eq(s.invoices.supplierId, supplier.id), ne(s.invoices.status, 'voided')));
    const pays = invs.length
      ? await ctx.db
          .select()
          .from(s.payments)
          .where(and(inArray(s.payments.invoiceId, invs.map((x) => x.i.id)), inArray(s.payments.status, ['pending', 'cleared'])))
      : [];
    const events = [
      ...invs.map(({ i, lines, first }) => ({
        date: i.invoiceDate,
        kind: 'invoice' as const,
        refId: i.id,
        reference: i.invoiceNo ?? '—',
        description: Number(lines) > 1 ? `${first} + ${Number(lines) - 1} more` : (first ?? i.notes ?? ''),
        debit: i.total,
        credit: '0.00',
      })),
      ...pays.map((p) => ({
        date: p.paidOn,
        kind: 'payment' as const,
        refId: p.id,
        reference: p.chequeNo ?? p.momoRef ?? p.transferRef ?? methodLabel(p.method),
        description: `${methodLabel(p.method)} payment${p.status === 'pending' ? ' (pending)' : ''}`,
        debit: '0.00',
        credit: p.amount,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'invoice' ? -1 : 1));
    let balance = '0.00';
    let opening = '0.00';
    const entries = [];
    for (const e of events) {
      balance = subtractMoney(addMoney(balance, e.debit), e.credit);
      if (query.from && e.date < query.from) {
        opening = balance;
        continue;
      }
      if (query.to && e.date > query.to) continue;
      entries.push({ ...e, balance });
    }
    return { supplier: supplierOut(supplier), from: query.from ?? null, to: query.to ?? null, openingBalance: opening, entries, closingBalance: entries.at(-1)?.balance ?? opening };
  },
};
