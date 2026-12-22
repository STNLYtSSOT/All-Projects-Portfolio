/**
 * Demo data: a year of realistic activity for a small Ghanaian clinic, generated
 * with a fixed seed so every load shows the same records (dates move with today).
 * All names of people and companies are invented.
 */
import { DEFAULT_BANKS, multiplyMoney, type ProductForm, type Unit } from '@vednan/shared';
import { addDays, at, createRandom, isoToday } from './random.ts';
import { addPayment, createInvoice, issueStock, onHandMap, planIssue, receiveInvoice, requestVoid, transferStock, type Ctx } from './ops.ts';
import type { MockDb, UserRow } from './store.ts';

/** Demo sign-in details, shown on the demo sign-in screen. */
export const DEMO_PASSWORD = 'Vednan-Demo-2026';
export const DEMO_PIN = '246810';

type ProductSeed = [name: string, strength: string | null, form: ProductForm, unit: Unit, category: string, unitCost: number, reorderLevel: number, dailyUse: number];

const PRODUCTS: ProductSeed[] = [
  ['Paracetamol', '500 mg', 'tablet', 'tablet', 'Analgesics', 0.1, 1000, 60],
  ['Ibuprofen', '400 mg', 'tablet', 'tablet', 'Analgesics', 0.25, 500, 25],
  ['Diclofenac', '75 mg/3 ml', 'injection', 'ampoule', 'Analgesics', 2.5, 50, 3],
  ['Paracetamol syrup', '120 mg/5 ml', 'syrup', 'bottle', 'Analgesics', 6.5, 30, 2],
  ['Amoxicillin', '500 mg', 'capsule', 'capsule', 'Antibiotics', 0.45, 600, 30],
  ['Amoxicillin suspension', '125 mg/5 ml', 'suspension', 'bottle', 'Antibiotics', 9, 20, 1],
  ['Ciprofloxacin', '500 mg', 'tablet', 'tablet', 'Antibiotics', 0.6, 300, 12],
  ['Metronidazole', '400 mg', 'tablet', 'tablet', 'Antibiotics', 0.2, 500, 20],
  ['Ceftriaxone', '1 g', 'injection', 'vial', 'Antibiotics', 8, 40, 3],
  ['Gentamicin', '80 mg/2 ml', 'injection', 'ampoule', 'Antibiotics', 1.8, 40, 2],
  ['Cotrimoxazole', '480 mg', 'tablet', 'tablet', 'Antibiotics', 0.15, 400, 15],
  ['Artemether/Lumefantrine', '20/120 mg', 'tablet', 'tablet', 'Antimalarials', 0.9, 480, 24],
  ['Artesunate', '60 mg', 'injection', 'vial', 'Antimalarials', 12, 30, 2],
  ['Malaria rapid test', null, 'device', 'kit', 'Lab & diagnostics', 4.5, 100, 8],
  ['Oral rehydration salts', null, 'powder', 'sachet', 'Fluids & electrolytes', 1.2, 100, 6],
  ['Normal saline 0.9%', '500 ml', 'infusion', 'bag', 'Fluids & electrolytes', 7.5, 60, 4],
  ['Dextrose 5%', '500 ml', 'infusion', 'bag', 'Fluids & electrolytes', 8, 40, 2],
  ["Ringer's lactate", '500 ml', 'infusion', 'bag', 'Fluids & electrolytes', 8.5, 40, 2],
  ['Metformin', '500 mg', 'tablet', 'tablet', 'Chronic care', 0.2, 600, 25],
  ['Amlodipine', '5 mg', 'tablet', 'tablet', 'Chronic care', 0.18, 600, 22],
  ['Lisinopril', '10 mg', 'tablet', 'tablet', 'Chronic care', 0.3, 300, 10],
  ['Omeprazole', '20 mg', 'capsule', 'capsule', 'Chronic care', 0.25, 300, 12],
  ['Salbutamol inhaler', '100 mcg', 'inhaler', 'piece', 'Chronic care', 28, 10, 0.3],
  ['Hydrocortisone', '100 mg', 'injection', 'vial', 'Emergency', 15, 15, 0.5],
  ['Ferrous sulphate', '200 mg', 'tablet', 'tablet', 'Vitamins & supplements', 0.08, 500, 15],
  ['Folic acid', '5 mg', 'tablet', 'tablet', 'Vitamins & supplements', 0.05, 500, 15],
  ['Zinc', '20 mg', 'tablet', 'tablet', 'Vitamins & supplements', 0.12, 300, 8],
  ['Albendazole', '400 mg', 'tablet', 'tablet', 'Antiparasitics', 0.8, 100, 3],
  ['Chlorpheniramine', '4 mg', 'tablet', 'tablet', 'Antihistamines', 0.06, 300, 8],
  ['Syringe 5 ml', null, 'consumable', 'piece', 'Medical consumables', 0.6, 300, 15],
  ['IV cannula 20G', null, 'consumable', 'piece', 'Medical consumables', 3.5, 60, 3],
  ['Examination gloves', 'Medium', 'consumable', 'box', 'Medical consumables', 45, 10, 0.4],
  ['Gauze roll', null, 'consumable', 'roll', 'Medical consumables', 12, 20, 0.6],
  ['Infusion giving set', null, 'consumable', 'piece', 'Medical consumables', 4, 50, 3],
  ['Alcohol swabs', null, 'consumable', 'box', 'Medical consumables', 18, 10, 0.3],
];

