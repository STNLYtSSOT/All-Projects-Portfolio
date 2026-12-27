/**
 * Database connection. Render Postgres (or any other) through node-postgres in production;
 * PGlite (Postgres compiled to WebAssembly, in-process) for tests and for trying
 * the app locally with no database server: DATABASE_URL=pglite://./.data/dev
 */
import { mkdir } from 'node:fs/promises';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema.ts';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export { schema };

export interface DbHandle {
  db: Db;
  close: () => Promise<void>;
}

/** `timeLimit` in seconds stops a query that would keep people waiting. Work that nobody waits for (loading, migrating, restoring) takes 0: no limit. */
export async function connect(url: string, connections = 4, timeLimit = 60): Promise<DbHandle> {
  if (url.startsWith('pglite:')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const dir = url.slice('pglite:'.length).replace(/^\/\//, '');
    // PGlite makes the folder itself, but not the ones above it.
    if (dir && dir !== 'memory') await mkdir(dir, { recursive: true });
    const client = dir && dir !== 'memory' ? new PGlite(dir) : new PGlite();
    return { db: drizzle(client, { schema }) as unknown as Db, close: () => client.close() };
  }
  const pg = (await import('pg')).default;
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = new pg.Pool({
    connectionString: url,
    max: connections,
    // Wait for a free connection, but not for ever: a clear error beats a screen that never loads.
    connectionTimeoutMillis: 30_000,
    keepAlive: true,
    // Splitting one query over several processes, and compiling it first, cost more than they give
    // on a database with a tenth of a processor and 256 MB of memory.
    onConnect: async (c) => {
      await c.query(`SET max_parallel_workers_per_gather = 0; SET jit = off; SET statement_timeout = '${timeLimit}s'`);
    },
  });
  // The database closes idle connections when it restarts (for maintenance, say). Without this line
  // that would stop the whole server; with it, the pool simply opens new ones.
  pool.on('error', (err) => console.warn(`Database connection lost, a new one will be opened: ${err.message}`));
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
