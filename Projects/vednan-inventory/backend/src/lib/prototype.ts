/**
 * Import the clinic's old Python register (a SQLite file) into this database.
 *
 * The old app kept three registers of lump-sum purchases with one payment each.
 * Each old row becomes a received, historical invoice with that one payment:
 *   purchases            -> medication register, no lines (the old app had no item detail)
 *   general_purchases    -> general register, one line (item, quantity, unit cost)
 *   services_allowances  -> service register, one line, no supplier
 * Suppliers and general suppliers become suppliers of kind medical and general,
 * reusing any with the same name. Banks are matched by name or created.
 * Old users, PINs and the old audit log are not copied; who entered each row is
 * kept in the invoice notes.
 *
 * Everything runs in one transaction: either all of it lands or none of it does.
 */
import { DatabaseSync } from 'node:sqlite';
import { addMoney } from '@vednan/shared';
import { and, eq, sql } from 'drizzle-orm';
import { schema as s, type Db, type Tx } from '../db/client.ts';

type Row = Record<string, string | number | null>;
const MARKER = 'prototypeImport';
/** General purchases need a supplier here; the old app allowed none. */
export const UNKNOWN_SUPPLIER = 'Unknown supplier (old register)';

export interface ImportSummary {
  suppliers: { created: number; reused: number };
  banks: { created: number };
  invoices: { medication: number; general: number; service: number };
  payments: { cheque: number; momo: number; cash: number; pendingCheques: number };
  total: string;
  warnings: string[];
}

export interface ImportOptions {
  /** The admin the imported rows are recorded against. */
  userId: string;
  dryRun?: boolean;
  /** Import again even though an earlier import is recorded. */
  force?: boolean;
}

class DryRun extends Error {}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const amount = (v: unknown) => addMoney('0', (Math.round(Number(v) * 100) / 100).toFixed(2));
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

function readOld(file: string) {
  const old = new DatabaseSync(file, { readOnly: true });
  try {
    const tables = new Set((old.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as Row[]).map((r) => String(r.name)));
    if (!tables.has('purchases') || !tables.has('suppliers')) throw new Error('This file is not the old Vednan purchase register (no purchases or suppliers table).');
    const all = (table: string, order: string) => (tables.has(table) ? (old.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).all() as Row[]) : []);
    const users = new Map(all('users', 'id').map((u) => [Number(u.id), text(u.display_name) || text(u.username)]));
    return {
      users,
      suppliers: all('suppliers', 'id'),
      generalSuppliers: all('general_suppliers', 'id'),
      purchases: all('purchases', 'purchase_date, id'),
      general: all('general_purchases', 'purchase_date, id'),
      services: all('services_allowances', 'entry_date, id'),
    };
  } finally {
    old.close();
  }
}

