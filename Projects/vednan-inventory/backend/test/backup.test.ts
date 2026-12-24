/**
 * Day 11: nightly backups and restoring one into a fresh database.
 */
import { mkdtempSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { sql, type SQL } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { connect, migrate, type DbHandle } from '../src/db/client.ts';
import { backupBeforeUpdate, createBackup, restoreBackup, runNightlyBackup, saveBackup } from '../src/lib/backup.ts';
import { Browser, adminWithMfa, config, db, storeId, useApi } from './harness.ts';

useApi();

let admin: Browser;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const counts = async (d: typeof db) =>
  Object.fromEntries(
    (
      (await d.execute(sql`
        SELECT 'users' AS t, count(*)::int AS n FROM users UNION ALL SELECT 'invoices', count(*) FROM invoices UNION ALL
        SELECT 'invoice_lines', count(*) FROM invoice_lines UNION ALL SELECT 'payments', count(*) FROM payments UNION ALL
        SELECT 'stock_movements', count(*) FROM stock_movements UNION ALL SELECT 'stock_levels', count(*) FROM stock_levels UNION ALL
        SELECT 'batches', count(*) FROM batches UNION ALL SELECT 'audit_log', count(*) FROM audit_log`)) as unknown as { rows: { t: string; n: number }[] }
    ).rows.map((r) => [r.t, r.n]),
  );

const one = async (d: typeof db, q: SQL) => ((await d.execute(q)) as unknown as { rows: { n: number }[] }).rows[0]!.n;

async function freshDb(): Promise<DbHandle> {
  const h = await connect('pglite://memory');
  await migrate(h, 'pglite://memory');
  return h;
}

beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  const cat = await admin.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } });
  const productId = (await admin.call('createProduct', { body: { name: 'Paracetamol', form: 'tablet', unit: 'tablet', categoryId: cat.json.id } })).json.id;
  const supplierId = (await admin.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical' } })).json.id;
  const bankId = (await admin.call('createBank', { body: { name: 'GCB Bank' } })).json.id;
  const inv = await admin.call('createInvoice', {
    body: {
      register: 'medication',
      supplierId,
      invoiceNo: 'EC-9',
      invoiceDate: day(0),
      receiveIntoLocationId: storeId,
      lines: [{ productId, description: 'Paracetamol 500 mg', qty: 200, unitCost: '0.40', batchNo: 'P1', expiryDate: day(400) }],
      payments: [{ method: 'cheque', amount: '80.00', paidOn: day(0), bankId, chequeNo: '000777' }],
    },
  });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  expect((await admin.call('createIssue', { body: { locationId: storeId, issuedTo: 'Ward A', lines: [{ productId, qty: 25 }] } })).status).toBe(201);
});

