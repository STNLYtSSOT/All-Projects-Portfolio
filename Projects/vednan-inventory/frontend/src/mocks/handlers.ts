/**
 * One mock per contract endpoint. handlers.test.ts fails if any endpoint is missing.
 */
import {
  addMoney,
  buildRegisterBook,
  canRecordRegister,
  expiryDateProblem,
  expiryStatus,
  PASSWORD_ROLES,
  REPORT_NAMES,
  STOCK_REPORTS,
  can,
  subtractMoney,
  toPesewas,
  type EndpointName,
  type MonthlySpend,
  type Register,
  type Report,
  type ReportName,
  holdsUsername,
} from '@vednan/shared';
import { HttpResponse, type HttpHandler } from 'msw';
import { correctInvoice } from './corrections.ts';
import { addDays } from './random.ts';
import {
  MockApiError,
  addPayment,
  audit,
  createInvoice,
  deleteInvoice,
  deletePayment,
  find,
  invalidState,
  issueStock,
  newId,
  onHand,
  onHandMap,
  planIssue,
  postMovement,
  receiveInvoice,
  restoreInvoice,
  restorePayment,
  transferStock,
  type Ctx,
} from './ops.ts';
import { errorResponse, getDb, inRange, paginate, rememberSession, route } from './route.ts';
import type { MockDb, UserRow } from './store.ts';
import * as V from './views.ts';

const session = (db: MockDb, u: UserRow) => ({
  user: V.userView(u),
  idleExpiresAt: new Date(Date.now() + db.settings.sessionIdleMinutes * 60_000).toISOString(),
  idleMinutes: db.settings.sessionIdleMinutes,
  deviceApproved: db.devices.some((d) => d.userId === u.id && d.approvedAt && !d.revokedAt),
  setupNeeded: [...(u.mustChangeSecret ? (['change_secret'] as const) : []), ...(PASSWORD_ROLES.includes(u.role) && !u.mfaEnabled ? (['mfa'] as const) : [])],
});

const bool = (v?: 'true' | 'false') => (v === undefined ? undefined : v === 'true');
const pin = () => String(Math.floor(100000 + Math.random() * 900000));
/** The password typed for someone else, checked as the real system does. */
function typedPassword(password: string | undefined, username: string) {
  if (!password) throw new MockApiError('VALIDATION_FAILED', 400, 'Type a password for them', { password: ['Type a password'] });
  if (holdsUsername(password, username)) throw new MockApiError('VALIDATION_FAILED', 400, 'Do not use their username in the password', { password: ['Contains their username'] });
  return password;
}
const requireDraftCount = (status: string) => {
  if (status !== 'draft') throw invalidState('Only draft counts can be changed');
};

function monthlySpend(db: MockDb, months: number): MonthlySpend[] {
  const out: MonthlySpend[] = [];
  const [y, m] = db.today.split('-').map(Number) as [number, number];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const month = d.toISOString().slice(0, 7);
    const sum = (reg: string) =>
      addMoney('0', ...db.invoices.filter((inv) => inv.status !== 'voided' && inv.register === reg && inv.invoiceDate.startsWith(month)).map((inv) => inv.total));
    const medication = sum('medication');
    const general = sum('general');
    const service = sum('service');
    out.push({ month, medication, general, service, total: addMoney(medication, general, service) });
  }
  return out;
}

/** Totals row: sum every money and number column the report did not total itself. */
function buildReport(db: MockDb, name: ReportName, from?: string, to?: string, supplierId?: string): Report {
  const r = buildReportRows(db, name, from, to, supplierId);
  if (!r.totals) return r;
  const totals = { ...r.totals };
  for (const c of r.columns) {
    if (c.key in totals) continue;
    if (c.type === 'money') totals[c.key] = addMoney('0', ...r.rows.map((row) => String(row[c.key] ?? '0')));
    if (c.type === 'number') totals[c.key] = r.rows.reduce((n, row) => n + Number(row[c.key] ?? 0), 0);
  }
  return { ...r, totals };
}

