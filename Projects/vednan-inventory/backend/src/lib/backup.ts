/**
 * Backups: every table as JSON, gzipped, in one file. Works the same on Neon,
 * any Postgres and PGlite, with no pg_dump needed on the server.
 *
 * Restore only goes into an empty database that has the same migrations applied
 * (a fresh Neon branch, or a new local database), so it can never mix two
 * clinics' data or overwrite live records. Sign-in sessions are not restored:
 * everyone signs in again afterwards.
 *
 * Files are encrypted (AES-256-GCM, with a key made from APP_KEY) because they hold
 * everything, staff PIN hashes included. Without APP_KEY a backup cannot be read.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { sql } from 'drizzle-orm';
import type { Config } from '../config.ts';
import { schema as s, type Db } from '../db/client.ts';

const FORMAT = 'vednan-backup';
const SKIP = new Set(['sessions']);
const CHUNK = 500;

type Row = Record<string, unknown>;
interface BackupFile {
  format: typeof FORMAT;
  version: 1;
  createdAt: string;
  migrations: number;
  tables: Record<string, Row[]>;
}

const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
const ident = (name: string) => sql.raw(`"${name.replace(/"/g, '""')}"`);

/** Public tables, parents before children, plus each table's references to itself. */
async function tablesInOrder(db: Db) {
  const tables = rowsOf<{ name: string }>(await db.execute(sql`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`)).map((t) => t.name);
  const fks = rowsOf<{ child: string; parent: string; col: string }>(
    await db.execute(sql`
      SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent, a.attname AS col
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`),
  ).map((f) => ({ ...f, child: f.child.replace(/"/g, ''), parent: f.parent.replace(/"/g, '') }));
  const selfRefs = new Map<string, string[]>();
  for (const f of fks) if (f.child === f.parent) selfRefs.set(f.child, [...(selfRefs.get(f.child) ?? []), f.col]);
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (t: string, path: Set<string>) => {
    if (seen.has(t) || path.has(t)) return;
    path.add(t);
    for (const f of fks) if (f.child === t && f.parent !== t) visit(f.parent, path);
    seen.add(t);
    order.push(t);
  };
  for (const t of tables) visit(t, new Set());
  return { order, selfRefs };
}

async function migrationCount(db: Db) {
  try {
    return Number(rowsOf<{ n: number }>(await db.execute(sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`))[0]?.n ?? 0);
  } catch {
    return 0;
  }
}

/** The whole database as a gzipped JSON file. */
export async function createBackup(db: Db, now = new Date()): Promise<{ data: Buffer; rows: number; tables: number }> {
  const { order } = await tablesInOrder(db);
  const file: BackupFile = { format: FORMAT, version: 1, createdAt: now.toISOString(), migrations: await migrationCount(db), tables: {} };
  let rows = 0;
  await db.transaction(async (tx) => {
    // One consistent snapshot of every table.
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`);
    for (const t of order) {
      if (SKIP.has(t)) continue;
      const [r] = rowsOf<{ data: Row[] }>(await tx.execute(sql`SELECT coalesce(json_agg(t), '[]'::json) AS data FROM ${ident(t)} t`));
      file.tables[t] = r?.data ?? [];
      rows += file.tables[t].length;
    }
  });
  return { data: gzipSync(JSON.stringify(file)), rows, tables: Object.keys(file.tables).length };
}

/** Load a backup into an empty database with the same migrations applied. */
export async function restoreBackup(db: Db, gz: Buffer): Promise<{ rows: number; createdAt: string }> {
  let file: BackupFile;
  try {
    file = JSON.parse(gunzipSync(gz).toString('utf8'));
  } catch {
    throw new Error('This is not a Vednan backup file (it could not be read).');
  }
  if (file.format !== FORMAT || file.version !== 1) throw new Error('This is not a Vednan backup file.');
  const here = await migrationCount(db);
  if (file.migrations !== here) throw new Error(`The backup was taken at database version ${file.migrations} but this database is at version ${here}. Restore into a database on the same app version.`);
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.users);
  if (Number(n) > 0) throw new Error('This database already has users. Restore only into a new, empty database.');

  const { order, selfRefs } = await tablesInOrder(db);
  let rows = 0;
  await db.transaction(async (tx) => {
    // The rows were already checked when they were first written; the stock and
    // invoice rules would refuse them now (e.g. lines on a received invoice).
    for (const t of order) await tx.execute(sql`ALTER TABLE ${ident(t)} DISABLE TRIGGER USER`);
    for (const t of order) {
      const data = file.tables[t];
      if (!data?.length) continue;
      const selfCols = selfRefs.get(t) ?? [];
      // A table that refers to itself (users.created_by): insert without those links, then add them.
      const first = selfCols.length ? data.map((r) => ({ ...r, ...Object.fromEntries(selfCols.map((c) => [c, null])) })) : data;
      for (let i = 0; i < first.length; i += CHUNK) {
        await tx.execute(sql`INSERT INTO ${ident(t)} SELECT * FROM json_populate_recordset(NULL::${ident(t)}, ${JSON.stringify(first.slice(i, i + CHUNK))}::json)`);
      }
      for (const c of selfCols) {
        const links = data.filter((r) => r[c] != null).map((r) => ({ id: r.id, ref: r[c] }));
        if (links.length) await tx.execute(sql`UPDATE ${ident(t)} SET ${ident(c)} = l.ref FROM json_to_recordset(${JSON.stringify(links)}::json) AS l(id uuid, ref uuid) WHERE ${ident(t)}.id = l.id`);
      }
      rows += data.length;
    }
    for (const t of order) await tx.execute(sql`ALTER TABLE ${ident(t)} ENABLE TRIGGER USER`);
  });
  return { rows, createdAt: file.createdAt };
}