export async function importPrototype(db: Db, file: string, opts: ImportOptions): Promise<ImportSummary> {
  const old = readOld(file);
  const summary: ImportSummary = {
    suppliers: { created: 0, reused: 0 },
    banks: { created: 0 },
    invoices: { medication: 0, general: 0, service: 0 },
    payments: { cheque: 0, momo: 0, cash: 0, pendingCheques: 0 },
    total: '0.00',
    warnings: [],
  };

  try {
    await db.transaction(async (tx) => {
      const [done] = await tx.select().from(s.settings).where(eq(s.settings.key, MARKER));
      if (done && !opts.force) throw new Error(`The old register was already imported on ${String((done.value as { at?: string }).at ?? 'an earlier date').slice(0, 10)}. Use --force to import it again.`);

      const supplierIds = { medical: new Map<number, string>(), general: new Map<number, string>() };
      for (const [kind, rows] of [['medical', old.suppliers], ['general', old.generalSuppliers]] as const) {
        for (const r of rows) supplierIds[kind].set(Number(r.id), await supplierFor(tx, r, kind, opts.userId, summary));
      }
      const banks = new Map<string, string>();
      const usedCheques = new Set<string>();
      const ctx = { tx, opts, summary, banks, usedCheques, users: old.users };

      for (const r of old.purchases) {
        const supplierId = supplierIds.medical.get(Number(r.supplier_id));
        if (!supplierId) {
          summary.warnings.push(`Purchase ${r.id}: supplier ${r.supplier_id} is missing, row skipped`);
          continue;
        }
        await addRow(ctx, r, { register: 'medication', supplierId, date: text(r.purchase_date), total: amount(r.amount), line: null });
      }
      for (const r of old.general) {
        const qty = Number(r.quantity);
        const total = amount(r.total_cost);
        const unit = amount(r.unit_cost);
        const item = text(r.item) || 'General item';
        // Quantity x unit cost must equal the line total. When the old numbers don't
        // fit (part units, rounding), keep the total and note the old figures.
        const fits = Number.isInteger(qty) && qty >= 1 && (Math.round(Number(unit) * 100) * qty) === Math.round(Number(total) * 100);
        const line: Line = fits ? { description: item.slice(0, 200), qty, unitCost: unit, total } : { description: `${item.slice(0, 160)} (${qty} @ ${unit})`, qty: 1, unitCost: total, total };
        const supplierId = r.supplier_id == null ? null : supplierIds.general.get(Number(r.supplier_id)) ?? null;
        if (!supplierId) {
          summary.warnings.push(`General purchase ${r.id}: no supplier recorded, filed under "${UNKNOWN_SUPPLIER}"`);
        }
        await addRow(ctx, r, { register: 'general', supplierId: supplierId ?? (await supplierFor(tx, { id: 0, name: UNKNOWN_SUPPLIER }, 'general', opts.userId, summary)), date: text(r.purchase_date), total, line });
      }
      for (const r of old.services) {
        const total = amount(r.amount);
        await addRow(ctx, r, { register: 'service', supplierId: null, date: text(r.entry_date), total, line: { description: text(r.description).slice(0, 200) || 'Service', qty: 1, unitCost: total, total } });
      }

      await tx
        .insert(s.settings)
        .values({ key: MARKER, value: { at: new Date().toISOString(), file: file.split(/[\\/]/).pop(), summary }, updatedBy: opts.userId })
        .onConflictDoUpdate({ target: s.settings.key, set: { value: { at: new Date().toISOString(), file: file.split(/[\\/]/).pop(), summary }, updatedAt: sql`now()`, updatedBy: opts.userId } });
      await tx.insert(s.auditLog).values({ userId: opts.userId, action: 'create', entity: 'import', after: { source: 'old register', ...summary, warnings: summary.warnings.length } });
      if (opts.dryRun) throw new DryRun();
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
  }
  return summary;
}

type Line = { description: string; qty: number; unitCost: string; total: string };
type Ctx = { tx: Tx; opts: ImportOptions; summary: ImportSummary; banks: Map<string, string>; usedCheques: Set<string>; users: Map<number, string> };

async function supplierFor(tx: Tx, r: Row, kind: 'medical' | 'general', userId: string, summary: ImportSummary) {
  const name = text(r.name).slice(0, 120) || `Supplier ${r.id}`;
  const [found] = await tx.select({ id: s.suppliers.id }).from(s.suppliers).where(and(sql`lower(${s.suppliers.name}) = lower(${name})`, eq(s.suppliers.kind, kind)));
  if (found) {
    summary.suppliers.reused++;
    return found.id;
  }
  const [row] = await tx
    .insert(s.suppliers)
    .values({ name, kind, phone: text(r.phone).slice(0, 20) || null, notes: text(r.notes) || null, isActive: Number(r.active ?? 1) === 1, createdBy: userId })
    .returning({ id: s.suppliers.id });
  summary.suppliers.created++;
  return row!.id;
}

async function bankFor(ctx: Ctx, name: string) {
  const key = name.toLowerCase();
  const known = ctx.banks.get(key);
  if (known) return known;
  const [found] = await ctx.tx.select({ id: s.banks.id }).from(s.banks).where(sql`lower(${s.banks.name}) = ${key}`);
  let id = found?.id;
  if (!id) {
    [{ id } = { id: '' }] = await ctx.tx.insert(s.banks).values({ name: name.slice(0, 80), createdBy: ctx.opts.userId }).returning({ id: s.banks.id });
    ctx.summary.banks.created++;
  }
  ctx.banks.set(key, id!);
  return id!;
}

async function addRow(ctx: Ctx, r: Row, inv: { register: 'medication' | 'general' | 'service'; supplierId: string | null; date: string; total: string; line: Line | null }) {
  const { tx, opts, summary } = ctx;
  const label = `${inv.register === 'medication' ? 'Purchase' : inv.register === 'general' ? 'General purchase' : 'Service'} ${r.id}`;
  if (!isDate(inv.date)) {
    summary.warnings.push(`${label}: date "${inv.date}" is not YYYY-MM-DD, row skipped`);
    return;
  }
  if (Number(inv.total) <= 0) {
    summary.warnings.push(`${label}: amount is not above zero, row skipped`);
    return;
  }
  const who = ctx.users.get(Number(r.entered_by));
  const notes = [text(r.notes), `Imported from the old register${who ? `, entered by ${who}` : ''} (row ${r.id}).`].filter(Boolean).join(' ');
  const [row] = await tx
    .insert(s.invoices)
    .values({
      register: inv.register,
      supplierId: inv.supplierId,
      invoiceDate: inv.date,
      status: inv.line ? 'draft' : 'received',
      subtotal: inv.total,
      total: inv.total,
      notes,
      isHistorical: true,
      receivedAt: inv.line ? null : `${inv.date}T12:00:00Z`,
      receivedBy: inv.line ? null : opts.userId,
      createdBy: opts.userId,
    })
    .returning({ id: s.invoices.id });
  const invoiceId = row!.id;
  if (inv.line) {
    await tx.insert(s.invoiceLines).values({ invoiceId, lineNo: 1, description: inv.line.description, qty: inv.line.qty, unitCost: inv.line.unitCost, lineTotal: inv.line.total, createdBy: opts.userId });
    await tx.update(s.invoices).set({ status: 'received', receivedAt: `${inv.date}T12:00:00Z`, receivedBy: opts.userId }).where(eq(s.invoices.id, invoiceId));
  }
  summary.invoices[inv.register]++;
  summary.total = addMoney(summary.total, inv.total);

  const mode = text(r.payment_mode).toLowerCase();
  const cleared = text(r.date_cleared);
  const base = { invoiceId, amount: inv.total, paidOn: inv.date, createdBy: opts.userId };
  if (mode === 'cheque') {
    const bankName = text(r.bank) || 'Unknown bank (old register)';
    const bankId = await bankFor(ctx, bankName);
    let chequeNo = text(r.cheque_number).slice(0, 24) || `OLD-${r.id}`;
    let note: string | null = text(r.cheque_number) ? null : 'Cheque number was not recorded in the old register.';
    if (ctx.usedCheques.has(`${bankId}:${chequeNo.toLowerCase()}`) || (await chequeTaken(tx, bankId, chequeNo))) {
      note = `Cheque ${chequeNo} appears more than once in the old register; this copy was renamed.`;
      chequeNo = `${chequeNo}-${r.id}`.slice(0, 30);
      summary.warnings.push(`${label}: cheque ${text(r.cheque_number)} at ${bankName} is used twice, saved as ${chequeNo}`);
    }
    ctx.usedCheques.add(`${bankId}:${chequeNo.toLowerCase()}`);
    const isCleared = isDate(cleared);
    if (cleared && !isCleared) summary.warnings.push(`${label}: cleared date "${cleared}" is not YYYY-MM-DD, left pending`);
    await tx.insert(s.payments).values({ ...base, method: 'cheque', bankId, chequeNo, notes: note, status: isCleared ? 'cleared' : 'pending', clearedOn: isCleared ? cleared : null, clearedBy: isCleared ? opts.userId : null });
    summary.payments.cheque++;
    if (!isCleared) summary.payments.pendingCheques++;
  } else if (mode === 'momo') {
    const ref = text(r.momo_reference).slice(0, 40);
    await tx.insert(s.payments).values({ ...base, method: 'momo', momoRef: ref || 'not recorded', notes: ref ? null : 'MoMo reference was not recorded in the old register.', status: 'cleared', clearedOn: inv.date });
    summary.payments.momo++;
  } else {
    if (mode !== 'cash') summary.warnings.push(`${label}: payment mode "${text(r.payment_mode)}" is not known, saved as cash`);
    await tx.insert(s.payments).values({ ...base, method: 'cash', status: 'cleared', clearedOn: inv.date });
    summary.payments.cash++;
  }
}

async function chequeTaken(tx: Tx, bankId: string, chequeNo: string) {
  const [hit] = await tx
    .select({ id: s.payments.id })
    .from(s.payments)
    .where(and(eq(s.payments.method, 'cheque'), eq(s.payments.bankId, bankId), sql`lower(${s.payments.chequeNo}) = lower(${chequeNo})`, sql`${s.payments.status} <> 'voided'`));
  return Boolean(hit);
}