function buildReportRows(db: MockDb, name: ReportName, from?: string, to?: string, supplierId?: string): Report {
  const base = { name, from: from ?? null, to: to ?? null, generatedAt: new Date().toISOString() };
  const invs = db.invoices.filter((i) => i.status !== 'voided' && inRange(i.invoiceDate, from, to) && (!supplierId || i.supplierId === supplierId));
  switch (name) {
    case 'monthly-spend': {
      const months = [...new Set(invs.map((i) => i.invoiceDate.slice(0, 7)))].sort();
      const rows = months.map((month) => {
        const sum = (reg: string) => addMoney('0', ...invs.filter((i) => i.register === reg && i.invoiceDate.startsWith(month)).map((i) => i.total));
        const r = { month, medication: sum('medication'), general: sum('general'), service: sum('service') };
        return { ...r, total: addMoney(r.medication, r.general, r.service) };
      });
      return {
        ...base,
        title: 'Monthly expenditure',
        columns: [
          { key: 'month', label: 'Month', type: 'text' },
          { key: 'medication', label: 'Medication', type: 'money' },
          { key: 'general', label: 'General', type: 'money' },
          { key: 'service', label: 'Services', type: 'money' },
          { key: 'total', label: 'Total', type: 'money' },
        ],
        rows,
        totals: { month: 'Total', total: addMoney('0', ...rows.map((r) => r.total)) },
      };
    }
    case 'supplier-summary': {
      const rows = db.suppliers
        .map((s) => {
          const mine = invs.filter((i) => i.supplierId === s.id);
          const invoiced = addMoney('0', ...mine.map((i) => i.total));
          const paid = addMoney('0', ...mine.map((i) => V.invoiceView(db, i).amountPaid));
          return { supplier: s.name, kind: s.kind, invoices: mine.length, invoiced, paid, balance: subtractMoney(invoiced, paid) };
        })
        .filter((r) => r.invoices > 0);
      return {
        ...base,
        title: 'Supplier summary',
        columns: [
          { key: 'supplier', label: 'Supplier', type: 'text' },
          { key: 'kind', label: 'Type', type: 'text' },
          { key: 'invoices', label: 'Invoices', type: 'number' },
          { key: 'invoiced', label: 'Invoiced', type: 'money' },
          { key: 'paid', label: 'Paid', type: 'money' },
          { key: 'balance', label: 'Balance', type: 'money' },
        ],
        rows,
        totals: { supplier: 'Total', balance: addMoney('0', ...rows.map((r) => r.balance)) },
      };
    }
    case 'payment-summary': {
      const pays = db.payments.filter((p) => p.status !== 'voided' && inRange(p.paidOn, from, to));
      const methods = [...new Set(pays.map((p) => p.method))];
      const rows = methods.map((method) => {
        const mine = pays.filter((p) => p.method === method);
        return {
          method,
          count: mine.length,
          cleared: addMoney('0', ...mine.filter((p) => p.status === 'cleared').map((p) => p.amount)),
          pending: addMoney('0', ...mine.filter((p) => p.status === 'pending').map((p) => p.amount)),
        };
      });
      return {
        ...base,
        title: 'Payment summary',
        columns: [
          { key: 'method', label: 'Method', type: 'text' },
          { key: 'count', label: 'Payments', type: 'number' },
          { key: 'cleared', label: 'Cleared', type: 'money' },
          { key: 'pending', label: 'Pending', type: 'money' },
        ],
        rows,
        totals: null,
      };
    }
    case 'stock-valuation': {
      const levels = onHandMap(db);
      const rows = db.products
        .map((p) => V.productView(db, p.id, levels))
        .map((p) => ({ product: p.name, strength: p.strength ?? '', category: p.categoryName, onHand: p.onHand, value: p.stockValue }));
      return {
        ...base,
        title: 'Stock valuation',
        columns: [
          { key: 'product', label: 'Product', type: 'text' },
          { key: 'strength', label: 'Strength', type: 'text' },
          { key: 'category', label: 'Category', type: 'text' },
          { key: 'onHand', label: 'On hand', type: 'number' },
          { key: 'value', label: 'Value', type: 'money' },
        ],
        rows,
        totals: { product: 'Total', value: addMoney('0', ...rows.map((r) => r.value)) },
      };
    }
    case 'expiry-losses': {
      const rows = V.expiring(db, 0, true).map((e) => ({ product: e.productName, batch: e.batchNo, expired: e.expiryDate, qty: e.onHand, value: e.value }));
      return {
        ...base,
        title: 'Expired stock',
        columns: [
          { key: 'product', label: 'Product', type: 'text' },
          { key: 'batch', label: 'Batch', type: 'text' },
          { key: 'expired', label: 'Expired on', type: 'date' },
          { key: 'qty', label: 'Quantity', type: 'number' },
          { key: 'value', label: 'Value', type: 'money' },
        ],
        rows,
        totals: { product: 'Total', value: addMoney('0', ...rows.map((r) => r.value)) },
      };
    }
    case 'movement-history': {
      const rows = db.movements
        .filter((m) => inRange(m.movedAt, from, to))
        .slice(-500)
        .reverse()
        .map((m) => V.movementView(db, m))
        .map((m) => ({ date: m.movedAt.slice(0, 10), product: m.productName, batch: m.batchNo, location: m.locationName, type: m.type, qty: m.qty, by: m.createdByName }));
      return {
        ...base,
        title: 'Movement history',
        columns: [
          { key: 'date', label: 'Date', type: 'date' },
          { key: 'product', label: 'Product', type: 'text' },
          { key: 'batch', label: 'Batch', type: 'text' },
          { key: 'location', label: 'Location', type: 'text' },
          { key: 'type', label: 'Type', type: 'text' },
          { key: 'qty', label: 'Qty', type: 'number' },
          { key: 'by', label: 'By', type: 'text' },
        ],
        rows,
        totals: null,
      };
    }
  }
}