describe('backups', () => {
  it('restores every record into an empty database, and the app works on it', async () => {
    const before = await counts(db);
    const backup = await createBackup(db);
    expect(backup.data.subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]));

    const target = await freshDb();
    try {
      const r = await restoreBackup(target.db, backup.data);
      expect(r.rows).toBe(backup.rows);
      expect(await counts(target.db)).toEqual(before);
      expect(await one(target.db, sql`SELECT sum(on_hand)::int AS n FROM stock_levels`)).toBe(175);
      // Sessions are not restored; the rules are switched back on.
      expect(await one(target.db, sql`SELECT count(*)::int AS n FROM sessions`)).toBe(0);
      await expect(target.db.execute(sql`UPDATE stock_levels SET on_hand = -1`)).rejects.toThrow();
      // A second restore into the same (now full) database is refused.
      await expect(restoreBackup(target.db, backup.data)).rejects.toThrow(/already has users/);
    } finally {
      await target.close();
    }
  });

  it('refuses files that are not backups', async () => {
    const target = await freshDb();
    try {
      await expect(restoreBackup(target.db, Buffer.from('hello'))).rejects.toThrow(/not a Vednan backup/);
      await expect(restoreBackup(target.db, gzipSync('{"format":"other"}'))).rejects.toThrow(/not a Vednan backup/);
    } finally {
      await target.close();
    }
  });

  it('still restores a file written before backups were made in pieces', async () => {
    const [head, ...parts] = gunzipSync((await createBackup(db)).data).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
    const tables: Record<string, unknown[]> = {};
    for (const p of parts) if (p.table) tables[p.table] = [...(tables[p.table] ?? []), ...p.rows];
    const target = await freshDb();
    try {
      await restoreBackup(target.db, gzipSync(JSON.stringify({ ...head, version: 1, tables })));
      expect(await counts(target.db)).toEqual(await counts(db));
    } finally {
      await target.close();
    }
  });

  it('restores nothing at all from a file that was cut short', async () => {
    const lines = gunzipSync((await createBackup(db)).data).toString('utf8').trim().split('\n');
    const target = await freshDb();
    try {
      await expect(restoreBackup(target.db, gzipSync(lines.slice(0, -2).join('\n')))).rejects.toThrow(/not complete/);
      const whole = (await createBackup(db)).data;
      await expect(restoreBackup(target.db, whole.subarray(0, whole.length - 200))).rejects.toThrow(/could not be read/);
      expect(await one(target.db, sql`SELECT count(*)::int AS n FROM users`)).toBe(0);
    } finally {
      await target.close();
    }
  });

  it('sorts the copies in the bucket by how long they are kept', async () => {
    const got: string[] = [];
    const bucket = createServer((req, res) => {
      got.push(`${req.method} ${req.url}`);
      req.resume().on('end', () => res.end());
    });
    await new Promise<void>((r) => bucket.listen(0, '127.0.0.1', r));
    const s3 = { url: `http://127.0.0.1:${(bucket.address() as AddressInfo).port}/b`, keyId: 'k', secret: 's', region: 'auto' };
    const cfg = { ...config, backup: { hour: 1, dir: mkdtempSync(join(tmpdir(), 'vednan-backups-')), keep: 2, s3 } };
    try {
      await saveBackup(db, cfg, new Date('2026-12-31T01:00:00Z'), undefined, 'nightly');
      await saveBackup(db, cfg, new Date('2027-01-01T01:00:00Z'), undefined, 'nightly');
      await saveBackup(db, cfg, new Date('2027-01-02T09:00:00Z'), undefined, 'before-update');
    } finally {
      bucket.close();
    }
    expect(got).toEqual(['PUT /b/nightly/vednan-2026-12-31T0100.json.gz.enc', 'PUT /b/nightly/vednan-2027-01-01T0100.json.gz.enc', 'PUT /b/monthly/vednan-2027-01-01T0100.json.gz.enc', 'PUT /b/before-update/vednan-2027-01-02T0900.json.gz.enc']);
  });

  it('takes a backup before an update that changes the database, and only then', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vednan-backups-'));
    const cfg = { ...config, backup: { hour: 1, dir, keep: 2, s3: null } };
    const target = await freshDb();
    try {
      await restoreBackup(target.db, (await createBackup(db)).data);
      expect(await backupBeforeUpdate(target.db, cfg)).toBe(false);
      // As if the newest migration had not been applied yet.
      await target.db.execute(sql`DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations)`);
      expect(await backupBeforeUpdate(target.db, { ...cfg, backup: { ...cfg.backup, hour: null } })).toBe(false);
      expect(await backupBeforeUpdate(target.db, cfg)).toBe(true);
      expect(readdirSync(dir)).toHaveLength(1);
    } finally {
      await target.close();
    }
  });

  it('takes one backup a day after the backup hour and keeps the newest files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vednan-backups-'));
    const cfg = { ...config, backup: { hour: 1, dir, keep: 2, s3: null } };
    const at = (d: string, h: number) => new Date(`${d}T${String(h).padStart(2, '0')}:30:00Z`);
    expect(await runNightlyBackup(db, cfg, at('2026-12-01', 0))).toBe('not_due');
    expect(await runNightlyBackup(db, cfg, at('2026-12-01', 1))).toBe('saved');
    expect(await runNightlyBackup(db, cfg, at('2026-12-01', 5))).toBe('not_due');
    expect(await runNightlyBackup(db, cfg, at('2026-12-02', 1))).toBe('saved');
    expect(await runNightlyBackup(db, cfg, at('2026-12-03', 2))).toBe('saved');
    expect(readdirSync(dir).sort()).toEqual(['vednan-2026-12-02T0130.json.gz.enc', 'vednan-2026-12-03T0230.json.gz.enc']);
    const log = await admin.call('listAudit', { query: { action: 'backup' } });
    expect(log.json.total).toBe(3);
  });
});
