/**
 * What the small server relies on: shared answers that are never out of date, compressed
 * replies, and made-up records that obey the same rules as real ones.
 */
import { gunzipSync } from 'node:zlib';
import { API_PREFIX } from '@vednan/shared';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { connect, migrate, schema as s } from '../src/db/client.ts';
import { SharedAnswers } from '../src/lib/shared-answers.ts';
import { fillTestSite } from '../src/sample-data.ts';
import { app, adminWithMfa, Browser, pinUser, useApi } from './harness.ts';

useApi();
let admin: Browser;
let accounts: Browser;
beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  accounts = (await pinUser(admin, 'efua', 'storekeeper')).browser;
});

describe('shared answers', () => {
  it('works an answer out once for people who ask together, and again after a change', async () => {
    const answers = new SharedAnswers<number>(60_000);
    let made = 0;
    const make = async () => ++made;
    expect(await Promise.all([answers.get('a', make), answers.get('a', make)])).toEqual([1, 1]);
    answers.forget();
    expect(await answers.get('a', make)).toBe(2);
  });

  it('does not keep a failure', async () => {
    const answers = new SharedAnswers<number>(60_000);
    await expect(answers.get('a', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(await answers.get('a', async () => 7)).toBe(7);
  });

  it('shows a change at once to everybody, whoever made it', async () => {
    const other = (await adminWithMfa('adwoa')).browser;
    expect((await other.call('listSuppliers')).json.total).toBe(0);
    expect((await admin.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical' } })).status).toBe(201);
    expect((await other.call('listSuppliers')).json.total).toBe(1);
  });

  it('never shares money figures with a role that may not see them', async () => {
    expect((await admin.call('dashboardSummary')).json.kpis).toHaveProperty('combinedSpend');
    expect((await admin.call('dashboardSummary')).json.spendByMonth.length).toBeGreaterThan(0);
    expect((await accounts.call('dashboardSummary')).json.spendByMonth).toEqual([]);
    expect((await new Browser().call('dashboardSummary')).status).toBe(401);
  });
});

it('compresses big answers for browsers that take it, and only those', async () => {
  const ask = (encoding?: string) =>
    app.inject({ url: `${API_PREFIX}/dashboard/summary`, headers: { cookie: [...admin.cookies].map(([k, v]) => `${k}=${v}`).join('; '), origin: 'http://localhost:5173', ...(encoding ? { 'accept-encoding': encoding } : {}) } });
  const packed = await ask('gzip, br');
  expect(packed.headers['content-encoding']).toBe('gzip');
  expect(packed.headers.vary).toMatch(/Origin/);
  expect(packed.headers.vary).toMatch(/Accept-Encoding/);
  const plain = await ask();
  expect(plain.headers['content-encoding']).toBeUndefined();
  expect(JSON.parse(gunzipSync(packed.rawPayload).toString())).toEqual(plain.json());
});

describe('sample records', () => {
  it('fill an empty database once, with books that add up', async () => {
    const h = await connect('pglite://memory');
    try {
      await migrate(h, 'pglite://memory');
      expect(await fillTestSite(h.db, 'only-for-this-test')).toBe(true);
      expect(await fillTestSite(h.db, 'only-for-this-test')).toBe(false);
      const n = async (q: string) => Number(((await h.db.execute(sql.raw(`SELECT count(*)::int AS n FROM ${q}`))) as unknown as { rows: { n: number }[] }).rows[0]!.n);
      expect(await n('invoices')).toBe(260);
      expect(await n('stock_levels WHERE on_hand > 0')).toBeGreaterThan(50);
      expect(await n('stock_levels WHERE on_hand < 0')).toBe(0);
      expect(await n('invoices i WHERE total <> (SELECT sum(line_total) FROM invoice_lines l WHERE l.invoice_id = i.id)')).toBe(0);
      expect(await n('invoices i WHERE total < (SELECT coalesce(sum(amount), 0) FROM payments p WHERE p.invoice_id = i.id)')).toBe(0);
      expect(await n('stock_movements m JOIN batches b ON b.id = m.batch_id WHERE b.product_id <> m.product_id')).toBe(0);
      const people = await h.db.select().from(s.users);
      expect(people.map((u) => [u.username, u.role, u.mustChangeSecret])).toEqual([['nana', 'admin', true], ['kwabena', 'admin', true], ['akosua', 'admin', true]]);
      // The rules are switched on again.
      await expect(h.db.execute(sql`DELETE FROM stock_movements`)).rejects.toThrow();
    } finally {
      await h.close();
    }
  });

  it('need their own password, and are off unless asked for', () => {
    const base = { DATABASE_URL: 'pglite:memory', APP_KEY: Buffer.alloc(32, 7).toString('base64') };
    expect(() => loadConfig({ ...base, SAMPLE_DATA: 'true' })).toThrow(/SAMPLE_PASSWORD/);
    expect(loadConfig({ ...base, SAMPLE_PASSWORD: 'long-enough-password' }).samplePassword).toBeNull();
  });
});
