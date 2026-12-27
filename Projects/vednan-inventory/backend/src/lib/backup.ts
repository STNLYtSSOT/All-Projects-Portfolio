/**
 * Backups: every table as JSON, gzipped, in one file. Works the same on Render,
 * any Postgres and PGlite, with no pg_dump needed on the server.
 *
 * Rows are read, packed and restored a few hundred at a time. Reading whole tables at once
 * brought the 256 MB database down when it was tested with three years of records.
 *
 * Restore only goes into an empty database that has the same migrations applied
 * (a new Render database, or a new local one), so it can never mix two
 * clinics' data or overwrite live records. Sign-in sessions are not restored:
 * everyone signs in again afterwards. Neither are the phones that get notifications, or a
 * practice copy would send them too; each phone puts itself back when the app is next opened on it.
 *
 * Files are encrypted (AES-256-GCM, with a key made from APP_KEY) because they hold
 * everything, staff PIN hashes included. Without APP_KEY a backup cannot be read.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip, createGzip } from 'node:zlib';
import { sql } from 'drizzle-orm';
import type { Config } from '../config.ts';
import { schema as s, type Db } from '../db/client.ts';

const FORMAT = 'vednan-backup';
const SKIP = new Set(['sessions', 'push_subscriptions', 'sent_alerts']);
const CHUNK = 500;

type Row = Record<string, unknown>;
/** The first line of the file. */
interface Header {
  format: typeof FORMAT;
  version: 2;
  createdAt: string;
  migrations: number;
}
/** Every other line: some rows of one table, tables in an order they can be loaded in. The last line says how many rows there should be. */
type Part = { table: string; rows: Row[] } | { end: true; rows: number };
/** What backups looked like before: everything in one object. */
type OldFile = Omit<Header, 'version'> & { version: 1; tables: Record<string, Row[]> };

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