const MEDICAL_SUPPLIERS = [
  'Adom Pharma Distributors',
  'Nkabom Medical Supplies',
  'Asafo Healthcare Ltd',
  'Volta Medics Wholesale',
  'Sunrise Surgicals',
  'Akwaaba Pharmaceuticals',
];
const GENERAL_SUPPLIERS = ['Accra Office World', 'CleanPro Services Ghana', 'Osu Stationers'];
const SERVICE_SUPPLIERS = ['SafeGuard Security Services', 'AquaFix Plumbing'];

const GENERAL_ITEMS: [string, number][] = [
  ['A4 printer paper (ream)', 45],
  ['Toner cartridge', 380],
  ['Liquid detergent 5 L', 85],
  ['Bleach 5 L', 60],
  ['Hand soap refills', 30],
  ['Waste bin liners (pack)', 35],
  ['Patient record books', 25],
];

const SERVICES: [string, number, number][] = [
  ['Security services (monthly)', 1500, 1500],
  ['Cleaning allowance', 600, 600],
  ['Staff transport allowance', 400, 900],
  ['Plumbing repair', 150, 650],
  ['Generator servicing', 300, 800],
];

/** Not reordered in the last weeks, so the demo shows low and out-of-stock items. */
const RUNNING_LOW = ['Amoxicillin suspension', 'Salbutamol inhaler', 'Gauze roll', 'Metformin', 'Ceftriaxone'];

const DESTINATIONS = ['Outpatients', 'Ward A', 'Maternity', 'Emergency room', 'Laboratory'];