const MAGIC = Buffer.from('VEDNANBK1');
const backupKey = (appKey: Buffer) => Buffer.from(hkdfSync('sha256', appKey, '', 'vednan-backup-v1', 32));

/** Encrypt a backup: marker, 12-byte nonce, 16-byte tag, then the data. */
export function sealBackup(appKey: Buffer, data: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', backupKey(appKey), iv);
  const body = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
}

/** Decrypt a backup. Files written before backups were encrypted are passed through. */
export function openBackup(appKey: Buffer, file: Buffer): Buffer {
  if (!file.subarray(0, MAGIC.length).equals(MAGIC)) return file;
  const at = MAGIC.length;
  try {
    const d = createDecipheriv('aes-256-gcm', backupKey(appKey), file.subarray(at, at + 12));
    d.setAuthTag(file.subarray(at + 12, at + 28));
    return Buffer.concat([d.update(file.subarray(at + 28)), d.final()]);
  } catch {
    throw new Error('This backup could not be opened: it was made with a different APP_KEY, or the file is damaged.');
  }
}

export const backupName = (now: Date) => `vednan-${now.toISOString().slice(0, 16).replace(':', '')}.json.gz.enc`;

/** Write a backup to BACKUP_DIR, copy it off-site when a bucket is set, and keep the newest BACKUP_KEEP. */
export async function saveBackup(db: Db, config: Config, now = new Date(), log: (msg: string) => void = () => {}) {
  const { data: plain, rows } = await createBackup(db, now);
  const data = sealBackup(config.appKey, plain);
  const name = backupName(now);
  await mkdir(config.backup.dir, { recursive: true });
  const path = join(config.backup.dir, name);
  await writeFile(path, data, { mode: 0o600 });
  const old = (await readdir(config.backup.dir)).filter((f) => /^vednan-.*\.json\.gz(\.enc)?$/.test(f)).sort().slice(0, -config.backup.keep);
  for (const f of old) await rm(join(config.backup.dir, f));
  let uploaded = false;
  if (config.backup.s3) {
    await uploadBackup(config.backup.s3, name, data);
    uploaded = true;
  }
  log(`Backup saved: ${name}, ${rows} rows, ${(data.length / 1024).toFixed(0)} KB${uploaded ? ', copied to the bucket' : ''}`);
  return { name, path, rows, bytes: data.length, uploaded };
}

async function uploadBackup(s3: NonNullable<Config['backup']['s3']>, name: string, data: Buffer) {
  const { AwsClient } = await import('aws4fetch');
  const client = new AwsClient({ accessKeyId: s3.keyId, secretAccessKey: s3.secret, region: s3.region, service: 's3' });
  const res = await client.fetch(`${s3.url}/${name}`, { method: 'PUT', body: data, headers: { 'content-type': 'application/octet-stream' } });
  if (!res.ok) throw new Error(`Bucket upload failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

const LAST_BACKUP_KEY = 'backupLastDay';

/** Called every 10 minutes by the server: takes the day's backup once, after BACKUP_HOUR. */
export async function runNightlyBackup(db: Db, config: Config, now = new Date(), log: (msg: string) => void = () => {}) {
  if (config.backup.hour === null || now.getUTCHours() < config.backup.hour) return 'not_due' as const;
  const today = now.toISOString().slice(0, 10);
  const claimed = await db
    .insert(s.settings)
    .values({ key: LAST_BACKUP_KEY, value: today })
    .onConflictDoUpdate({ target: s.settings.key, set: { value: today, updatedAt: now.toISOString() }, setWhere: sql`${s.settings.value} <> ${JSON.stringify(today)}::jsonb` })
    .returning({ key: s.settings.key });
  if (!claimed.length) return 'not_due' as const;
  try {
    const saved = await saveBackup(db, config, now, log);
    await db.insert(s.auditLog).values({ action: 'backup', entity: 'database', after: { file: saved.name, rows: saved.rows, bytes: saved.bytes, uploaded: saved.uploaded } });
    return 'saved' as const;
  } catch (err) {
    await db.delete(s.settings).where(sql`${s.settings.key} = ${LAST_BACKUP_KEY}`);
    throw err;
  }
}
