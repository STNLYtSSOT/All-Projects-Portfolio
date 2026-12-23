/**
 * The audit log: who did what, when, from where, with the record before and
 * after. Postgres refuses to change or delete these rows (0001_rules.sql).
 */
import { auditRefs, type AuditAction, type AuditRef } from '@vednan/shared';
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import { schema as s, type Db, type Tx } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';

/** Never written to the log, whatever a record carries. */
const SECRET_KEYS = /hash|secret|password|pin$|^pin|token/i;

function scrub(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== 'object') return null;
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => !SECRET_KEYS.test(k)));
}

export async function audit(
  ctx: Pick<Ctx, 'auth' | 'ip' | 'device'> & { db: Db | Tx },
  action: AuditAction,
  entity: string,
  entityId: string | null,
  before: unknown,
  after: unknown,
  userId = ctx.auth?.user.id ?? null,
) {
  await ctx.db.insert(s.auditLog).values({ action, entity, entityId, before: scrub(before), after: scrub(after), userId, ip: ctx.ip, device: ctx.device });
}

const productName = sql<string>`concat_ws(' ', ${s.products.name}, ${s.products.strength})`;

/** What each id in these entries is called today. Nothing is ever erased, so every id still has a name. */
async function namesOf(db: Db, refs: { ref: AuditRef; id: string }[]) {
  const names = new Map<string, string>();
  const add = (rows: { id: string; name: string | null }[]) => rows.forEach((r) => r.name && names.set(r.id, r.name));
  const ids = (ref: AuditRef) => [...new Set(refs.filter((r) => r.ref === ref).map((r) => r.id))];
  for (const [ref, t] of [['supplier', s.suppliers], ['location', s.locations], ['category', s.categories], ['bank', s.banks], ['user', s.users]] as const) {
    const want = ids(ref);
    // The five tables share id and name.
    const table = t as unknown as typeof s.banks;
    if (want.length) add(await db.select({ id: table.id, name: table.name }).from(table).where(inArray(table.id, want)));
  }
  const products = ids('product');
  if (products.length) add(await db.select({ id: s.products.id, name: productName }).from(s.products).where(inArray(s.products.id, products)));
  const batches = ids('batch');
  if (batches.length)
    add(await db.select({ id: s.batches.id, name: sql<string>`${productName} || ', batch ' || ${s.batches.batchNo}` }).from(s.batches).innerJoin(s.products, eq(s.products.id, s.batches.productId)).where(inArray(s.batches.id, batches)));
  const counts = ids('count');
  if (counts.length) add(await db.select({ id: s.stockCounts.id, name: s.locations.name }).from(s.stockCounts).innerJoin(s.locations, eq(s.locations.id, s.stockCounts.locationId)).where(inArray(s.stockCounts.id, counts)));
  const devices = ids('device');
  if (devices.length) add(await db.select({ id: s.devices.id, name: sql<string>`${s.devices.name} || ' (' || ${s.users.name} || ')'` }).from(s.devices).innerJoin(s.users, eq(s.users.id, s.devices.userId)).where(inArray(s.devices.id, devices)));
  const invoices = ids('invoice');
  if (invoices.length) {
    const rows = await db
      .selectDistinctOn([s.invoices.id], { id: s.invoices.id, supplier: s.suppliers.name, first: s.invoiceLines.description })
      .from(s.invoices)
      .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
      .leftJoin(s.invoiceLines, eq(s.invoiceLines.invoiceId, s.invoices.id))
      .where(inArray(s.invoices.id, invoices))
      .orderBy(asc(s.invoices.id), asc(s.invoiceLines.lineNo));
    add(rows.map((r) => ({ id: r.id, name: r.supplier ?? (r.first && `for ${r.first}`) })));
  }
  return names;
}

/** Records whose supplier, product or person has this in its name: the log holds only their ids. */
const namedLike = (like: string) => sql`${s.auditLog.entityId} IN (
  SELECT i.id FROM ${s.invoices} i JOIN ${s.suppliers} x ON x.id = i.supplier_id WHERE x.name ILIKE ${like}
  UNION SELECT p.id FROM ${s.payments} p JOIN ${s.invoices} i ON i.id = p.invoice_id JOIN ${s.suppliers} x ON x.id = i.supplier_id WHERE x.name ILIKE ${like}
  UNION SELECT l.invoice_id FROM ${s.invoiceLines} l WHERE l.description ILIKE ${like}
  UNION SELECT p.id FROM ${s.payments} p JOIN ${s.invoiceLines} l ON l.invoice_id = p.invoice_id WHERE l.description ILIKE ${like}
  UNION SELECT a.id FROM ${s.stockAdjustments} a JOIN ${s.batches} b ON b.id = a.batch_id JOIN ${s.products} x ON x.id = b.product_id WHERE x.name ILIKE ${like}
  UNION SELECT n.issue_id FROM ${s.issueLines} n JOIN ${s.batches} b ON b.id = n.batch_id JOIN ${s.products} x ON x.id = b.product_id WHERE x.name ILIKE ${like}
  UNION SELECT n.transfer_id FROM ${s.transferLines} n JOIN ${s.batches} b ON b.id = n.batch_id JOIN ${s.products} x ON x.id = b.product_id WHERE x.name ILIKE ${like}
  UNION SELECT x.id FROM ${s.products} x WHERE x.name ILIKE ${like}
  UNION SELECT x.id FROM ${s.users} x WHERE x.name ILIKE ${like}
)`;

const nextDay = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() + 86_400_000).toISOString();

export const auditHandlers: Handlers = {
  listAudit: async ({ query, ctx }) => {
    const where: (SQL | undefined)[] = [
      query.userId ? eq(s.auditLog.userId, query.userId) : undefined,
      query.entity ? eq(s.auditLog.entity, query.entity) : undefined,
      query.action ? eq(s.auditLog.action, query.action) : undefined,
      query.from ? gte(s.auditLog.at, `${query.from}T00:00:00Z`) : undefined,
      query.to ? lt(s.auditLog.at, nextDay(query.to)) : undefined,
    ];
    if (query.q) {
      const like = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
      where.push(or(ilike(s.users.name, like), ilike(s.auditLog.entity, like), sql`${s.auditLog.after}::text ILIKE ${like}`, sql`${s.auditLog.before}::text ILIKE ${like}`, namedLike(like)));
    }
    const cond = and(...where);
    const [{ total } = { total: 0 }] = await ctx.db.select({ total: count() }).from(s.auditLog).leftJoin(s.users, eq(s.users.id, s.auditLog.userId)).where(cond);
    const rows = await ctx.db
      .select({ a: s.auditLog, userName: s.users.name })
      .from(s.auditLog)
      .leftJoin(s.users, eq(s.users.id, s.auditLog.userId))
      .where(cond)
      .orderBy(desc(s.auditLog.at), desc(s.auditLog.id))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
    const entries = rows.map(({ a, userName }) => ({
      id: a.id,
      at: new Date(a.at).toISOString(),
      userId: a.userId,
      userName,
      action: a.action,
      entity: a.entity,
      entityId: a.entityId,
      before: a.before as Record<string, unknown> | null,
      after: a.after as Record<string, unknown> | null,
      ip: a.ip,
      device: a.device,
    }));
    const refs = entries.map(auditRefs);
    const names = await namesOf(ctx.db, refs.flat());
    return {
      data: entries.map((e, i) => ({ ...e, names: Object.fromEntries(refs[i]!.flatMap(({ id }) => (names.has(id) ? [[id, names.get(id)!]] : []))) })),
      page: query.page,
      limit: query.limit,
      total,
    };
  },
};
