/**
 * Day 11: importing the old Python register, from a SQLite file shaped exactly like
 * the one the prototype creates.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { importPrototype } from '../src/lib/prototype.ts';
import { Browser, adminWithMfa, db, useApi } from './harness.ts';

useApi();

let admin: Browser;
let adminId: string;
let file: string;

/** The prototype's own CREATE TABLE statements (v12.1), with a few typical rows. */
function oldRegister() {
  const path = join(mkdtempSync(join(tmpdir(), 'vednan-old-')), 'vednan_register.db');
  const old = new DatabaseSync(path);
  old.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL, role TEXT NOT NULL, salt TEXT NOT NULL, pin_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE suppliers (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, phone TEXT DEFAULT '', notes TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE purchases (id INTEGER PRIMARY KEY, purchase_date TEXT NOT NULL, supplier_id INTEGER NOT NULL, amount REAL NOT NULL, payment_mode TEXT NOT NULL, bank TEXT DEFAULT '', cheque_number TEXT DEFAULT '', date_cleared TEXT DEFAULT '', momo_reference TEXT DEFAULT '', notes TEXT DEFAULT '', entered_by INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE general_suppliers (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, phone TEXT DEFAULT '', notes TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE general_purchases (id INTEGER PRIMARY KEY, purchase_date TEXT NOT NULL, item TEXT NOT NULL, quantity REAL NOT NULL, unit_cost REAL NOT NULL, total_cost REAL NOT NULL, supplier_id INTEGER, payment_mode TEXT NOT NULL, bank TEXT DEFAULT '', cheque_number TEXT DEFAULT '', date_cleared TEXT DEFAULT '', momo_reference TEXT DEFAULT '', notes TEXT DEFAULT '', entered_by INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE services_allowances (id INTEGER PRIMARY KEY, entry_date TEXT NOT NULL, description TEXT NOT NULL, amount REAL NOT NULL, payment_mode TEXT NOT NULL, entered_by INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, bank TEXT DEFAULT '', cheque_number TEXT DEFAULT '', date_cleared TEXT DEFAULT '');
    CREATE TABLE audit_log (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, action TEXT NOT NULL, details TEXT NOT NULL, logged_at TEXT NOT NULL);
  `);
  const now = '2026-01-05T09:00:00';
  old.prepare(`INSERT INTO users VALUES (1, 'nana', 'Nana Mensah', 'Administrator', 's', 'h', 1, ?)`).run(now);
  old.prepare(`INSERT INTO suppliers (id, name, phone, created_at) VALUES (1, 'Ernest Chemists', '0244000000', ?), (2, 'Kinapharma', '', ?)`).run(now, now);
  old.prepare(`INSERT INTO general_suppliers (id, name, created_at) VALUES (1, 'Melcom', ?)`).run(now);
  const purchase = old.prepare(`INSERT INTO purchases (id, purchase_date, supplier_id, amount, payment_mode, bank, cheque_number, date_cleared, momo_reference, notes, entered_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`);
  purchase.run(1, '2026-01-10', 1, 1250.5, 'Cheque', 'GCB', '004501', '2026-01-14', '', 'January order', now, now);
  purchase.run(2, '2026-02-03', 2, 800, 'Cheque', 'GCB', '004502', '', '', '', now, now);
  purchase.run(3, '2026-02-20', 1, 300.333, 'MoMo', '', '', '', 'MM-7781', '', now, now);
  purchase.run(4, '2026-03-01', 1, 99.99, 'Cheque', 'gcb', '004501', '', '', 'Same cheque number again', now, now);
  const general = old.prepare(`INSERT INTO general_purchases (id, purchase_date, item, quantity, unit_cost, total_cost, supplier_id, payment_mode, entered_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`);
  general.run(1, '2026-01-12', 'Printer paper (ream)', 10, 45, 450, 1, 'Cash', now, now);
  general.run(2, '2026-02-12', 'Bleach (litres)', 2.5, 12, 30, null, 'MoMo', now, now);
  old.prepare(`INSERT INTO services_allowances (id, entry_date, description, amount, payment_mode, entered_by, created_at, updated_at, bank, cheque_number, date_cleared) VALUES (1, '2026-01-31', 'Night duty allowance', 600, 'Cheque', 1, ?, ?, 'Ecobank', '110022', '2026-02-02')`).run(now, now);
  old.close();
  return path;
}

beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  adminId = (await admin.call('me')).json.user.id;
  file = oldRegister();
});

describe('importing the old register', () => {
  it('reports without saving on a dry run', async () => {
    const r = await importPrototype(db, file, { userId: adminId, dryRun: true });
    expect(r.invoices).toEqual({ medication: 4, general: 2, service: 1 });
    expect((await admin.call('listInvoices', { query: {} })).json.total).toBe(0);
  });

  it('copies suppliers, invoices and payments, and keeps cheques honest', async () => {
    const r = await importPrototype(db, file, { userId: adminId });
    expect(r.suppliers).toEqual({ created: 4, reused: 0 });
    expect(r.banks.created).toBe(2);
    expect(r.payments).toEqual({ cheque: 4, momo: 2, cash: 1, pendingCheques: 2 });
    expect(r.total).toBe('3530.82');
    expect(r.warnings.join('\n')).toMatch(/cheque 004501 at gcb is used twice, saved as 004501-4/);
    expect(r.warnings.join('\n')).toMatch(/General purchase 2: no supplier/);

    const invoices = (await admin.call('listInvoices', { query: { limit: '50' } })).json;
    expect(invoices.total).toBe(7);
    const jan = invoices.data.find((i: { invoiceDate: string; register: string }) => i.invoiceDate === '2026-01-10');
    expect(jan).toMatchObject({ status: 'received', total: '1250.50', paymentState: 'paid' });
    expect(jan.summary).toMatch(/^January order Imported from the old register, entered by Nana Mensah/);
    const paper = invoices.data.find((i: { invoiceDate: string }) => i.invoiceDate === '2026-01-12');
    expect(paper.summary).toBe('Printer paper (ream)');
    const bleach = await admin.call('getInvoice', { params: { id: invoices.data.find((i: { invoiceDate: string }) => i.invoiceDate === '2026-02-12').id } });
    expect(bleach.json.lines[0]).toMatchObject({ description: 'Bleach (litres) (2.5 @ 12.00)', qty: 1, lineTotal: '30.00' });

    const pending = (await admin.call('listCheques', { query: { status: 'pending' } })).json.data.map((c: { chequeNo: string }) => c.chequeNo).sort();
    expect(pending).toEqual(['004501-4', '004502']);
    const statement = await admin.call('supplierStatement', { params: { id: jan.supplierId } });
    expect(statement.status).toBe(200);
  });

  it('refuses to import the same file twice unless forced', async () => {
    await expect(importPrototype(db, file, { userId: adminId })).rejects.toThrow(/already imported/);
  });
});
