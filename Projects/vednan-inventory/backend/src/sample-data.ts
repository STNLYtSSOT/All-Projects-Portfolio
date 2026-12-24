/**
 * Made-up records, for the test site (a small clinic year) and for the load test (a big one).
 * Everything is built inside Postgres, so even 100,000 rows need almost no memory here.
 *
 * Only ever loads into a database with no users, so it can never mix with real records.
 * The rows obey the same rules as real ones: totals equal their lines, stock equals the
 * ledger, nothing is paid twice. The triggers that check those rules row by row are off
 * while loading, because they would make the big set take many minutes.
 */
import { sql } from 'drizzle-orm';
import { schema as s, type Db } from './db/client.ts';
import { hashSecret } from './lib/crypto.ts';

export interface SampleSize {
  products: number;
  suppliers: number;
  invoices: number;
  /** How far back the first record is. */
  days: number;
}

export const TEST_SITE: SampleSize = { products: 40, suppliers: 12, invoices: 260, days: 365 };
/** About three years at 27 purchases a day, with some 90 stock entries a day. */
export const LOAD_TEST: SampleSize = { products: 800, suppliers: 60, invoices: 30_000, days: 1_095 };

const MEDICINES: [name: string, strength: string, form: string, unit: string][] = [
  ['Paracetamol', '500 mg', 'tablet', 'tablet'], ['Amoxicillin', '500 mg', 'capsule', 'capsule'], ['Artemether/Lumefantrine', '20/120 mg', 'tablet', 'tablet'], ['Metformin', '500 mg', 'tablet', 'tablet'],
  ['Amlodipine', '5 mg', 'tablet', 'tablet'], ['Ciprofloxacin', '500 mg', 'tablet', 'tablet'], ['Ibuprofen', '400 mg', 'tablet', 'tablet'], ['Diclofenac', '75 mg/3 ml', 'injection', 'ampoule'],
  ['Omeprazole', '20 mg', 'capsule', 'capsule'], ['Metronidazole', '400 mg', 'tablet', 'tablet'], ['Azithromycin', '500 mg', 'tablet', 'tablet'], ['Ceftriaxone', '1 g', 'injection', 'vial'],
  ['Normal saline', '500 ml', 'infusion', 'bag'], ["Ringer's lactate", '500 ml', 'infusion', 'bag'], ['Dextrose', '5% 500 ml', 'infusion', 'bag'], ['Oral rehydration salts', '20.5 g', 'powder', 'sachet'],
  ['Zinc sulphate', '20 mg', 'tablet', 'tablet'], ['Folic acid', '5 mg', 'tablet', 'tablet'], ['Ferrous sulphate', '200 mg', 'tablet', 'tablet'], ['Vitamin C', '100 mg', 'tablet', 'tablet'],
  ['Losartan', '50 mg', 'tablet', 'tablet'], ['Lisinopril', '10 mg', 'tablet', 'tablet'], ['Hydrochlorothiazide', '25 mg', 'tablet', 'tablet'], ['Atorvastatin', '20 mg', 'tablet', 'tablet'],
  ['Salbutamol', '100 mcg', 'inhaler', 'piece'], ['Cetirizine', '10 mg', 'tablet', 'tablet'], ['Cough syrup', '100 ml', 'syrup', 'bottle'], ['Paracetamol syrup', '120 mg/5 ml', 'syrup', 'bottle'],
  ['Amoxicillin suspension', '125 mg/5 ml', 'suspension', 'bottle'], ['Clotrimazole', '1% 20 g', 'cream', 'tube'], ['Hydrocortisone', '1% 15 g', 'cream', 'tube'], ['Gentamicin', '80 mg/2 ml', 'injection', 'ampoule'],
  ['Artesunate', '60 mg', 'injection', 'vial'], ['Oxytocin', '10 IU', 'injection', 'ampoule'], ['Chloramphenicol', '0.5% 10 ml', 'drops', 'bottle'], ['Syringe', '5 ml', 'consumable', 'piece'],
  ['Examination gloves', 'medium', 'consumable', 'pair'], ['Cotton wool', '500 g', 'consumable', 'roll'], ['Gauze', '10 cm', 'consumable', 'roll'], ['Malaria test', 'RDT', 'device', 'kit'],
];
const MEDICAL_SUPPLIERS = ['Sample Pharma Ltd', 'Example Chemists', 'Golden Test Medicals', 'Demo Health Supplies', 'Trial Drug House', 'Placeholder Pharmacy', 'Specimen Medical Store'];
const GENERAL_SUPPLIERS = ['Sample Stationery', 'Example Cleaning Co', 'Test Hardware', 'Demo Electricals', 'Trial Water Company'];
const GENERAL_ITEMS = ['A4 paper', 'Printer toner', 'Liquid soap', 'Bleach', 'Light bulbs', 'Drinking water', 'Bin liners', 'Folders'];
const SERVICES = ['Generator servicing', 'Transport allowance', 'Laboratory maintenance', 'Cleaning service', 'Internet subscription', 'Locum allowance'];