/** The whole database as a gzipped file. */
export async function createBackup(db: Db, now = new Date()): Promise<{ data: Buffer; rows: number; tables: number }> {
  const { order } = await tablesInOrder(db);
  const header: Header = { format: FORMAT, version: 2, createdAt: now.toISOString(), migrations: await migrationCount(db) };
  const zip = createGzip();
  const chunks: Buffer[] = [];
  zip.on('data', (c: Buffer) => chunks.push(c));
  const packed = new Promise<void>((resolve, reject) => zip.on('end', resolve).on('error', reject));
  const write = (line: Header | Part) => new Promise<void>((resolve, reject) => zip.write(`${JSON.stringify(line)}\n`, (err) => (err ? reject(err) : resolve())));

  const tables = order.filter((t) => !SKIP.has(t));
  let rows = 0;
  await write(header);
  await db.transaction(async (tx) => {
    // One consistent snapshot of every table.
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`);
    for (const table of tables) {
      await tx.execute(sql`DECLARE backup_rows NO SCROLL CURSOR FOR SELECT row_to_json(t) AS r FROM ${ident(table)} t`);
      for (;;) {
        const part = rowsOf<{ r: Row }>(await tx.execute(sql`FETCH ${sql.raw(String(CHUNK))} FROM backup_rows`)).map((x) => x.r);
        if (part.length) await write({ table, rows: part });
        rows += part.length;
        if (part.length < CHUNK) break;
      }
      await tx.execute(sql`CLOSE backup_rows`);
    }
  });
  await write({ end: true, rows });
  zip.end();
  await packed;
  return { data: Buffer.concat(chunks), rows, tables: tables.length };
}

const NOT_A_BACKUP = 'This is not a Vednan backup file (it could not be read).';

/** Read a backup file line by line, whichever version wrote it. */
async function readBackup(gz: Buffer): Promise<{ header: Header | OldFile; parts: AsyncGenerator<Part> }> {
  const unzip = createGunzip();
  // Trouble while unpacking (not a gzip file, or cut short) ends the lines, and next() reports it.
  let damaged = false;
  unzip.on('error', () => (damaged = true));
  const each = createInterface({ input: Readable.from([gz]).pipe(unzip), crlfDelay: Infinity })[Symbol.asyncIterator]();
  const next = async () => {
    try {
      const { value, done } = await each.next();
      if (!done && !damaged) return JSON.parse(value) as unknown;
      if (!damaged) return null;
    } catch {
      /* the same message for every kind of damage */
    }
    throw new Error(NOT_A_BACKUP);
  };
  const header = (await next()) as Header | OldFile | null;
  if (header?.format !== FORMAT || (header.version !== 1 && header.version !== 2)) throw new Error('This is not a Vednan backup file.');
  async function* parts(): AsyncGenerator<Part> {
    if (header!.version === 1) {
      for (const [table, rows] of Object.entries((header as OldFile).tables)) for (let i = 0; i < rows.length; i += CHUNK) yield { table, rows: rows.slice(i, i + CHUNK) };
      return;
    }
    for (let part = await next(); part; part = await next()) yield part as Part;
  }
  return { header, parts: parts() };
}

/** Load a backup into an empty database with the same migrations applied. */
export async function restoreBackup(db: Db, gz: Buffer): Promise<{ rows: number; createdAt: string }> {
  const { header, parts } = await readBackup(gz);
  const here = await migrationCount(db);
  if (header.migrations !== here) throw new Error(`The backup was taken at database version ${header.migrations} but this database is at version ${here}. Restore into a database on the same app version.`);
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.users);
  if (Number(n) > 0) throw new Error('This database already has users. Restore only into a new, empty database.');

  const { order, selfRefs } = await tablesInOrder(db);
  let rows = 0;
  await db.transaction(async (tx) => {
    // The rows were already checked when they were first written; the stock and
    // invoice rules would refuse them now (e.g. lines on a received invoice).
    for (const t of order) await tx.execute(sql`ALTER TABLE ${ident(t)} DISABLE TRIGGER USER`);
    // A table that refers to itself (users.created_by): its rows go in without those links, which are added at the end.
    const links: { table: string; col: string; pairs: { id: unknown; ref: unknown }[] }[] = [];
    let expected = header.version === 1 ? null : -1;
    for await (const part of parts) {
      if ('end' in part) {
        expected = part.rows;
        continue;
      }
      if (!order.includes(part.table)) throw new Error(`The backup has a table this database does not: ${part.table}`);
      const selfCols = selfRefs.get(part.table) ?? [];
      for (const col of selfCols) links.push({ table: part.table, col, pairs: part.rows.filter((r) => r[col] != null).map((r) => ({ id: r.id, ref: r[col] })) });
      const data = selfCols.length ? part.rows.map((r) => ({ ...r, ...Object.fromEntries(selfCols.map((c) => [c, null])) })) : part.rows;
      await tx.execute(sql`INSERT INTO ${ident(part.table)} SELECT * FROM json_populate_recordset(NULL::${ident(part.table)}, ${JSON.stringify(data)}::json)`);
      rows += data.length;
    }
    // Rolls everything back: a file that was cut short must not look like a good restore.
    if (expected !== null && expected !== rows) throw new Error('The backup file is not complete. Nothing was restored; use another one.');
    for (const { table, col, pairs } of links)
      if (pairs.length) await tx.execute(sql`UPDATE ${ident(table)} SET ${ident(col)} = l.ref FROM json_to_recordset(${JSON.stringify(pairs)}::json) AS l(id uuid, ref uuid) WHERE ${ident(table)}.id = l.id`);
    for (const t of order) await tx.execute(sql`ALTER TABLE ${ident(t)} ENABLE TRIGGER USER`);
  });
  return { rows, createdAt: header.createdAt };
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

/**
 * Folders in the bucket, each with its own rule there for how long files are kept
 * (docs/hosting.md): every night 30 days, the first of each month a year, and one from
 * just before every update that changes the database.
 */
export type BackupKind = 'nightly' | 'before-update' | 'by-hand';
const foldersFor = (kind: BackupKind, now: Date) => (kind === 'nightly' && now.getUTCDate() === 1 ? ['nightly', 'monthly'] : [kind]);

/** Write a backup to BACKUP_DIR (newest BACKUP_KEEP stay there) and copy it to the bucket when one is set. */
export async function saveBackup(db: Db, config: Config, now = new Date(), log: (msg: string) => void = () => {}, kind: BackupKind = 'by-hand') {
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
    for (const folder of foldersFor(kind, now)) await uploadBackup(config.backup.s3, `${folder}/${name}`, data);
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
    const saved = await saveBackup(db, config, now, log, 'nightly');
    await db.insert(s.auditLog).values({ action: 'backup', entity: 'database', after: { file: saved.name, rows: saved.rows, bytes: saved.bytes, uploaded: saved.uploaded } });
    return 'saved' as const;
  } catch (err) {
    await db.delete(s.settings).where(sql`${s.settings.key} = ${LAST_BACKUP_KEY}`);
    throw err;
  }
}

/**
 * Called when the server starts, before migrations: if this version is about to change the
 * database, take a backup first. When that fails the server does not start, so the host keeps
 * the version that was running. Off when backups are off (the test site).
 */
export async function backupBeforeUpdate(db: Db, config: Config, log: (msg: string) => void = () => {}): Promise<boolean> {
  if (config.backup.hour === null) return false;
  const journal = JSON.parse(await readFile(new URL('../../drizzle/meta/_journal.json', import.meta.url), 'utf8')) as { entries: unknown[] };
  const applied = await migrationCount(db);
  // Nothing there yet, or nothing new to apply.
  if (applied === 0 || applied >= journal.entries.length) return false;
  const [people] = rowsOf<{ n: number }>(await db.execute(sql`SELECT count(*)::int AS n FROM users`));
  if (!Number(people?.n)) return false;
  await saveBackup(db, config, new Date(), log, 'before-update');
  return true;
}
