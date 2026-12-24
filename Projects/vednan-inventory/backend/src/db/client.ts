/**
 * Database connection. Neon (or any Postgres) through node-postgres in production;
 * PGlite (Postgres compiled to WebAssembly, in-process) for tests and for trying
 * the app locally with no database server: DATABASE_URL=pglite://./.data/dev
 */
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export { schema };

export interface DbHandle {
  db: Db;
  close: () => Promise<void>;
}

export async function connect(url: string): Promise<DbHandle> {
  if (url.startsWith('pglite:')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const dir = url.slice('pglite:'.length).replace(/^\/\//, '');
    const client = dir && dir !== 'memory' ? new PGlite(dir) : new PGlite();
    return { db: drizzle(client, { schema }) as unknown as Db, close: () => client.close() };
  }
  const pg = (await import('pg')).default;
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  return { db: drizzle(pool, { schema }) as unknown as Db, close: () => pool.end() };
}

/** Apply every migration in backend/drizzle (safe to run on each start). */
export async function migrate(handle: DbHandle, url: string) {
  const folder = new URL('../../drizzle', import.meta.url).pathname;
  if (url.startsWith('pglite:')) {
    const { migrate: run } = await import('drizzle-orm/pglite/migrator');
    await run(handle.db as never, { migrationsFolder: folder });
  } else {
    const { migrate: run } = await import('drizzle-orm/node-postgres/migrator');
    await run(handle.db as never, { migrationsFolder: folder });
  }
}