/** A different but repeatable number from 0 to n-1 for each row. */
const pick = (seed: string, n: string | number) => `((hashtextextended(${seed}, 0) & 2147483647) % (${n}))::int`;
const list = (values: string[]) => `ARRAY[${values.map((v) => `'${v.replace(/'/g, "''")}'`).join(',')}]::text[]`;
const nth = (values: string[], i: string) => `(${list(values)})[1 + (${i}) % ${values.length}]`;

/** Fill an empty database. `people` are the staff; everything is recorded in their names. Returns their ids. */
export async function loadSampleData(db: Db, size: SampleSize, people: (typeof s.users.$inferInsert)[]): Promise<string[]> {
  return db.transaction(async (tx) => {
    // One statement at a time: PGlite does not take several at once.
    const run = async (text: string) => {
      for (const one of text.split(/;\s*\n/)) if (one.trim()) await tx.execute(sql.raw(one));
    };
    // Two starts at the same moment must not both load.
    await run('LOCK TABLE users IN EXCLUSIVE MODE');
    const [used] = await tx.select({ id: s.users.id }).from(s.users).limit(1);
    if (used) throw new Error('This database already has users. Sample data only goes into a new, empty database.');

    const users = (await tx.insert(s.users).values(people).returning({ id: s.users.id })).map((u) => u.id);
    const by = (seed: string) => `(${list(users)})[1 + ${pick(seed, users.length)}]::uuid`;
    const [store] = await tx.insert(s.locations).values({ name: 'Main store', type: 'store', createdBy: users[0] }).returning({ id: s.locations.id });
    const [counter] = await tx.insert(s.locations).values({ name: 'Pharmacy counter', type: 'pharmacy', createdBy: users[0] }).returning({ id: s.locations.id });

    const guarded = ['invoices', 'invoice_lines', 'payments', 'stock_movements'];
    for (const t of guarded) await run(`ALTER TABLE ${t} DISABLE TRIGGER USER`);

    await run(`INSERT INTO categories (name, kind) VALUES ('Medicines', 'medication'), ('Antibiotics', 'medication'), ('Consumables', 'consumable')`);
    await run(`INSERT INTO banks (name) VALUES ('GCB Bank'), ('Ecobank'), ('Absa Bank'), ('Fidelity Bank')`);

    const m = (i: 0 | 1 | 2 | 3) => nth(MEDICINES.map((x) => x[i]), 'n');
    await run(`
      CREATE TEMP TABLE t_products ON COMMIT DROP AS SELECT n, gen_random_uuid() AS id FROM generate_series(0, ${size.products - 1}) n;
      INSERT INTO products (id, name, strength, form, unit, category_id, reorder_level, reorder_qty)
      SELECT id, ${m(0)} || CASE WHEN n >= ${MEDICINES.length} THEN ' ' || (1 + n / ${MEDICINES.length}) ELSE '' END, ${m(1)}, ${m(2)}::product_form, ${m(3)}::unit,
        (SELECT c.id FROM categories c WHERE c.name = CASE WHEN ${m(2)} IN ('consumable','device') THEN 'Consumables' WHEN n % 5 = 1 THEN 'Antibiotics' ELSE 'Medicines' END),
        50 + 10 * (n % 10), 500
      FROM t_products`);
    const medical = Math.max(1, Math.round(size.suppliers * 0.6));
    await run(`
      CREATE TEMP TABLE t_suppliers ON COMMIT DROP AS SELECT n, gen_random_uuid() AS id, CASE WHEN n < ${medical} THEN 'medical' ELSE 'general' END AS kind FROM generate_series(0, ${size.suppliers - 1}) n;
      INSERT INTO suppliers (id, name, kind, phone)
      SELECT id, CASE kind WHEN 'medical' THEN ${nth(MEDICAL_SUPPLIERS, 'n')} || CASE WHEN n >= ${MEDICAL_SUPPLIERS.length} THEN ' ' || (1 + n / ${MEDICAL_SUPPLIERS.length}) ELSE '' END
        ELSE ${nth(GENERAL_SUPPLIERS, `n - ${medical}`)} || CASE WHEN n - ${medical} >= ${GENERAL_SUPPLIERS.length} THEN ' ' || (1 + (n - ${medical}) / ${GENERAL_SUPPLIERS.length}) ELSE '' END END, kind::supplier_kind, '0200000000'
      FROM t_suppliers`);

    // Purchases in all three registers, 60% medication, 25% general, 15% services. n = 0 is the newest.
    await run(`
      CREATE TEMP TABLE t_inv ON COMMIT DROP AS
      SELECT n, gen_random_uuid() AS id, (current_date - (n::bigint * ${size.days} / ${size.invoices})::int) AS d,
        CASE WHEN n % 20 < 12 THEN 'medication' WHEN n % 20 < 17 THEN 'general' ELSE 'service' END AS register
      FROM generate_series(0, ${size.invoices - 1}) n;
      CREATE TEMP TABLE t_line ON COMMIT DROP AS
      SELECT i.n, i.id AS invoice_id, i.d, i.register, l AS line_no, gen_random_uuid() AS id, gen_random_uuid() AS batch_id,
        CASE WHEN i.register = 'medication' THEN (SELECT p.id FROM t_products p WHERE p.n = ${pick("'p' || i.n || '-' || l", size.products)}) END AS product_id,
        CASE i.register WHEN 'medication' THEN 100 + 10 * ${pick("'q' || i.n || '-' || l", 40)} WHEN 'general' THEN 1 + ${pick("'q' || i.n", 20)} ELSE 1 END AS qty,
        CASE i.register WHEN 'medication' THEN 0.20 + 0.05 * ${pick("'c' || i.n || '-' || l", 90)} WHEN 'general' THEN 10 + ${pick("'c' || i.n", 90)} ELSE 100 + 10 * ${pick("'c' || i.n", 90)} END::numeric(20,8) AS unit_cost
      FROM t_inv i CROSS JOIN LATERAL generate_series(1, CASE WHEN i.register = 'medication' THEN 1 + ${pick("'l' || i.n", 4)} ELSE 1 END) l;
      ANALYZE t_line;
      INSERT INTO invoices (id, register, supplier_id, invoice_no, invoice_date, status, subtotal, total, received_at, received_into_location_id, created_by, received_by, created_at, updated_at)
      SELECT i.id, i.register::register,
        CASE i.register WHEN 'medication' THEN (SELECT x.id FROM t_suppliers x WHERE x.n = ${pick("'s' || i.n", medical)})
          WHEN 'general' THEN (SELECT x.id FROM t_suppliers x WHERE x.n = ${medical} + ${pick("'s' || i.n", Math.max(1, size.suppliers - medical))}) END,
        CASE WHEN i.register <> 'service' THEN 'INV-' || lpad((${size.invoices} - i.n)::text, 6, '0') END, i.d, 'received', t.total, t.total, i.d + time '09:00',
        CASE WHEN i.register = 'medication' THEN '${store!.id}'::uuid END, ${by("'u' || i.n")}, ${by("'u' || i.n")}, i.d + time '09:00', i.d + time '09:00'
      FROM t_inv i JOIN (SELECT invoice_id, sum(round(qty * unit_cost, 2)) AS total FROM t_line GROUP BY 1) t ON t.invoice_id = i.id;
      INSERT INTO invoice_lines (id, invoice_id, line_no, product_id, description, qty, unit_cost, line_total, batch_no, expiry_date, created_at)
      SELECT l.id, l.invoice_id, l.line_no, l.product_id,
        CASE l.register WHEN 'medication' THEN (SELECT p.name || ' ' || p.strength FROM products p WHERE p.id = l.product_id) WHEN 'general' THEN ${nth(GENERAL_ITEMS, 'l.n')} ELSE ${nth(SERVICES, 'l.n')} END,
        l.qty, l.unit_cost, round(l.qty * l.unit_cost, 2),
        CASE WHEN l.product_id IS NOT NULL THEN 'B' || l.n || '-' || l.line_no END, CASE WHEN l.product_id IS NOT NULL THEN l.d + 200 + ${pick("'e' || l.n || '-' || l.line_no", 500)} END, l.d + time '09:00'
      FROM t_line l;
      INSERT INTO batches (id, product_id, batch_no, expiry_date, unit_cost, supplier_id, invoice_line_id, created_at)
      SELECT l.batch_id, l.product_id, il.batch_no, il.expiry_date, l.unit_cost, i.supplier_id, l.id, il.created_at
      FROM t_line l JOIN invoice_lines il ON il.id = l.id JOIN invoices i ON i.id = l.invoice_id WHERE l.product_id IS NOT NULL`);

    // Most are paid in full, some in part, some not yet. Recent cheques are still pending.
    await run(`
      INSERT INTO payments (invoice_id, amount, method, paid_on, bank_id, cheque_no, cheque_date, momo_ref, status, cleared_on, created_by, created_at)
      SELECT id, amount, method::payment_method, invoice_date, CASE WHEN method IN ('cheque','bank_transfer') THEN (SELECT b.id FROM banks b ORDER BY b.name OFFSET n % 4 LIMIT 1) END,
        CASE WHEN method = 'cheque' THEN lpad((n + 1)::text, 6, '0') END, CASE WHEN method = 'cheque' THEN invoice_date END, CASE WHEN method = 'momo' THEN 'MM' || lpad(n::text, 8, '0') END,
        (CASE WHEN method = 'cheque' AND invoice_date > current_date - 14 THEN 'pending' ELSE 'cleared' END)::payment_status,
        CASE WHEN method <> 'cheque' OR invoice_date <= current_date - 14 THEN invoice_date END, created_by, created_at
      FROM (
        SELECT t.n, i.id, i.invoice_date, i.created_by, i.created_at, CASE WHEN t.n % 20 = 7 THEN round(i.total / 2, 2) ELSE i.total END AS amount,
          (ARRAY['cheque','momo','cash','bank_transfer'])[1 + ${pick("'m' || t.n", 4)}] AS method
        FROM t_inv t JOIN invoices i ON i.id = t.id WHERE t.n % 20 <> 3) x
      WHERE amount > 0`);

    // Stock: everything received; older batches are used up in five issues, newer ones partly, and some of each newer batch goes to the counter.
    await run(`
      CREATE TEMP TABLE t_out ON COMMIT DROP AS
      SELECT l.batch_id, l.product_id, l.n, l.line_no, k, (l.n * 5 + k) AS issue_n, LEAST(l.d + 3 * k, current_date) AS d,
        CASE WHEN l.d < current_date - 120 AND ${pick("'k' || l.n || '-' || l.line_no", 60)} > 0 THEN CASE WHEN k = 5 THEN l.qty - 4 * (l.qty / 5) ELSE l.qty / 5 END ELSE l.qty / 10 END AS qty
      FROM t_line l CROSS JOIN generate_series(1, 5) k WHERE l.product_id IS NOT NULL;
      CREATE TEMP TABLE t_issue ON COMMIT DROP AS SELECT issue_n, min(d) AS d, gen_random_uuid() AS id FROM t_out GROUP BY 1;
      ANALYZE t_out;
      ANALYZE t_issue;
      INSERT INTO issues (id, location_id, issued_to, issued_at, created_by, created_at)
      SELECT id, '${store!.id}', (ARRAY['Consulting room','Ward A','Ward B','Laboratory','Patient'])[1 + issue_n % 5], d + time '11:00', ${by("'i' || issue_n")}, d + time '11:00' FROM t_issue;
      INSERT INTO issue_lines (issue_id, batch_id, qty) SELECT i.id, o.batch_id, o.qty FROM t_out o JOIN t_issue i USING (issue_n);
      INSERT INTO stock_movements (batch_id, product_id, location_id, qty, type, ref_type, ref_id, moved_at, created_at)
      SELECT batch_id, product_id, '${store!.id}'::uuid, qty, 'receive'::movement_type, 'invoice'::movement_ref_type, invoice_id, d + time '09:00', d + time '09:00' FROM t_line WHERE product_id IS NOT NULL
      UNION ALL
      SELECT o.batch_id, o.product_id, '${store!.id}'::uuid, -o.qty, 'issue', 'issue', i.id, o.d + time '11:00', o.d + time '11:00' FROM t_out o JOIN t_issue i USING (issue_n);
      CREATE TEMP TABLE t_move ON COMMIT DROP AS
      SELECT gen_random_uuid() AS id, l.batch_id, l.product_id, l.d, l.qty / 5 AS qty FROM t_line l WHERE l.product_id IS NOT NULL AND l.d >= current_date - 120;
      INSERT INTO transfers (id, from_location_id, to_location_id, created_by, created_at) SELECT id, '${store!.id}', '${counter!.id}', '${users[0]}', d + time '10:00' FROM t_move;
      INSERT INTO transfer_lines (transfer_id, batch_id, qty) SELECT id, batch_id, qty FROM t_move;
      INSERT INTO stock_movements (batch_id, product_id, location_id, qty, type, ref_type, ref_id, moved_at, created_at)
      SELECT batch_id, product_id, '${store!.id}'::uuid, -qty, 'transfer_out'::movement_type, 'transfer'::movement_ref_type, id, d + time '10:00', d + time '10:00' FROM t_move
      UNION ALL SELECT batch_id, product_id, '${counter!.id}'::uuid, qty, 'transfer_in', 'transfer', id, d + time '10:00', d + time '10:00' FROM t_move;
      INSERT INTO stock_levels (batch_id, location_id, product_id, on_hand) SELECT batch_id, location_id, product_id, sum(qty) FROM stock_movements GROUP BY 1, 2, 3`);

    await run(`
      INSERT INTO audit_log (user_id, action, entity, entity_id, after, at)
      SELECT created_by, 'receive'::audit_action, 'invoice', id, jsonb_build_object('invoiceNo', invoice_no, 'total', total::text, 'register', register), created_at FROM invoices
      UNION ALL SELECT created_by, 'create'::audit_action, 'issue', id, jsonb_build_object('issuedTo', issued_to), created_at FROM issues`);

    for (const t of guarded) await run(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
    return users;
  });
}

/** Three administrators and a small clinic year, if the database has nobody yet. They choose their own password and set up their phone at the first sign-in, as real people do. */
export async function fillTestSite(db: Db, password: string): Promise<boolean> {
  const [used] = await db.select({ id: s.users.id }).from(s.users).limit(1);
  if (used) return false;
  const passwordHash = await hashSecret(password);
  await loadSampleData(
    db,
    TEST_SITE,
    [['Nana Yeboah', 'nana'], ['Kwabena Yeboah', 'kwabena'], ['Akosua Yeboah', 'akosua']].map(([name, username]) => ({ name: name!, username: username!, email: `${username}@example.com`, role: 'admin' as const, passwordHash, mustChangeSecret: true })),
  );
  return true;
}
