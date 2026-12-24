/**
 * Applies the real migrations to an in-process Postgres (PGlite) and proves the
 * database rules hold: append-only ledger, no negative stock, invoice and payment guards.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import * as s from '../src/db/schema.ts';

const client = new PGlite();
const db = drizzle(client, { schema: s });

let adminId: string, storeId: string, wardId: string, catId: string, prodId: string;
let supId: string, bankId: string, invoiceId: string, batchId: string;

async function firstId(q: Promise<{ id: string }[]>): Promise<string> {
  const [row] = await q;
  if (!row) throw new Error('no row returned');
  return row.id;
}

async function rejects(p: Promise<unknown>, match: RegExp) {
  let err: unknown;
  try {
    await p;
  } catch (e) {
    err = e;
  }
  expect(err, `expected rejection matching ${match}`).toBeDefined();
  const msg = String((err as { cause?: { message?: string }; message?: string }).cause?.message ?? (err as Error).message);
  expect(msg).toMatch(match);
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: new URL('../drizzle', import.meta.url).pathname });
  adminId = await firstId(db
    .insert(s.users)
    .values({ name: 'Ama Admin', username: 'ama', role: 'admin', passwordHash: 'argon2id$x', email: 'ama@example.com' })
    .returning({ id: s.users.id }));
  storeId = await firstId(db.insert(s.locations).values({ name: 'Main store', type: 'store' }).returning({ id: s.locations.id }));
  wardId = await firstId(db.insert(s.locations).values({ name: 'Ward A', type: 'ward' }).returning({ id: s.locations.id }));
  catId = await firstId(db.insert(s.categories).values({ name: 'Analgesics', kind: 'medication' }).returning({ id: s.categories.id }));
  prodId = await firstId(db
    .insert(s.products)
    .values({ name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', categoryId: catId, reorderLevel: 100 })
    .returning({ id: s.products.id }));
  supId = await firstId(db.insert(s.suppliers).values({ name: 'Ernest Chemists', kind: 'medical' }).returning({ id: s.suppliers.id }));
  bankId = await firstId(db.insert(s.banks).values({ name: 'GCB Bank' }).returning({ id: s.banks.id }));
}, 60_000);

describe('database rules', () => {
  it('admins need a password; staff need a PIN or password', async () => {
    await rejects(
      db.insert(s.users).values({ name: 'M', username: 'mgr', role: 'manager', pinHash: 'x' }),
      /users_admin_password/,
    );
    await rejects(db.insert(s.users).values({ name: 'S', username: 'sk', role: 'storekeeper' }), /users_has_secret/);
  });

  it('receives an invoice only when totals equal the lines', async () => {
    invoiceId = await firstId(db
      .insert(s.invoices)
      .values({ register: 'medication', supplierId: supId, invoiceNo: 'INV-001', invoiceDate: '2026-12-01', subtotal: '250.00', total: '250.00' })
      .returning({ id: s.invoices.id }));
    const [line] = await db
      .insert(s.invoiceLines)
      .values({ invoiceId, lineNo: 1, productId: prodId, description: 'Paracetamol 500mg', qty: 500, unitCost: '0.40', lineTotal: '200.00', batchNo: 'PCM-24A', expiryDate: '2027-06-30' })
      .returning();
    await rejects(
      db.update(s.invoices).set({ status: 'received', receivedAt: sql`now()` }).where(eq(s.invoices.id, invoiceId)),
      /does not equal its lines/,
    );
    await db.update(s.invoices).set({ subtotal: '200.00', total: '200.00', status: 'received', receivedAt: sql`now()` }).where(eq(s.invoices.id, invoiceId));
    batchId = await firstId(db
      .insert(s.batches)
      .values({ productId: prodId, batchNo: 'PCM-24A', expiryDate: '2027-06-30', unitCost: '0.40', supplierId: supId, invoiceLineId: line!.id })
      .returning({ id: s.batches.id }));
    await db.insert(s.stockMovements).values({ batchId, productId: prodId, locationId: storeId, qty: 500, type: 'receive', refType: 'invoice', refId: invoiceId });
    const [lvl] = await db.select().from(s.stockLevels).where(eq(s.stockLevels.batchId, batchId));
    expect(lvl!.onHand).toBe(500);
  });

  it('lets a received invoice be corrected, but its total must still equal its lines', async () => {
    await rejects(db.update(s.invoices).set({ total: '1.00' }).where(eq(s.invoices.id, invoiceId)), /does not equal its lines/);
    await rejects(db.update(s.invoiceLines).set({ lineTotal: '1.00' }).where(eq(s.invoiceLines.invoiceId, invoiceId)), /does not equal its lines/);
    await rejects(db.delete(s.invoiceLines).where(eq(s.invoiceLines.invoiceId, invoiceId)), /at least one line|foreign key/);
    await rejects(db.update(s.invoices).set({ status: 'draft' }).where(eq(s.invoices.id, invoiceId)), /cannot go back to draft/);
    await rejects(db.update(s.invoices).set({ register: 'general' }).where(eq(s.invoices.id, invoiceId)), /another register/);
    await db.update(s.invoices).set({ notes: 'Checked against the paper copy' }).where(eq(s.invoices.id, invoiceId));
  });

  it('refuses movements that would take a batch below zero', async () => {
    const ref = invoiceId;
    await db.insert(s.stockMovements).values({ batchId, productId: prodId, locationId: storeId, qty: -120, type: 'issue', refType: 'issue', refId: ref });
    await rejects(
      db.insert(s.stockMovements).values({ batchId, productId: prodId, locationId: storeId, qty: -381, type: 'issue', refType: 'issue', refId: ref }),
      /INSUFFICIENT_STOCK/,
    );
    await rejects(
      db.insert(s.stockMovements).values({ batchId, productId: prodId, locationId: wardId, qty: -1, type: 'issue', refType: 'issue', refId: ref }),
      /INSUFFICIENT_STOCK/,
    );
    await rejects(
      db.insert(s.stockMovements).values({ batchId, productId: prodId, locationId: storeId, qty: 5, type: 'issue', refType: 'issue', refId: ref }),
      /stock_movements_sign/,
    );
    const [lvl] = await db.select().from(s.stockLevels).where(eq(s.stockLevels.batchId, batchId));
    expect(lvl!.onHand).toBe(380);
  });

  it('keeps the ledger and audit log append-only', async () => {
    await rejects(db.update(s.stockMovements).set({ qty: 1 }), /APPEND_ONLY/);
    await rejects(db.delete(s.stockMovements), /APPEND_ONLY/);
    await db.insert(s.auditLog).values({ userId: adminId, action: 'create', entity: 'invoice', entityId: invoiceId, after: { total: '200.00' } });
    await rejects(db.delete(s.auditLog), /APPEND_ONLY/);
  });

  it('enforces cheque details, no overpayment and no deletes', async () => {
    await rejects(
      db.insert(s.payments).values({ invoiceId, amount: '50.00', method: 'cheque', paidOn: '2026-12-02', status: 'pending' }),
      /payments_cheque_details/,
    );
    await db.insert(s.payments).values({ invoiceId, amount: '150.00', method: 'cheque', paidOn: '2026-12-02', bankId, chequeNo: '000123', status: 'pending' });
    await rejects(
      db.insert(s.payments).values({ invoiceId, amount: '60.00', method: 'cash', paidOn: '2026-12-02', status: 'cleared', clearedOn: '2026-12-02' }),
      /exceed invoice total/,
    );
    await rejects(db.delete(s.payments), /APPEND_ONLY/);
  });

  it('blocks approving your own adjustment', async () => {
    await rejects(
      db.insert(s.stockAdjustments).values({ locationId: storeId, batchId, type: 'damage', qtyChange: -2, reason: 'Broken', createdBy: adminId, decidedBy: adminId, status: 'approved' }),
      /not_self_approved/,
    );
  });
});
