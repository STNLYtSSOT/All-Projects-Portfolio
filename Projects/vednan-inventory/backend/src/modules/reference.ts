/** Clinic settings and the short reference lists: banks, categories, locations. */
import { expiryDateProblem } from '@vednan/shared';
import { asc, eq } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { schema as s } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { AppError, conflict, notFound } from '../lib/errors.ts';
import { todayOf } from '../lib/paging.ts';
import { audit } from './audit.ts';
import { loadSettings, saveSettings } from './settings-store.ts';

const iso = (v: string | Date) => new Date(v).toISOString();

/** Timestamps as ISO strings, the way the contract sends them. */
function view<T extends { createdAt: string; updatedAt: string }>(row: T) {
  return { ...row, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
}

async function guardUnique<T>(work: () => Promise<T>, what: string): Promise<T> {
  try {
    return await work();
  } catch (err) {
    const code = (err as { cause?: { code?: string }; code?: string }).cause?.code ?? (err as { code?: string }).code;
    if (code === '23505') throw conflict(`A ${what} with that name already exists`, { name: ['Already in use'] });
    throw err;
  }
}

type Listed = typeof s.banks | typeof s.categories | typeof s.locations;
/** The three tables share id/name/isActive; the contract parses each reply into its own exact shape. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = any;

async function update<T extends Listed>(ctx: Ctx, table: T, entity: string, id: string, patch: Record<string, unknown>): Promise<AnyRow> {
  const t = table as unknown as typeof s.banks;
  const [before] = await ctx.db.select().from(t).where(eq(t.id, id));
  if (!before) throw notFound(entity[0]!.toUpperCase() + entity.slice(1));
  const [after] = await guardUnique(
    () => ctx.db.update(t).set({ ...patch, updatedAt: ctx.now.toISOString() }).where(eq(t.id, id)).returning(),
    entity,
  );
  await audit(ctx, 'update', entity, id, before, after);
  return view(after!);
}

async function create<T extends Listed>(ctx: Ctx, table: T, entity: string, values: Record<string, unknown>): Promise<AnyRow> {
  const t = table as unknown as PgTable & typeof s.banks;
  const [row] = await guardUnique(() => ctx.db.insert(t).values({ ...(values as { name: string }), createdBy: ctx.auth!.user.id }).returning(), entity);
  await audit(ctx, 'create', entity, row!.id, null, row);
  return view(row!);
}

export const referenceHandlers: Handlers = {
  getSettings: async ({ ctx }) => loadSettings(ctx.db),
  updateSettings: async ({ body, ctx }) => {
    if (body.defaultLocationId) {
      const [loc] = await ctx.db.select({ id: s.locations.id }).from(s.locations).where(eq(s.locations.id, body.defaultLocationId));
      if (!loc) throw conflict('That location does not exist', { defaultLocationId: ['Unknown location'] });
    }
    const wrongDate = body.webAddressExpiresOn && expiryDateProblem(body.webAddressExpiresOn, todayOf(ctx.now));
    if (wrongDate) throw new AppError('VALIDATION_FAILED', 400, wrongDate, { webAddressExpiresOn: [wrongDate] });
    const before = await loadSettings(ctx.db);
    const after = await saveSettings(ctx.db, body, ctx.auth!.user.id);
    await audit(ctx, 'update', 'settings', null, before, after);
    return after;
  },

  listBanks: async ({ ctx }) => (await ctx.db.select().from(s.banks).orderBy(asc(s.banks.name))).map(view),
  createBank: async ({ body, ctx }) => create(ctx, s.banks, 'bank', body),
  updateBank: async ({ params, body, ctx }) => update(ctx, s.banks, 'bank', params.id, body),

  listCategories: async ({ ctx }) => (await ctx.db.select().from(s.categories).orderBy(asc(s.categories.kind), asc(s.categories.name))).map(view),
  createCategory: async ({ body, ctx }) => create(ctx, s.categories, 'category', body),
  updateCategory: async ({ params, body, ctx }) => update(ctx, s.categories, 'category', params.id, body),

  listLocations: async ({ ctx }) => (await ctx.db.select().from(s.locations).orderBy(asc(s.locations.createdAt))).map(view),
  createLocation: async ({ body, ctx }) => create(ctx, s.locations, 'location', body),
  updateLocation: async ({ params, body, ctx }) => update(ctx, s.locations, 'location', params.id, body),
};