export function createSeedDb(today = isoToday()): MockDb {
  const r = createRandom();
  const id = r.uuid;
  const start = addDays(today, -365);
  const t0 = at(start, 8);

  const stamp = (createdBy: string | null = null, when = t0) => ({ createdAt: when, updatedAt: when, createdBy });

  const user = (name: string, username: string, role: UserRow['role'], email: string | null): UserRow => {
    const usesPassword = role === 'admin' || role === 'manager';
    return {
      id: id(),
      name,
      username,
      email,
      role,
      pin: usesPassword ? null : DEMO_PIN,
      password: usesPassword ? DEMO_PASSWORD : null,
      mfaEnabled: usesPassword,
      mustChangeSecret: false,
      isActive: true,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: at(addDays(today, -1), 8, 30),
      ...stamp(),
    };
  };
  const users = [
    user('Ama Owusu', 'ama', 'admin', 'ama.owusu@vednan.example'),
    user('Kwame Asante', 'kwame', 'manager', 'kwame.asante@vednan.example'),
    user('Efua Boateng', 'efua', 'storekeeper', null),
    user('Yaw Darko', 'yaw', 'accounts', null),
    user('Akosua Mensah', 'akosua', 'viewer', null),
  ];
  const [admin, manager, storekeeper, accounts] = users as [UserRow, UserRow, UserRow, UserRow, UserRow];

  const locations = [
    { id: id(), name: 'Main store', type: 'store' as const, isActive: true, ...stamp(admin.id) },
    { id: id(), name: 'Pharmacy counter', type: 'pharmacy' as const, isActive: true, ...stamp(admin.id) },
  ];
  const mainStore = locations[0]!;

  const categoryNames = [...new Set(PRODUCTS.map((p) => p[4]))];
  const categories = [
    ...categoryNames.map((name) => ({
      id: id(),
      name,
      kind: name === 'Medical consumables' || name === 'Lab & diagnostics' ? ('consumable' as const) : ('medication' as const),
      isActive: true,
      ...stamp(admin.id),
    })),
    { id: id(), name: 'Office & cleaning', kind: 'general' as const, isActive: true, ...stamp(admin.id) },
    { id: id(), name: 'Services & allowances', kind: 'service' as const, isActive: true, ...stamp(admin.id) },
  ];
  const catId = (name: string) => categories.find((c) => c.name === name)!.id;

  const banks = DEFAULT_BANKS.map((name) => ({ id: id(), name, isActive: true, ...stamp(admin.id) }));

  const products = PRODUCTS.map(([name, strength, form, unit, category, , reorderLevel]) => ({
    id: id(),
    name,
    genericName: null,
    brand: null,
    strength,
    form,
    unit,
    packSize: unit === 'tablet' || unit === 'capsule' ? 100 : unit === 'ampoule' || unit === 'vial' ? 10 : 1,
    categoryId: catId(category),
    reorderLevel,
    reorderQty: reorderLevel * 2,
    barcode: null,
    isControlled: false,
    storageNotes: form === 'injection' || form === 'infusion' ? 'Store below 25°C, away from light' : null,
    isActive: true,
    ...stamp(admin.id),
  }));
  const seedOf = (productId: string) => PRODUCTS[products.findIndex((p) => p.id === productId)]!;

  const phone = () => `0${r.pick(['24', '20', '54', '55', '26', '27'])}${r.int(1000000, 9999999)}`;
  const supplier = (name: string, kind: 'medical' | 'general' | 'service') => ({
    id: id(),
    name,
    kind,
    phone: phone(),
    email: null,
    address: r.pick(['Accra', 'Tema', 'Kumasi', 'Kasoa', 'Madina']),
    tin: `C00${r.int(10000000, 99999999)}`,
    contactPerson: null,
    notes: null,
    isActive: true,
    ...stamp(manager.id),
  });
  const suppliers = [
    ...MEDICAL_SUPPLIERS.map((n) => supplier(n, 'medical')),
    ...GENERAL_SUPPLIERS.map((n) => supplier(n, 'general')),
    ...SERVICE_SUPPLIERS.map((n) => supplier(n, 'service')),
  ];
  const ofKind = (k: string) => suppliers.filter((s) => s.kind === k);

  const db: MockDb = {
    today,
    users,
    devices: users
      .filter((u) => u.pin)
      .map((u): MockDb['devices'][number] => ({
        id: id(),
        userId: u.id,
        name: 'Front desk PC',
        approvedBy: admin.id,
        approvedAt: t0,
        revokedAt: null,
        lastSeenAt: at(addDays(today, -1), 9),
        note: null,
        createdAt: t0,
      })),
    locations,
    categories,
    banks,
    settings: {
      clinicName: 'Vednan Medical Centre',
      clinicAddress: 'Accra, Ghana',
      clinicPhone: null,
      clinicEmail: null,
      logoUrl: null,
      expiryWarningDays: [30, 60, 90],
      lowStockEmailEnabled: true,
      alertEmails: ['kwame.asante@vednan.example'],
      sessionIdleMinutes: 30,
      defaultLocationId: mainStore.id,
    },
    products,
    suppliers,
    invoices: [],
    invoiceLines: [],
    payments: [],
    batches: [],
    movements: [],
    issues: [],
    transfers: [],
    minimums: [],
    adjustments: [],
    voidRequests: [],
    counts: [],
    audit: [],
    sessionUserId: null,
  };

  const bank = () => r.pick(banks.slice(0, -1)).id;
  let chequeNo = 104200;
  let invoiceNo = 5100;

  /** Pay an invoice the way the clinic would: older ones in full, recent ones less so. */
  const settle = (ctx: Ctx, invoiceId: string, total: string, date: string, ageDays: number) => {
    const roll = r.next();
    const method = r.pick(['cheque', 'cheque', 'momo', 'cash', 'bank_transfer'] as const);
    const unpaid = ageDays < 20 && roll < 0.35;
    if (unpaid) return;
    const partial = ageDays < 60 && roll < 0.55;
    const amount = partial ? multiplyMoney(total, 0.5) : total;
    if (amount === '0.00') return;
    const p = addPayment(ctx, invoiceId, {
      amount,
      method,
      paidOn: addDays(date, r.int(0, 7)),
      bankId: method === 'cheque' || method === 'bank_transfer' ? bank() : null,
      chequeNo: method === 'cheque' ? String(chequeNo++).padStart(6, '0') : null,
      momoRef: method === 'momo' ? `MP${r.int(100000000, 999999999)}` : null,
      transferRef: method === 'bank_transfer' ? `TRF${r.int(10000, 99999)}` : null,
    });
    // Cheques older than ~3 weeks have cleared.
    if (p.method === 'cheque' && ageDays > 21) {
      p.status = 'cleared';
      p.clearedOn = addDays(p.paidOn, r.int(2, 6));
    }
  };

  // Walk day by day so stock exists before it is issued.
  // Up to yesterday: today starts empty, so nothing in the demo is "later today" than the clock.
  for (let d = 0; d < 365; d++) {
    const date = addDays(start, d);
    const age = 365 - d;
    db.today = date; // FEFO and expiry checks run as of the simulated day
    const ctx = (who: UserRow, hh = 10): Ctx => ({ db, userId: who.id, now: at(date, hh, r.int(0, 59)), id });
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (dow === 0) continue; // closed Sundays

    // Medication deliveries roughly weekly, sized to restock what is running low.
    if (dow === 2 || (dow === 5 && r.chance(0.5))) {
      const levels = onHandMap(db);
      const stockOf = (pid: string) =>
        db.batches.filter((b) => b.productId === pid && b.expiryDate > date).reduce((s, b) => s + (levels.get(`${b.id}|${mainStore.id}`) ?? 0), 0);
      const needs = products.filter((p) => stockOf(p.id) < p.reorderLevel * 1.5);
      // Leave a few products short near the end so the demo shows low-stock alerts.
      const pool = (age < 25 ? needs.filter((_, i) => i % 3 === 0) : needs).filter(
        (p) => !(age < 45 && RUNNING_LOW.includes(p.name)),
      );
      const chosen = r.shuffle(pool).slice(0, r.int(3, 7));
      if (chosen.length) {
        const sup = r.pick(ofKind('medical'));
        const c = ctx(storekeeper, 9);
        const inv = createInvoice(c, {
          register: 'medication',
          supplierId: sup.id,
          invoiceNo: `INV-${invoiceNo++}`,
          invoiceDate: date,
          notes: null,
          payments: [],
          lines: chosen.map((p) => {
            const [, , , , , cost, level] = seedOf(p.id);
            // A few short-dated batches arrive in the last quarter so expiry alerts show.
            const shelfDays = age < 100 && r.chance(0.12) ? r.int(age + 5, age + 80) : r.int(300, 900);
            return {
              productId: p.id,
              description: [p.name, p.strength].filter(Boolean).join(' '),
              qty: Math.max(level * 2, 10),
              unitCost: cost.toFixed(2),
              batchNo: `${p.name.slice(0, 3).toUpperCase()}${r.int(1000, 9999)}`,
              expiryDate: addDays(date, shelfDays),
            };
          }),
        });
        receiveInvoice(c, inv.id, mainStore.id);
        settle(ctx(accounts, 14), inv.id, inv.total, date, age);
      }
    }

    // Daily issues to wards and the pharmacy counter, earliest expiry first.
    if (d > 3) {
      // Two or three issues a day (wards, OPD counter), together roughly one day's use.
      const lines = products
        .map((p) => {
          const daily = seedOf(p.id)[7];
          const qty = daily >= 1 ? Math.round(daily * (0.7 + r.next() * 0.6)) : r.chance(daily) ? 1 : 0;
          return { productId: p.id, qty };
        })
        .filter((l) => l.qty > 0);
      const plan = planIssue(db, mainStore.id, lines);
      const feasible = plan.filter((p) => p.shortBy === 0).map((p) => p.line);
      const parts = [feasible.filter((_, i) => i % 2 === 0), feasible.filter((_, i) => i % 2 === 1)];
      for (const part of parts)
        if (part.length) {
          const hh = r.int(9, 16);
          issueStock(
            { ...ctx(storekeeper, hh), now: at(date, hh, r.int(0, 59)) },
            { locationId: mainStore.id, issuedTo: r.pick(DESTINATIONS), purpose: null, issuedAt: at(date, hh), lines: part },
          );
        }
    }

    // A slow-moving batch bought too generously: it expires with stock left (expiry-loss demo).
    if (age === 150) {
      const hydro = products.find((p) => p.name === 'Hydrocortisone')!;
      const c = ctx(storekeeper, 9);
      const inv = createInvoice(c, {
        register: 'medication',
        supplierId: ofKind('medical')[2]!.id,
        invoiceNo: `INV-${invoiceNo++}`,
        invoiceDate: date,
        notes: 'Bulk offer',
        payments: [],
        lines: [{ productId: hydro.id, description: 'Hydrocortisone 100 mg', qty: 150, unitCost: '13.50', batchNo: 'HYD0412', expiryDate: addDays(today, -12) }],
      });
      receiveInvoice(c, inv.id, mainStore.id);
      settle(ctx(accounts, 14), inv.id, inv.total, date, age);
    }

    // General purchases about twice a month.
    if ((dow === 3 && r.chance(0.5)) || d === 365 - 4) {
      const sup = r.pick(ofKind('general'));
      const c = ctx(accounts, 11);
      const inv = createInvoice(c, {
        register: 'general',
        supplierId: sup.id,
        invoiceNo: `G-${r.int(1000, 9999)}`,
        invoiceDate: date,
        notes: null,
        payments: [],
        lines: r
          .shuffle(GENERAL_ITEMS)
          .slice(0, r.int(1, 3))
          .map(([description, cost]) => ({ productId: null, description, qty: r.int(1, 6), unitCost: cost.toFixed(2) })),
      });
      settle(ctx(accounts, 15), inv.id, inv.total, date, age);
    }

    // Services and allowances: security on the 1st, the rest now and then.
    const dom = Number(date.slice(8, 10));
    const services = SERVICES.filter(([desc]) => (desc.startsWith('Security') ? dom === 1 : r.chance(0.025)));
    for (const [description, min, max] of services) {
      const c = ctx(accounts, 12);
      const sup = description.startsWith('Security')
        ? ofKind('service')[0]!
        : description.startsWith('Plumbing')
          ? ofKind('service')[1]!
          : null;
      const inv = createInvoice(c, {
        register: 'service',
        supplierId: sup?.id ?? null,
        invoiceNo: null,
        invoiceDate: date,
        notes: null,
        payments: [],
        lines: [{ productId: null, description, qty: 1, unitCost: (Math.round(r.int(min, max) / 10) * 10).toFixed(2) }],
      });
      settle(ctx(accounts, 15), inv.id, inv.total, date, age);
    }
  }

  db.today = today;

  // A second administrator, since nobody approves their own requests.
  users.push(user('Adwoa Sarpong', 'adwoa', 'admin', 'adwoa.sarpong@vednan.example'));

  // The pharmacy counter: topped up from the main store two days ago, with some sold since.
  const counter = locations[1]!;
  const topUp = (d: number, hh: number): Ctx => ({ db, userId: storekeeper.id, now: at(addDays(today, d), hh), id });
  const COUNTER: [name: string, moved: number, sold: number, min: number | null][] = [
    ['Paracetamol', 300, 260, 100],
    ['Ibuprofen', 150, 40, 50],
    ['Paracetamol syrup', 6, 6, null],
    ['Diclofenac', 12, 4, 10],
  ];
  const counterLines = COUNTER.map(([name, moved, sold, min]) => {
    const p = products.find((x) => x.name === name)!;
    const [plan] = planIssue(db, mainStore.id, [{ productId: p.id, qty: moved }]);
    const total = plan!.allocations.reduce((s, a) => s + a.qty, 0);
    if (min !== null) db.minimums.push({ productId: p.id, locationId: counter.id, minLevel: min });
    return { p, sold: Math.min(sold, total), allocations: plan!.allocations };
  });
  transferStock(topUp(-2, 9), { fromLocationId: mainStore.id, toLocationId: counter.id, notes: 'Weekly top-up', lines: counterLines.flatMap((l) => l.allocations.map((a) => ({ batchId: a.batch.id, qty: a.qty }))) });
  issueStock(topUp(-1, 16), { locationId: counter.id, issuedTo: 'Outpatients', purpose: 'Dispensed at the counter', issuedAt: at(addDays(today, -1), 16), lines: counterLines.filter((l) => l.sold > 0).map((l) => ({ productId: l.p.id, qty: l.sold })) });

  // An unpaid entry the manager says was typed in twice, waiting for an administrator.
  const twice = db.invoices.findLast((i) => i.register === 'general' && i.status === 'received' && !db.payments.some((p) => p.invoiceId === i.id));
  if (twice) requestVoid({ db, userId: manager.id, now: at(addDays(today, -1), 14), id }, { invoiceId: twice.id }, 'Same receipt entered twice');

  // One damaged-stock request waiting for an administrator.
  const someBatch = db.batches.find((b) => (onHandMap(db).get(`${b.id}|${mainStore.id}`) ?? 0) > 5);
  if (someBatch)
    db.adjustments.push({
      id: id(),
      locationId: mainStore.id,
      batchId: someBatch.id,
      type: 'damage',
      qtyChange: -2,
      reason: 'Two bottles broken when the shelf collapsed',
      status: 'pending',
      decidedBy: null,
      decidedAt: null,
      decisionNote: null,
      ...stamp(storekeeper.id, at(addDays(today, -1), 15)),
    });

  // A new tablet in the pharmacy, waiting for the admin to allow PIN sign-in on it.
  db.devices.push({
    id: id(),
    userId: users.find((u) => u.username === 'akosua')!.id,
    name: 'Pharmacy tablet',
    approvedBy: null,
    approvedAt: null,
    revokedAt: null,
    lastSeenAt: at(addDays(today, -1), 11),
    note: 'Asked for at the pharmacy counter',
    createdAt: at(addDays(today, -1), 11),
  });

  // Sign-ins for the activity feed.
  for (const u of [admin, manager, storekeeper, accounts])
    db.audit.push({ id: id(), at: at(today, 8, r.int(0, 50)), userId: u.id, action: 'sign_in', entity: 'session', entityId: null, before: null, after: null, ip: '127.0.0.1', device: 'Front desk PC' });

  return db;
}