export const handlers = {
  /* ---------- Auth ---------- */
  login: route('login', ({ db, body, ctx }) => {
    const u = db.users.find((x) => x.username === body.username);
    if (!u) return errorResponse('INVALID_CREDENTIALS', 401, 'Wrong username or secret');
    if (!u.isActive) return errorResponse('ACCOUNT_DISABLED', 403, 'Your access has been removed. Ask an administrator.');
    if (u.lockedUntil && u.lockedUntil > ctx.now)
      return errorResponse('ACCOUNT_LOCKED', 423, 'Too many attempts. Try again in 15 minutes');
    const ok = body.method === 'pin' ? u.pin === body.pin : u.password === body.password;
    if (!ok) {
      u.failedAttempts += 1;
      if (u.failedAttempts >= 5) {
        u.lockedUntil = new Date(Date.now() + 15 * 60_000).toISOString();
        u.failedAttempts = 0;
        audit({ ...ctx, userId: u.id }, 'lockout', 'user', u.id, null, null);
      }
      audit({ ...ctx, userId: u.id }, 'sign_in_failed', 'session', null, null, null);
      return errorResponse('INVALID_CREDENTIALS', 401, 'Wrong username or secret');
    }
    if (body.method === 'pin' && PASSWORD_ROLES.includes(u.role))
      return errorResponse('INVALID_CREDENTIALS', 401, 'This account signs in with a password');
    if (body.method === 'password' && u.mfaEnabled && !body.totp && !body.recoveryCode)
      return errorResponse('MFA_REQUIRED', 401, 'Enter the code from your authenticator app');
    u.failedAttempts = 0;
    u.lastLoginAt = ctx.now;
    db.sessionUserId = u.id;
    rememberSession(u.username);
    audit({ ...ctx, userId: u.id }, 'sign_in', 'session', null, null, null);
    return session(db, u);
  }),
  logout: route('logout', ({ db, ctx }) => {
    audit(ctx, 'sign_out', 'session', null, null, null);
    db.sessionUserId = null;
    rememberSession(null);
    return { ok: true as const };
  }),
  me: route('me', ({ db, user }) => session(db, user!)),
  changePin: route('changePin', ({ user, body, ctx }) => {
    if (user!.pin !== body.currentPin) throw new MockApiError('INVALID_CREDENTIALS', 400, 'Current PIN is wrong', { currentPin: ['Wrong PIN'] });
    user!.pin = body.newPin;
    user!.mustChangeSecret = false;
    audit(ctx, 'update', 'user', user!.id, null, { pinChanged: true });
    return { ok: true as const };
  }),
  startMfaSetup: route('startMfaSetup', ({ user }) => {
    if (!PASSWORD_ROLES.includes(user!.role)) throw invalidState('Only Admin and Manager accounts use an authenticator app');
    // Demo only: a fixed secret; any 6-digit code confirms it.
    const secret = 'JBSWY3DPEHPK3PXP';
    return { secret, otpauthUrl: `otpauth://totp/Vednan:${user!.username}?secret=${secret}&issuer=Vednan` };
  }),
  confirmMfaSetup: route('confirmMfaSetup', ({ user, ctx }) => {
    user!.mfaEnabled = true;
    audit(ctx, 'update', 'user', user!.id, null, { mfaEnabled: true });
    const code = () => Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X');
    return { recoveryCodes: Array.from({ length: 10 }, () => `${code()}-${code()}`) };
  }),
  changePassword: route('changePassword', ({ user, body, ctx }) => {
    if (user!.password !== body.currentPassword)
      throw new MockApiError('INVALID_CREDENTIALS', 400, 'Your old password is wrong', { currentPassword: ['This is not your old password'] });
    if (body.newPassword === body.currentPassword) throw new MockApiError('VALIDATION_FAILED', 400, 'Choose a new password', { newPassword: ['Must differ from the old one'] });
    if (holdsUsername(body.newPassword, user!.username)) throw new MockApiError('VALIDATION_FAILED', 400, 'Do not use your username in the password', { newPassword: ['Contains your username'] });
    user!.password = body.newPassword;
    user!.mustChangeSecret = false;
    audit(ctx, 'update', 'user', user!.id, null, { passwordChanged: true });
    return { ok: true as const };
  }),

  /* ---------- Users and devices ---------- */
  listUsers: route('listUsers', ({ db, query }) =>
    paginate(
      db.users.filter((u) => (!query.role || u.role === query.role) && (bool(query.active) === undefined || u.isActive === bool(query.active))).map(V.userView),
      query,
      (u) => `${u.name} ${u.username}`,
      'name',
    ),
  ),
  createUser: route('createUser', ({ db, body, ctx }) => {
    if (db.users.some((u) => u.username === body.username)) throw new MockApiError('CONFLICT', 409, 'Username taken', { username: ['Already in use'] });
    const usesPassword = PASSWORD_ROLES.includes(body.role);
    const secret = usesPassword ? typedPassword(body.password, body.username) : pin();
    const u: UserRow = {
      id: newId(),
      name: body.name,
      username: body.username,
      greetingName: null,
      email: body.email ?? null,
      role: body.role,
      pin: usesPassword ? null : secret,
      password: usesPassword ? secret : null,
      mfaEnabled: false,
      mustChangeSecret: true,
      isActive: true,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      createdAt: ctx.now,
      updatedAt: ctx.now,
      createdBy: ctx.userId,
    };
    db.users.push(u);
    audit(ctx, 'create', 'user', u.id, null, V.userView(u));
    return { user: V.userView(u), temporaryPin: usesPassword ? null : secret };
  }),
  updateUser: route('updateUser', ({ db, params, body, ctx, user }) => {
    const u = find(db.users, params.id, 'User');
    if (body.role && body.role !== 'admin' && u.role === 'admin' && db.users.filter((x) => x.role === 'admin' && x.isActive).length === 1)
      throw invalidState('Keep at least one active administrator');
    if (body.role && u.id === user!.id && body.role !== u.role) throw invalidState('You cannot change your own role');
    const before = V.userView(u);
    Object.assign(u, body, { updatedAt: ctx.now });
    audit(ctx, body.role && body.role !== before.role ? 'role_change' : 'update', 'user', u.id, before, V.userView(u));
    return V.userView(u);
  }),
  disableUser: route('disableUser', ({ db, params, body, ctx, user }) => {
    const u = find(db.users, params.id, 'User');
    if (u.id === user!.id) throw invalidState('You cannot remove your own access');
    if (!u.isActive) throw invalidState('Their access was already removed');
    if (u.role === 'admin' && db.users.filter((x) => x.role === 'admin' && x.isActive).length === 1) throw invalidState('This is the last administrator, so their access cannot be removed');
    u.isActive = false;
    u.updatedAt = ctx.now;
    audit(ctx, 'disable', 'user', u.id, { isActive: true }, { isActive: false, reason: body.reason });
    return V.userView(u);
  }),
  enableUser: route('enableUser', ({ db, params, ctx }) => {
    const u = find(db.users, params.id, 'User');
    u.isActive = true;
    u.updatedAt = ctx.now;
    audit(ctx, 'enable', 'user', u.id, { isActive: false }, { isActive: true });
    return V.userView(u);
  }),
  resetUserSecret: route('resetUserSecret', ({ db, params, body, ctx, user }) => {
    const u = find(db.users, params.id, 'User');
    if (u.id === user!.id) throw new MockApiError('FORBIDDEN', 403, 'Change your own password from your account menu');
    const usesPassword = PASSWORD_ROLES.includes(u.role);
    const secret = usesPassword ? typedPassword(body.password, u.username) : pin();
    const newPhone = usesPassword && body.newPhone === true;
    Object.assign(u, usesPassword ? { password: secret, ...(newPhone ? { mfaEnabled: false } : {}) } : { pin: secret }, { mustChangeSecret: true, lockedUntil: null, failedAttempts: 0 });
    audit(ctx, 'reset_pin', 'user', u.id, null, { method: usesPassword ? 'password' : 'pin', ...(newPhone ? { mfaReset: true } : {}) });
    return { temporaryPin: usesPassword ? null : secret };
  }),
  listDevices: route('listDevices', ({ db, query }) => paginate(db.devices.map((d) => V.deviceView(db, d)), query, (d) => `${d.name} ${d.userName}`, '-createdAt')),
  approveDevice: route('approveDevice', ({ db, params, ctx }) => {
    const d = find(db.devices, params.id, 'Device');
    Object.assign(d, { approvedBy: ctx.userId, approvedAt: ctx.now, revokedAt: null });
    audit(ctx, 'approve', 'device', d.id, null, null);
    return V.deviceView(db, d);
  }),
  revokeDevice: route('revokeDevice', ({ db, params, ctx }) => {
    const d = find(db.devices, params.id, 'Device');
    d.revokedAt = ctx.now;
    audit(ctx, 'update', 'device', d.id, null, { revoked: true });
    return V.deviceView(db, d);
  }),

  /* ---------- Products ---------- */
  listProducts: route('listProducts', ({ db, query }) => {
    const levels = onHandMap(db);
    const rows = db.products
      .filter((p) => (!query.categoryId || p.categoryId === query.categoryId) && (bool(query.active) === undefined || p.isActive === bool(query.active)))
      .filter((p) => !query.locationId || V.keptAt(db, p.id, query.locationId, levels))
      .map((p) => V.productView(db, p.id, levels, query.locationId))
      .filter((p) => !query.stockStatus || p.stockStatus === query.stockStatus);
    return paginate(rows, query, (p) => `${p.name} ${p.genericName ?? ''} ${p.strength ?? ''} ${p.barcode ?? ''}`, 'name');
  }),
  createProduct: route('createProduct', ({ db, body, ctx }) => {
    find(db.categories, body.categoryId, 'Category');
    if (db.products.some((p) => p.name.toLowerCase() === body.name.toLowerCase() && (p.strength ?? '') === (body.strength ?? '') && p.form === body.form))
      throw new MockApiError('CONFLICT', 409, 'This product already exists', { name: ['Already in the catalogue'] });
    const p = {
      id: newId(),
      ...body,
      genericName: body.genericName ?? null,
      brand: body.brand ?? null,
      strength: body.strength ?? null,
      barcode: body.barcode ?? null,
      storageNotes: body.storageNotes ?? null,
      isActive: true,
      createdAt: ctx.now,
      updatedAt: ctx.now,
      createdBy: ctx.userId,
    };
    db.products.push(p);
    audit(ctx, 'create', 'product', p.id, null, p);
    return p;
  }),
  getProduct: route('getProduct', ({ db, params }) => V.productView(db, params.id)),
  updateProduct: route('updateProduct', ({ db, params, body, ctx }) => {
    const p = find(db.products, params.id, 'Product');
    const before = { ...p };
    Object.assign(p, body, { updatedAt: ctx.now });
    audit(ctx, 'update', 'product', p.id, before, { ...p });
    return p;
  }),
  listProductBatches: route('listProductBatches', ({ db, params, query }) => {
    find(db.products, params.id, 'Product');
    const levels = onHandMap(db);
    return db.batches
      .filter((b) => b.productId === params.id)
      .map((b) => V.batchView(db, b.id, levels))
      .filter((b) => query.includeEmpty === 'true' || b.onHand > 0)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }),
  listProductMovements: route('listProductMovements', ({ db, params, query }) => {
    find(db.products, params.id, 'Product');
    const rows = db.movements
      .filter((m) => m.productId === params.id && (!query.type || m.type === query.type) && (!query.locationId || m.locationId === query.locationId) && (!query.batchId || m.batchId === query.batchId) && inRange(m.movedAt, query.from, query.to))
      .map((m) => V.movementView(db, m));
    return paginate(rows, query, (m) => `${m.batchNo} ${m.reason ?? ''}`, '-movedAt');
  }),

  listProductPlaces: route('listProductPlaces', ({ db, params }) => {
    find(db.products, params.id, 'Product');
    return V.productPlaces(db, params.id);
  }),
  updateProductPlace: route('updateProductPlace', ({ db, params, body, ctx }) => {
    find(db.products, params.id, 'Product');
    find(db.locations, params.locationId, 'Location');
    const key = { productId: params.id, locationId: params.locationId };
    const before = db.minimums.find((m) => m.productId === params.id && m.locationId === params.locationId)?.minLevel ?? null;
    db.minimums = db.minimums.filter((m) => m.productId !== params.id || m.locationId !== params.locationId);
    if (body.minLevel !== null) db.minimums.push({ ...key, minLevel: body.minLevel });
    if (before !== body.minLevel) audit(ctx, 'update', 'product', params.id, { locationId: params.locationId, minLevel: before }, { locationId: params.locationId, minLevel: body.minLevel });
    return V.productPlaces(db, params.id);
  }),

  /* ---------- Suppliers ---------- */
  listSuppliers: route('listSuppliers', ({ db, query }) => {
    const rows = db.suppliers
      .filter((s) => (!query.kind || s.kind === query.kind) && (bool(query.active) === undefined || s.isActive === bool(query.active)))
      .map((s) => V.supplierView(db, s.id))
      .filter((s) => query.withBalance !== 'true' || toPesewas(s.balance) > 0);
    return paginate(rows, query, (s) => `${s.name} ${s.phone ?? ''} ${s.contactPerson ?? ''}`, 'name');
  }),
  createSupplier: route('createSupplier', ({ db, body, ctx }) => {
    if (db.suppliers.some((s) => s.name.toLowerCase() === body.name.toLowerCase() && s.kind === body.kind))
      throw new MockApiError('CONFLICT', 409, 'A supplier with this name already exists', { name: ['Already exists'] });
    const s = {
      id: newId(),
      name: body.name,
      kind: body.kind,
      phone: body.phone ?? null,
      email: body.email ?? null,
      address: body.address ?? null,
      tin: body.tin ?? null,
      contactPerson: body.contactPerson ?? null,
      notes: body.notes ?? null,
      isActive: true,
      createdAt: ctx.now,
      updatedAt: ctx.now,
      createdBy: ctx.userId,
    };
    db.suppliers.push(s);
    audit(ctx, 'create', 'supplier', s.id, null, s);
    return s;
  }),
  getSupplier: route('getSupplier', ({ db, params }) => V.supplierView(db, params.id)),
  updateSupplier: route('updateSupplier', ({ db, params, body, ctx }) => {
    const s = find(db.suppliers, params.id, 'Supplier');
    const before = { ...s };
    Object.assign(s, body, { updatedAt: ctx.now });
    audit(ctx, 'update', 'supplier', s.id, before, { ...s });
    return s;
  }),
  supplierStatement: route('supplierStatement', ({ db, params, query }) => {
    const supplier = find(db.suppliers, params.id, 'Supplier');
    const invs = db.invoices.filter((i) => i.supplierId === supplier.id && i.status !== 'voided');
    const events = [
      ...invs.map((i) => ({ date: i.invoiceDate, kind: 'invoice' as const, refId: i.id, reference: i.invoiceNo ?? '—', description: V.invoiceListView(db, i).summary, debit: i.total, credit: '0.00' })),
      ...db.payments
        .filter((p) => invs.some((i) => i.id === p.invoiceId) && (p.status === 'pending' || p.status === 'cleared'))
        .map((p) => ({ date: p.paidOn, kind: 'payment' as const, refId: p.id, reference: p.chequeNo ?? p.momoRef ?? p.transferRef ?? V.methodLabel(p.method), description: `${V.methodLabel(p.method)} payment${p.status === 'pending' ? ' (pending)' : ''}`, debit: '0.00', credit: p.amount })),
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'invoice' ? -1 : 1));
    let balance = '0.00';
    let opening = '0.00';
    const entries = [];
    for (const e of events) {
      balance = subtractMoney(addMoney(balance, e.debit), e.credit);
      if (query.from && e.date < query.from) {
        opening = balance;
        continue;
      }
      if (query.to && e.date > query.to) continue;
      entries.push({ ...e, balance });
    }
    return { supplier, from: query.from ?? null, to: query.to ?? null, openingBalance: opening, entries, closingBalance: entries.at(-1)?.balance ?? opening };
  }),

  /* ---------- Invoices ---------- */
  listInvoices: route('listInvoices', ({ db, query }) => {
    const rows = db.invoices
      .filter(
        (i) =>
          (!query.register || i.register === query.register) &&
          (query.status ? i.status === query.status : i.status !== 'voided') &&
          (!query.supplierId || i.supplierId === query.supplierId) &&
          (!query.method || db.payments.some((p) => p.invoiceId === i.id && p.method === query.method)) &&
          inRange(i.invoiceDate, query.from, query.to),
      )
      .map((i) => V.invoiceListView(db, i))
      .filter((i) => (!query.paymentState || i.paymentState === query.paymentState) && (!query.owing || toPesewas(i.balance) > 0));
    return paginate(rows, query, (i) => [i.invoiceNo, i.supplierName, i.summary, i.notes, i.enteredByName, ...i.payments.flatMap((p) => [V.methodLabel(p.method), p.bankName, p.chequeNo, p.momoRef, p.transferRef])].join(' '), '-invoiceDate');
  }),
  createInvoice: route('createInvoice', ({ db, body, ctx, user }) => {
    if (!canRecordRegister(user!.role, body.register)) return errorResponse('FORBIDDEN', 403, 'Your role cannot record this register');
    if (body.register === 'medication' && !body.lumpSum && !can(user!.role, 'invoices.receive')) return errorResponse('FORBIDDEN', 403, 'Your role records medication as an amount only; receiving it into stock is for the storekeeper');
    if (body.payments.length && !can(user!.role, 'payments.record')) return errorResponse('FORBIDDEN', 403, 'Your role cannot record payments');
    if (body.payments.some((p) => p.method === 'cheque' && p.clearedOn) && !can(user!.role, 'cheques.clear')) return errorResponse('FORBIDDEN', 403, 'Your role cannot mark a cheque as cleared');
    const inv = createInvoice(ctx, body);
    return V.invoiceDetail(db, inv.id);
  }),
  getInvoice: route('getInvoice', ({ db, params }) => V.invoiceDetail(db, params.id)),
  updateInvoice: route('updateInvoice', ({ db, params, body, ctx, user }) => {
    if (!canRecordRegister(user!.role, find(db.invoices, params.id, 'Invoice').register)) return errorResponse('FORBIDDEN', 403, 'Your role cannot record this register');
    correctInvoice(ctx, user!.role, params.id, body);
    return V.invoiceDetail(db, params.id);
  }),
  receiveInvoice: route('receiveInvoice', ({ db, params, body, ctx }) => {
    receiveInvoice(ctx, params.id, body.locationId);
    return V.invoiceDetail(db, params.id);
  }),
  deleteInvoice: route('deleteInvoice', ({ db, params, body, ctx }) => {
    deleteInvoice(ctx, params.id, body.reason);
    return V.invoiceDetail(db, params.id);
  }),
  restoreInvoice: route('restoreInvoice', ({ db, params, ctx }) => {
    restoreInvoice(ctx, params.id);
    return V.invoiceDetail(db, params.id);
  }),

  /* ---------- Payments ---------- */
  listPayments: route('listPayments', ({ db, query }) => {
    const rows = db.payments
      .map((p) => V.paymentView(db, p))
      .filter(
        (p) =>
          (!query.method || p.method === query.method) &&
          (query.status ? p.status === query.status : p.status !== 'voided') &&
          (!query.register || p.register === query.register) &&
          (!query.supplierId || p.supplierId === query.supplierId) &&
          (!query.bankId || p.bankId === query.bankId) &&
          inRange(p.paidOn, query.from, query.to),
      );
    return paginate(rows, query, (p) => `${p.supplierName ?? ''} ${p.chequeNo ?? ''} ${p.momoRef ?? ''} ${p.bankName ?? ''} ${p.invoiceNo ?? ''}`, '-paidOn');
  }),
  createPayment: route('createPayment', ({ db, body, ctx, user }) => {
    const { invoiceId, ...payment } = body;
    if (payment.method === 'cheque' && payment.clearedOn && !can(user!.role, 'cheques.clear')) return errorResponse('FORBIDDEN', 403, 'Your role cannot mark a cheque as cleared');
    return V.paymentView(db, addPayment(ctx, invoiceId, payment));
  }),
  clearCheque: route('clearCheque', ({ db, params, body, ctx }) => {
    const p = find(db.payments, params.id, 'Payment');
    if (p.method !== 'cheque' || p.status !== 'pending') throw invalidState('Only pending cheques can be cleared');
    if (body.clearedOn < p.paidOn) throw new MockApiError('VALIDATION_FAILED', 400, 'Cleared date is before the cheque was paid', { clearedOn: ['Too early'] });
    if (p.chequeDate && body.clearedOn < p.chequeDate) throw new MockApiError('VALIDATION_FAILED', 400, `This cheque is dated ${p.chequeDate}, so it cannot clear before then`, { clearedOn: ['Too early'] });
    const before = { ...p };
    Object.assign(p, { status: 'cleared', clearedOn: body.clearedOn, updatedAt: ctx.now });
    audit(ctx, 'clear_cheque', 'payment', p.id, before, { ...p });
    return V.paymentView(db, p);
  }),
  bounceCheque: route('bounceCheque', ({ db, params, body, ctx }) => {
    const p = find(db.payments, params.id, 'Payment');
    if (p.method !== 'cheque' || p.status !== 'pending') throw invalidState('Only pending cheques can bounce');
    const before = { ...p };
    Object.assign(p, { status: 'bounced', voidReason: body.reason, updatedAt: ctx.now });
    audit(ctx, 'update', 'payment', p.id, before, { ...p });
    return V.paymentView(db, p);
  }),
  deletePayment: route('deletePayment', ({ db, params, body, ctx }) => V.paymentView(db, deletePayment(ctx, params.id, body.reason))),
  restorePayment: route('restorePayment', ({ db, params, ctx }) => V.paymentView(db, restorePayment(ctx, params.id))),
  listCheques: route('listCheques', ({ db, query }) => {
    const rows = db.payments
      .filter((p) => p.method === 'cheque' && (query.status === 'all' ? p.status !== 'voided' : p.status === query.status) && (!query.bankId || p.bankId === query.bankId) && inRange(p.paidOn, query.from, query.to))
      .map((p) => V.paymentView(db, p));
    return paginate(rows, query, (p) => `${p.chequeNo ?? ''} ${p.supplierName ?? ''} ${p.bankName ?? ''}`, '-paidOn');
  }),

  /* ---------- Stock ---------- */
  listStock: route('listStock', ({ db, query }) => {
    const rows = V.stockLevels(db).filter(
      (s) =>
        (!query.productId || s.productId === query.productId) &&
        (!query.locationId || s.locationId === query.locationId) &&
        (!query.categoryId || db.products.find((p) => p.id === s.productId)?.categoryId === query.categoryId) &&
        (!query.expiryStatus || s.expiryStatus === query.expiryStatus),
    );
    return paginate(rows, query, (s) => `${s.productName} ${s.batchNo}`);
  }),
  listMovements: route('listMovements', ({ db, query }) => {
    const rows = db.movements
      .filter((m) => (!query.type || m.type === query.type) && (!query.locationId || m.locationId === query.locationId) && (!query.batchId || m.batchId === query.batchId) && inRange(m.movedAt, query.from, query.to))
      .map((m) => V.movementView(db, m));
    return paginate(rows, query, (m) => `${m.productName} ${m.batchNo}`, '-movedAt');
  }),
  previewIssue: route('previewIssue', ({ db, body }) => ({
    lines: planIssue(db, body.locationId, body.lines).map((p) => {
      const soon = p.allocations.find((a) => expiryStatus(a.batch.expiryDate, db.today) === 'within_30');
      return {
        productId: p.product.id,
        productName: p.product.name,
        requested: p.line.qty,
        available: p.available,
        allocations: p.allocations.map((a) => ({ batchId: a.batch.id, batchNo: a.batch.batchNo, expiryDate: a.batch.expiryDate, expiryStatus: expiryStatus(a.batch.expiryDate, db.today), qty: a.qty })),
        ok: p.shortBy === 0,
        warning: p.skippedExpired > 0 ? `${p.skippedExpired} expired units were skipped` : soon ? `Batch ${soon.batch.batchNo} expires within 30 days` : null,
      };
    }),
  })),
  listIssues: route('listIssues', ({ db, query }) =>
    paginate(
      db.issues.filter((i) => (!query.locationId || i.locationId === query.locationId) && inRange(i.issuedAt, query.from, query.to)).map((i) => V.issueView(db, i)),
      query,
      (i) => `${i.issuedTo} ${i.purpose ?? ''}`,
      '-issuedAt',
    ),
  ),
  createIssue: route('createIssue', ({ db, body, ctx }) => V.issueView(db, issueStock(ctx, body))),
  listTransfers: route('listTransfers', ({ db, query }) =>
    paginate(
      db.transfers.filter((t) => (!query.locationId || t.fromLocationId === query.locationId || t.toLocationId === query.locationId) && inRange(t.createdAt, query.from, query.to)).map((t) => V.transferView(db, t)),
      query,
      (t) => t.notes ?? '',
      '-createdAt',
    ),
  ),
  createTransfer: route('createTransfer', ({ db, body, ctx }) => V.transferView(db, transferStock(ctx, body))),
  listAdjustments: route('listAdjustments', ({ db, query }) =>
    paginate(db.adjustments.filter((a) => !query.status || a.status === query.status).map((a) => V.adjustmentView(db, a)), query, (a) => `${a.productName} ${a.reason}`, '-createdAt'),
  ),
  createAdjustment: route('createAdjustment', ({ db, body, ctx }) => {
    find(db.batches, body.batchId, 'Batch');
    find(db.locations, body.locationId, 'Location');
    if (body.qtyChange < 0 && onHand(db, body.batchId, body.locationId) + body.qtyChange < 0)
      throw new MockApiError('INSUFFICIENT_STOCK', 409, 'Not enough of this batch at that location');
    const a = { id: newId(), ...body, status: 'pending' as const, decidedBy: null, decidedAt: null, decisionNote: null, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
    db.adjustments.push(a);
    audit(ctx, 'create', 'adjustment', a.id, null, a);
    return V.adjustmentView(db, a);
  }),
  approveAdjustment: route('approveAdjustment', ({ db, params, body, ctx }) => {
    const a = find(db.adjustments, params.id, 'Adjustment');
    if (a.status !== 'pending') throw invalidState(`Already ${a.status}`);
    if (a.createdBy === ctx.userId) return errorResponse('FORBIDDEN', 403, 'Someone else must approve your own request');
    postMovement(ctx, { batchId: a.batchId, locationId: a.locationId, qty: a.qtyChange, type: a.type, refType: 'adjustment', refId: a.id, reason: a.reason });
    Object.assign(a, { status: 'approved', decidedBy: ctx.userId, decidedAt: ctx.now, decisionNote: body.note ?? null, updatedAt: ctx.now });
    audit(ctx, 'approve', 'adjustment', a.id, null, { ...a });
    return V.adjustmentView(db, a);
  }),
  rejectAdjustment: route('rejectAdjustment', ({ db, params, body, ctx }) => {
    const a = find(db.adjustments, params.id, 'Adjustment');
    if (a.status !== 'pending') throw invalidState(`Already ${a.status}`);
    Object.assign(a, { status: 'rejected', decidedBy: ctx.userId, decidedAt: ctx.now, decisionNote: body.note ?? null, updatedAt: ctx.now });
    audit(ctx, 'reject', 'adjustment', a.id, null, { ...a });
    return V.adjustmentView(db, a);
  }),

  /* ---------- Counts ---------- */
  listCounts: route('listCounts', ({ db, query }) =>
    paginate(
      db.counts
        .filter((c) => (!query.status || c.status === query.status) && (!query.locationId || c.locationId === query.locationId))
        .map((c) => {
          const { lines: _lines, ...rest } = V.countView(db, c);
          return rest;
        }),
      query,
      (c) => `${c.locationName} ${c.notes ?? ''}`,
      '-createdAt',
    ),
  ),
  createCount: route('createCount', ({ db, body, ctx }) => {
    find(db.locations, body.locationId, 'Location');
    const levels = onHandMap(db);
    const lines = db.batches
      .filter((b) => !body.categoryId || db.products.find((p) => p.id === b.productId)?.categoryId === body.categoryId)
      .map((b) => ({ id: newId(), batchId: b.id, expected: levels.get(`${b.id}|${body.locationId}`) ?? 0, counted: null }))
      .filter((l) => l.expected > 0);
    const c = { id: newId(), locationId: body.locationId, status: 'draft' as const, notes: body.notes ?? null, countedAt: null, submittedBy: null, approvedBy: null, approvedAt: null, lines, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
    db.counts.push(c);
    audit(ctx, 'create', 'count', c.id, null, { locationId: c.locationId, lines: lines.length });
    return V.countView(db, c);
  }),
  getCount: route('getCount', ({ db, params }) => V.countView(db, find(db.counts, params.id, 'Count'))),
  updateCountLines: route('updateCountLines', ({ db, params, body, ctx }) => {
    const c = find(db.counts, params.id, 'Count');
    requireDraftCount(c.status);
    for (const l of body.lines) find(c.lines, l.lineId, 'Count line').counted = l.counted;
    c.updatedAt = ctx.now;
    return V.countView(db, c);
  }),
  submitCount: route('submitCount', ({ db, params, ctx }) => {
    const c = find(db.counts, params.id, 'Count');
    requireDraftCount(c.status);
    if (c.lines.some((l) => l.counted === null)) throw invalidState('Count every line before submitting');
    Object.assign(c, { status: 'submitted', countedAt: ctx.now, submittedBy: ctx.userId, updatedAt: ctx.now });
    audit(ctx, 'update', 'count', c.id, null, { status: 'submitted' });
    return V.countView(db, c);
  }),
  approveCount: route('approveCount', ({ db, params, body, ctx }) => {
    const c = find(db.counts, params.id, 'Count');
    if (c.status !== 'submitted') throw invalidState('Only submitted counts can be approved');
    if (c.submittedBy === ctx.userId) return errorResponse('FORBIDDEN', 403, 'Someone else must approve your own count');
    for (const l of c.lines) {
      // Compare with stock now, so movements since the snapshot are not double counted.
      const diff = (l.counted ?? 0) - l.expected;
      if (diff !== 0) postMovement(ctx, { batchId: l.batchId, locationId: c.locationId, qty: diff, type: 'adjust', refType: 'count', refId: c.id, reason: body.note ?? 'Stock count' });
    }
    Object.assign(c, { status: 'approved', approvedBy: ctx.userId, approvedAt: ctx.now, updatedAt: ctx.now });
    audit(ctx, 'approve', 'count', c.id, null, { status: 'approved' });
    return V.countView(db, c);
  }),
  rejectCount: route('rejectCount', ({ db, params, body, ctx }) => {
    const c = find(db.counts, params.id, 'Count');
    if (c.status !== 'submitted') throw invalidState('Only submitted counts can be sent back');
    Object.assign(c, { status: 'draft', notes: body.note ?? c.notes, updatedAt: ctx.now });
    audit(ctx, 'reject', 'count', c.id, null, { note: body.note ?? null });
    return V.countView(db, c);
  }),

  /* ---------- Alerts, dashboard, reports, audit ---------- */
  lowStockAlerts: route('lowStockAlerts', ({ db }) => V.lowStock(db)),
  placeStockAlerts: route('placeStockAlerts', ({ db }) => V.placeAlerts(db)),
  expiringAlerts: route('expiringAlerts', ({ db, query }) => V.expiring(db, query.days, query.includeExpired === 'true')),
  // The demo has no server to send anything, so its bell leaves this out (lib/phone-alerts.ts).
  phoneAlerts: route('phoneAlerts', () => ({ publicKey: 'A'.repeat(87), on: false })),
  turnOnPhoneAlerts: route('turnOnPhoneAlerts', () => ({ ok: true })),
  turnOffPhoneAlerts: route('turnOffPhoneAlerts', () => ({ ok: true })),
  testPhoneAlerts: route('testPhoneAlerts', () => ({ ok: true })),
  dashboardSummary: route('dashboardSummary', ({ db }) => {
    const levels = onHandMap(db);
    const products = db.products.filter((p) => p.isActive).map((p) => V.productView(db, p.id, levels));
    const pending = db.payments.filter((p) => p.method === 'cheque' && p.status === 'pending');
    const live = db.invoices.filter((i) => i.status !== 'voided');
    const first = live.map((i) => i.invoiceDate.slice(0, 7)).sort()[0] ?? db.today.slice(0, 7);
    const monthNo = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
    const spend = monthlySpend(db, Math.min(120, Math.max(12, monthNo(db.today) - monthNo(first) + 1)));
    const latest = (register: Register, limit: number) =>
      live
        .filter((i) => i.register === register)
        .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
        .map((i) => V.invoiceListView(db, i));
    const expiringSoon = V.expiring(db, 90, true);
    const supplierTotals = db.suppliers
      .map((s) => ({ supplierId: s.id, name: s.name, total: addMoney('0', ...db.invoices.filter((i) => i.supplierId === s.id && i.status !== 'voided' && i.invoiceDate >= addDays(db.today, -365)).map((i) => i.total)) }))
      .sort((a, b) => toPesewas(b.total) - toPesewas(a.total))
      .slice(0, 5);
    return {
      generatedAt: new Date().toISOString(),
      kpis: {
        combinedSpend: addMoney('0', ...live.map((i) => i.total)),
        purchaseCount: live.length,
        stockValue: addMoney('0', ...products.map((p) => p.stockValue)),
        productCount: products.length,
        batchCount: new Set([...levels].filter(([, q]) => q > 0).map(([k]) => k.split('|')[0])).size,
        itemsBelowReorder: products.filter((p) => p.stockStatus === 'low').length,
        itemsOutOfStock: products.filter((p) => p.stockStatus === 'out').length,
        expiringIn30Days: expiringSoon.filter((e) => e.expiryStatus === 'within_30').length,
        expiredWithStock: expiringSoon.filter((e) => e.expiryStatus === 'expired').length,
        pendingCheques: { count: pending.length, amount: addMoney('0', ...pending.map((p) => p.amount)) },
        spendThisMonth: spend.at(-1)?.total ?? '0.00',
        spendLastMonth: spend.at(-2)?.total ?? '0.00',
        outstandingToSuppliers: addMoney('0', ...live.map((i) => V.invoiceView(db, i).balance)),
      },
      spendByMonth: spend,
      topSuppliers: supplierTotals,
      recent: { medication: latest('medication', 8), general: latest('general', 6), service: latest('service', 6) },
    };
  }),
  registerBook: route('registerBook', ({ db, query, ctx }) => {
    const book = buildRegisterBook(
      db.invoices
        .filter((i) => i.status !== 'voided' && inRange(i.invoiceDate, query.from, query.to))
        .map((i) => ({
          ...V.invoiceView(db, i),
          lines: db.invoiceLines.filter((l) => l.invoiceId === i.id).sort((a, b) => a.lineNo - b.lineNo),
          payments: V.paymentBriefs(db, i.id),
        })),
      { from: query.from ?? null, to: query.to ?? null, generatedAt: ctx.now },
    );
    if (query.format === 'json') return book;
    audit(ctx, 'export', 'report', null, null, { name: 'purchase-register', format: query.format, from: query.from ?? null, to: query.to ?? null });
    // As with reports, the demo's file is a CSV; the real API makes the Excel and PDF files.
    const csv = book.sections.flatMap((x) => [x.title, x.columns.map((c) => c.label).join(','), ...x.rows.map((r) => x.columns.map((c) => JSON.stringify(r[c.key] ?? '')).join(',')), '']).join('\n');
    return new HttpResponse(csv, { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="purchase-register.csv"' } });
  }),
  getReport: route('getReport', ({ db, params, query, user, ctx }) => {
    if (!can(user!.role, 'reports.export') && !(STOCK_REPORTS as readonly string[]).includes(params.name))
      return errorResponse('FORBIDDEN', 403, 'Your role can export stock reports only');
    const report = buildReport(db, params.name, query.from, query.to, query.supplierId);
    if (query.format !== 'json') {
      audit(ctx, 'export', 'report', null, null, { name: params.name, format: query.format, from: query.from ?? null, to: query.to ?? null, rows: report.rows.length });
      // The real API returns an .xlsx or .pdf; the demo returns a CSV so the download button works.
      const csv = [report.columns.map((c) => c.label).join(','), ...report.rows.map((r) => report.columns.map((c) => JSON.stringify(r[c.key] ?? '')).join(','))].join('\n');
      return new HttpResponse(csv, { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${params.name}.csv"` } });
    }
    return report;
  }),
  listAudit: route('listAudit', ({ db, query }) =>
    paginate(
      db.audit
        .filter((a) => (!query.userId || a.userId === query.userId) && (!query.entity || a.entity === query.entity) && (!query.action || a.action === query.action) && inRange(a.at, query.from, query.to))
        .map((a) => V.auditView(db, a)),
      query,
      // Search who, what, and the readable values of the record (names, numbers), not ids.
      (a) => [a.userName ?? '', a.entity, a.action, ...Object.values(a.names), ...[a.before, a.after].flatMap((r) => Object.values(r ?? {}).filter((v) => typeof v === 'string' && !/^[0-9a-f-]{36}$/.test(v)))].join(' '),
      '-at',
    ),
  ),

  /* ---------- Settings and reference lists ---------- */
  getSettings: route('getSettings', ({ db }) => db.settings),
  updateSettings: route('updateSettings', ({ db, body, ctx }) => {
    const wrongDate = body.webAddressExpiresOn && expiryDateProblem(body.webAddressExpiresOn, db.today);
    if (wrongDate) throw new MockApiError('VALIDATION_FAILED', 400, wrongDate, { webAddressExpiresOn: [wrongDate] });
    const before = { ...db.settings };
    Object.assign(db.settings, body);
    audit(ctx, 'update', 'settings', null, before, { ...db.settings });
    return db.settings;
  }),
  listBanks: route('listBanks', ({ db }) => db.banks),
  createBank: route('createBank', ({ db, body, ctx }) => {
    if (db.banks.some((b) => b.name.toLowerCase() === body.name.toLowerCase())) throw new MockApiError('CONFLICT', 409, 'Bank already listed');
    const b = { id: newId(), name: body.name, isActive: true, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
    db.banks.push(b);
    audit(ctx, 'create', 'bank', b.id, null, b);
    return b;
  }),
  updateBank: route('updateBank', ({ db, params, body, ctx }) => {
    const b = find(db.banks, params.id, 'Bank');
    const before = { ...b };
    Object.assign(b, body, { updatedAt: ctx.now });
    audit(ctx, 'update', 'bank', b.id, before, { ...b });
    return b;
  }),
  listCategories: route('listCategories', ({ db }) => db.categories),
  createCategory: route('createCategory', ({ db, body, ctx }) => {
    if (db.categories.some((c) => c.name.toLowerCase() === body.name.toLowerCase())) throw new MockApiError('CONFLICT', 409, 'Category already exists');
    const c = { id: newId(), ...body, isActive: true, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
    db.categories.push(c);
    audit(ctx, 'create', 'category', c.id, null, c);
    return c;
  }),
  updateCategory: route('updateCategory', ({ db, params, body, ctx }) => {
    const c = find(db.categories, params.id, 'Category');
    const before = { ...c };
    Object.assign(c, body, { updatedAt: ctx.now });
    audit(ctx, 'update', 'category', c.id, before, { ...c });
    return c;
  }),
  listLocations: route('listLocations', ({ db }) => db.locations),
  createLocation: route('createLocation', ({ db, body, ctx }) => {
    if (db.locations.some((l) => l.name.toLowerCase() === body.name.toLowerCase())) throw new MockApiError('CONFLICT', 409, 'Location already exists');
    const l = { id: newId(), ...body, isActive: true, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
    db.locations.push(l);
    audit(ctx, 'create', 'location', l.id, null, l);
    return l;
  }),
  updateLocation: route('updateLocation', ({ db, params, body, ctx }) => {
    const l = find(db.locations, params.id, 'Location');
    const before = { ...l };
    Object.assign(l, body, { updatedAt: ctx.now });
    audit(ctx, 'update', 'location', l.id, before, { ...l });
    return l;
  }),
} satisfies Record<EndpointName, HttpHandler>;

export const handlerList: HttpHandler[] = Object.values(handlers);

/** Re-exported for the demo sign-in screen and tests. */
export { getDb };
export const ALL_REPORTS = REPORT_NAMES;
export type { Ctx };
