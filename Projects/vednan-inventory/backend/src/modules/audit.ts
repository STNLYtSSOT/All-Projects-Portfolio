/**
 * The audit log: who did what, when, from where, with the record before and
 * after. Postgres refuses to change or delete these rows (0001_rules.sql).
 */
import type { AuditAction } from '@vednan/shared';
import { and, count, desc, eq, gte, ilike, lt, or, sql, type SQL } from 'drizzle-orm';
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
      where.push(or(ilike(s.users.name, like), ilike(s.auditLog.entity, like), sql`${s.auditLog.after}::text ILIKE ${like}`, sql`${s.auditLog.before}::text ILIKE ${like}`));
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
    return {
      data: rows.map(({ a, userName }) => ({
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
      })),
      page: query.page,
      limit: query.limit,
      total,
    };
  },
};
