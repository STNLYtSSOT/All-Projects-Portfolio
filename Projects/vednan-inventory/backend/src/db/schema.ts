/**
 * Vednan inventory database schema (PostgreSQL, Drizzle ORM).
 *
 * Principles (from the product plan):
 * - Stock is never a typed number: it is the sum of the append-only stock_movements ledger.
 * - Money is numeric(14,2) in GH₵. Ids are UUIDs. Every table has created_at, created_by, updated_at.
 * - Rules that protect the books live in the database too (checks + triggers in
 *   drizzle/0001_rules.sql), not only in the API.
 * - Enum values come from @vednan/shared so the API, UI and database never disagree.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  date,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  ADJUSTMENT_TYPES,
  APPROVAL_STATUSES,
  AUDIT_ACTIONS,
  CATEGORY_KINDS,
  COUNT_STATUSES,
  INVOICE_STATUSES,
  LOCATION_TYPES,
  MOVEMENT_REF_TYPES,
  MOVEMENT_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRODUCT_FORMS,
  REGISTERS,
  ROLES,
  SUPPLIER_KINDS,
  UNITS,
  tidyUnitCost,
  type SupplierKind,
} from '@vednan/shared';

/* ---------- Enums ---------- */

export const roleEnum = pgEnum('role', ROLES);
export const locationTypeEnum = pgEnum('location_type', LOCATION_TYPES);
export const categoryKindEnum = pgEnum('category_kind', CATEGORY_KINDS);
export const productFormEnum = pgEnum('product_form', PRODUCT_FORMS);
export const unitEnum = pgEnum('unit', UNITS);
/** 'service' is no longer used: services and allowances have no supplier. */
export const supplierKindEnum = pgEnum('supplier_kind', [...SUPPLIER_KINDS, 'service']);
export const registerEnum = pgEnum('register', REGISTERS);
export const invoiceStatusEnum = pgEnum('invoice_status', INVOICE_STATUSES);
export const paymentMethodEnum = pgEnum('payment_method', PAYMENT_METHODS);
export const paymentStatusEnum = pgEnum('payment_status', PAYMENT_STATUSES);
export const movementTypeEnum = pgEnum('movement_type', MOVEMENT_TYPES);
export const movementRefTypeEnum = pgEnum('movement_ref_type', MOVEMENT_REF_TYPES);
export const adjustmentTypeEnum = pgEnum('adjustment_type', ADJUSTMENT_TYPES);
export const approvalStatusEnum = pgEnum('approval_status', APPROVAL_STATUSES);
export const countStatusEnum = pgEnum('count_status', COUNT_STATUSES);
export const auditActionEnum = pgEnum('audit_action', AUDIT_ACTIONS);

/* ---------- Shared column helpers ---------- */

const id = () => uuid('id').primaryKey().defaultRandom();
const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: 'string' });
/** What one unit cost: finer than a pesewa, see UnitCost in the contract. */
const unitCost = customType<{ data: string; driverData: string }>({ dataType: () => 'numeric(20, 8)', fromDriver: tidyUnitCost });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });
const day = (name: string) => date(name, { mode: 'string' });

/** created_by is a plain uuid referencing users; set by the API from the session. */
const audited = () => ({
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
  createdBy: uuid('created_by').references((): AnyPgColumn => users.id, { onDelete: 'restrict' }),
});

/* ---------- People and access ---------- */

export const users = pgTable(
  'users',
  {
    id: id(),
    name: varchar('name', { length: 100 }).notNull(),
    username: varchar('username', { length: 32 }).notNull(),
    /** What the dashboard greets them with; null means their first name. */
    greetingName: varchar('greeting_name', { length: 20 }),
    email: varchar('email', { length: 254 }),
    role: roleEnum('role').notNull(),
    /** Argon2id hashes. PIN for quick roles, password for Admin/Manager. */
    pinHash: text('pin_hash'),
    passwordHash: text('password_hash'),
    /** TOTP secret, encrypted at rest with the app key (never plain). */
    totpSecretEnc: text('totp_secret_enc'),
    /** A secret being set up but not yet confirmed with a code (encrypted). */
    totpPendingEnc: text('totp_pending_enc'),
    /** The last 30-second step a code was accepted for, so a code cannot be used twice. */
    totpLastStep: integer('totp_last_step'),
    /** Argon2id hashes of the 10 one-time recovery codes; used ones are removed. */
    recoveryCodeHashes: text('recovery_code_hashes').array().notNull().default(sql`'{}'::text[]`),
    mustChangeSecret: boolean('must_change_secret').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: ts('locked_until'),
    lastLoginAt: ts('last_login_at'),
    ...audited(),
  },
  (t) => [
    uniqueIndex('users_username_uq').on(sql`lower(${t.username})`),
    uniqueIndex('users_email_uq').on(sql`lower(${t.email})`),
    check('users_has_secret', sql`${t.pinHash} IS NOT NULL OR ${t.passwordHash} IS NOT NULL`),
    check(
      'users_admin_password',
      sql`${t.role} NOT IN ('admin','manager') OR ${t.passwordHash} IS NOT NULL`,
    ),
    check('users_failed_attempts', sql`${t.failedAttempts} >= 0`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the cookie token; the token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'set null' }),
    ip: inet('ip'),
    userAgent: text('user_agent'),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sessions_token_uq').on(t.tokenHash), index('sessions_user_idx').on(t.userId)],
);

/** Devices allowed to use PIN sign-in, approved by an admin. */
export const devices = pgTable(
  'devices',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    /** SHA-256 of the long-lived device cookie (vd_device). */
    deviceHash: text('device_hash').notNull(),
    approvedBy: uuid('approved_by').references(() => users.id),
    approvedAt: ts('approved_at'),
    revokedAt: ts('revoked_at'),
    lastSeenAt: ts('last_seen_at'),
    note: text('note'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  // One row per person per browser: a shared front-desk PC has a row for each person approved on it.
  (t) => [uniqueIndex('devices_user_hash_uq').on(t.userId, t.deviceHash), index('devices_hash_idx').on(t.deviceHash)],
);

/** Phones and computers that get the bell's alerts, even while the app is closed. One row per browser. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: id(),
    /** Who switched it on. Their alerts stop when their access is removed. */
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Where Google, Apple, Mozilla or Microsoft takes messages for this browser. */
    endpoint: text('endpoint').notNull(),
    /** SHA-256 of the endpoint: how the browser asks about itself without its address ending up in a log. */
    endpointHash: text('endpoint_hash').notNull(),
    /** The browser's own keys. Only it can read what is sent. */
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('push_subscriptions_endpoint_uq').on(t.endpointHash), index('push_subscriptions_user_idx').on(t.userId)],
);

/** What the phones were already told and is still true, so that nothing is sent twice. */
export const sentAlerts = pgTable('sent_alerts', {
  /** For example "low:<product>" or "expired:<batch>"; see modules/phone-alerts.ts. */
  key: text('key').primaryKey(),
  sentAt: ts('sent_at').notNull().defaultNow(),
});

/* ---------- Reference data ---------- */

export const locations = pgTable(
  'locations',
  {
    id: id(),
    name: varchar('name', { length: 80 }).notNull(),
    type: locationTypeEnum('type').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    ...audited(),
  },
  (t) => [uniqueIndex('locations_name_uq').on(sql`lower(${t.name})`)],
);

export const categories = pgTable(
  'categories',
  {
    id: id(),
    name: varchar('name', { length: 80 }).notNull(),
    kind: categoryKindEnum('kind').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    ...audited(),
  },
  (t) => [uniqueIndex('categories_name_uq').on(sql`lower(${t.name})`)],
);

export const banks = pgTable(
  'banks',
  {
    id: id(),
    name: varchar('name', { length: 80 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    ...audited(),
  },
  (t) => [uniqueIndex('banks_name_uq').on(sql`lower(${t.name})`)],
);

/** Key/value settings; the API exposes them as one typed object (shared Settings schema). */
export const settings = pgTable('settings', {
  key: varchar('key', { length: 60 }).primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id),
});

/* ---------- Catalogue and suppliers ---------- */

export const products = pgTable(
  'products',
  {
    id: id(),
    name: varchar('name', { length: 120 }).notNull(),
    genericName: varchar('generic_name', { length: 120 }),
    brand: varchar('brand', { length: 80 }),
    strength: varchar('strength', { length: 40 }),
    form: productFormEnum('form').notNull(),
    unit: unitEnum('unit').notNull(),
    packSize: integer('pack_size').notNull().default(1),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    reorderLevel: integer('reorder_level').notNull().default(0),
    reorderQty: integer('reorder_qty').notNull().default(0),
    barcode: varchar('barcode', { length: 64 }),
    isControlled: boolean('is_controlled').notNull().default(false),
    storageNotes: varchar('storage_notes', { length: 300 }),
    isActive: boolean('is_active').notNull().default(true),
    ...audited(),
  },
  (t) => [
    uniqueIndex('products_name_strength_form_uq').on(
      sql`lower(${t.name})`,
      sql`coalesce(lower(${t.strength}), '')`,
      t.form,
    ),
    uniqueIndex('products_barcode_uq').on(t.barcode),
    index('products_category_idx').on(t.categoryId),
    check('products_pack_size', sql`${t.packSize} >= 1`),
    check('products_reorder', sql`${t.reorderLevel} >= 0 AND ${t.reorderQty} >= 0`),
  ],
);

export const suppliers = pgTable(
  'suppliers',
  {
    id: id(),
    name: varchar('name', { length: 120 }).notNull(),
    kind: supplierKindEnum('kind').$type<SupplierKind>().notNull(),
    phone: varchar('phone', { length: 20 }),
    email: varchar('email', { length: 254 }),
    address: varchar('address', { length: 300 }),
    tin: varchar('tin', { length: 20 }),
    contactPerson: varchar('contact_person', { length: 100 }),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    ...audited(),
  },
  (t) => [
    uniqueIndex('suppliers_name_kind_uq').on(sql`lower(${t.name})`, t.kind),
    index('suppliers_kind_idx').on(t.kind),
  ],
);

/* ---------- Invoices (the three registers) and payments ---------- */

export const invoices = pgTable(
  'invoices',
  {
    id: id(),
    register: registerEnum('register').notNull(),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'restrict' }),
    invoiceNo: varchar('invoice_no', { length: 40 }),
    invoiceDate: day('invoice_date').notNull(),
    status: invoiceStatusEnum('status').notNull().default('draft'),
    subtotal: money('subtotal').notNull().default('0'),
    total: money('total').notNull().default('0'),
    notes: text('notes'),
    receivedAt: ts('received_at'),
    receivedBy: uuid('received_by').references(() => users.id),
    receivedIntoLocationId: uuid('received_into_location_id').references(() => locations.id),
    voidedAt: ts('voided_at'),
    voidedBy: uuid('voided_by').references(() => users.id),
    voidReason: text('void_reason'),
    /** Imported from the prototype: one lump sum, no line detail. */
    isHistorical: boolean('is_historical').notNull().default(false),
    ...audited(),
  },
  (t) => [
    uniqueIndex('invoices_supplier_no_uq')
      .on(t.supplierId, sql`lower(${t.invoiceNo})`)
      .where(sql`${t.invoiceNo} IS NOT NULL AND ${t.status} <> 'voided'`),
    // In the order the registers list them, newest first.
    index('invoices_register_newest_idx').on(t.register, sql`${t.invoiceDate} DESC NULLS LAST`, sql`${t.createdAt} DESC`, t.id),
    index('invoices_supplier_idx').on(t.supplierId),
    check('invoices_supplier_required', sql`${t.register} <> 'medication' OR ${t.supplierId} IS NOT NULL`),
    check('invoices_totals_non_negative', sql`${t.subtotal} >= 0 AND ${t.total} >= 0`),
    check('invoices_void_reason', sql`${t.status} <> 'voided' OR ${t.voidReason} IS NOT NULL`),
    check('invoices_received_fields', sql`${t.status} <> 'received' OR ${t.receivedAt} IS NOT NULL`),
  ],
);

export const invoiceLines = pgTable(
  'invoice_lines',
  {
    id: id(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    lineNo: integer('line_no').notNull(),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'restrict' }),
    description: varchar('description', { length: 200 }).notNull(),
    qty: integer('qty').notNull(),
    unitCost: unitCost('unit_cost').notNull(),
    lineTotal: money('line_total').notNull(),
    batchNo: varchar('batch_no', { length: 40 }),
    expiryDate: day('expiry_date'),
    ...audited(),
  },
  (t) => [
    uniqueIndex('invoice_lines_no_uq').on(t.invoiceId, t.lineNo),
    index('invoice_lines_product_idx').on(t.productId),
    check('invoice_lines_qty', sql`${t.qty} >= 1`),
    check('invoice_lines_money', sql`${t.unitCost} >= 0 AND ${t.lineTotal} >= 0`),
    check(
      'invoice_lines_stock_fields',
      sql`${t.productId} IS NULL OR (${t.batchNo} IS NOT NULL AND ${t.expiryDate} IS NOT NULL)`,
    ),
  ],
);

export const payments = pgTable(
  'payments',
  {
    id: id(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'restrict' }),
    amount: money('amount').notNull(),
    method: paymentMethodEnum('method').notNull(),
    paidOn: day('paid_on').notNull(),
    bankId: uuid('bank_id').references(() => banks.id),
    chequeNo: varchar('cheque_no', { length: 30 }),
    chequeDate: day('cheque_date'),
    momoRef: varchar('momo_ref', { length: 40 }),
    transferRef: varchar('transfer_ref', { length: 60 }),
    notes: text('notes'),
    status: paymentStatusEnum('status').notNull(),
    clearedOn: day('cleared_on'),
    clearedBy: uuid('cleared_by').references(() => users.id),
    voidedAt: ts('voided_at'),
    voidedBy: uuid('voided_by').references(() => users.id),
    voidReason: text('void_reason'),
    ...audited(),
  },
  (t) => [
    index('payments_invoice_idx').on(t.invoiceId),
    index('payments_newest_idx').on(sql`${t.paidOn} DESC NULLS LAST`, sql`${t.createdAt} DESC`, t.id),
    index('payments_cheques_idx').on(t.status).where(sql`${t.method} = 'cheque'`),
    uniqueIndex('payments_cheque_uq')
      .on(t.bankId, t.chequeNo)
      .where(sql`${t.method} = 'cheque' AND ${t.status} <> 'voided'`),
    check('payments_amount_positive', sql`${t.amount} > 0`),
    check(
      'payments_cheque_details',
      sql`${t.method} <> 'cheque' OR (${t.bankId} IS NOT NULL AND ${t.chequeNo} IS NOT NULL)`,
    ),
    check('payments_momo_ref', sql`${t.method} <> 'momo' OR ${t.momoRef} IS NOT NULL`),
    check('payments_transfer_bank', sql`${t.method} <> 'bank_transfer' OR ${t.bankId} IS NOT NULL`),
    check('payments_cleared_on', sql`${t.status} <> 'cleared' OR ${t.clearedOn} IS NOT NULL`),
    check('payments_void_reason', sql`${t.status} NOT IN ('voided','bounced') OR ${t.voidReason} IS NOT NULL`),
  ],
);

/* ---------- Stock ---------- */

export const batches = pgTable(
  'batches',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    batchNo: varchar('batch_no', { length: 40 }).notNull(),
    expiryDate: day('expiry_date').notNull(),
    unitCost: unitCost('unit_cost').notNull(),
    supplierId: uuid('supplier_id').references(() => suppliers.id),
    invoiceLineId: uuid('invoice_line_id').references(() => invoiceLines.id),
    ...audited(),
  },
  (t) => [
    uniqueIndex('batches_product_batch_uq').on(t.productId, sql`lower(${t.batchNo})`),
    index('batches_expiry_idx').on(t.expiryDate),
    check('batches_unit_cost', sql`${t.unitCost} >= 0`),
  ],
);

/**
 * The ledger. Append-only (a trigger rejects UPDATE and DELETE); corrections are new rows.
 * A trigger also refuses any row that would take a batch below zero at a location.
 */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: id(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'restrict' }),
    /** Copied from the batch for fast product queries; a trigger checks it matches. */
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    qty: integer('qty').notNull(),
    type: movementTypeEnum('type').notNull(),
    reason: text('reason'),
    refType: movementRefTypeEnum('ref_type').notNull(),
    refId: uuid('ref_id').notNull(),
    movedAt: ts('moved_at').notNull().defaultNow(),
    createdAt: ts('created_at').notNull().defaultNow(),
    createdBy: uuid('created_by').references(() => users.id),
  },
  (t) => [
    index('stock_movements_batch_loc_idx').on(t.batchId, t.locationId),
    index('stock_movements_product_idx').on(t.productId, t.movedAt),
    index('stock_movements_ref_idx').on(t.refType, t.refId),
    check('stock_movements_qty_nonzero', sql`${t.qty} <> 0`),
    check(
      'stock_movements_sign',
      sql`(${t.type} IN ('receive','transfer_in') AND ${t.qty} > 0)
       OR (${t.type} IN ('issue','transfer_out','return','expire','damage') AND ${t.qty} < 0)
       OR ${t.type} = 'adjust'`,
    ),
  ],
);

/**
 * On hand per batch and location, kept current by a trigger on stock_movements
 * (a summary table rather than a materialised view, so reads are instant and always fresh).
 * Only the trigger writes here.
 */
export const stockLevels = pgTable(
  'stock_levels',
  {
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'restrict' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    onHand: integer('on_hand').notNull(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'stock_levels_pk', columns: [t.batchId, t.locationId] }),
    index('stock_levels_product_location_idx').on(t.productId, t.locationId),
    // Used-up batches are kept for ever; this finds the ones that still hold stock.
    index('stock_levels_in_stock_idx').on(t.productId).where(sql`${t.onHand} > 0`),
    check('stock_levels_non_negative', sql`${t.onHand} >= 0`),
  ],
);

/**
 * The least of a product one place should keep, e.g. 50 at the pharmacy counter.
 * Separate from products.reorder_level, which is about buying more.
 */
export const locationMinimums = pgTable(
  'location_minimums',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'restrict' }),
    minLevel: integer('min_level').notNull(),
    ...audited(),
  },
  (t) => [primaryKey({ name: 'location_minimums_pk', columns: [t.productId, t.locationId] }), check('location_minimums_level', sql`${t.minLevel} >= 0`)],
);

export const issues = pgTable(
  'issues',
  {
    id: id(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    issuedTo: varchar('issued_to', { length: 120 }).notNull(),
    purpose: varchar('purpose', { length: 300 }),
    issuedAt: ts('issued_at').notNull().defaultNow(),
    ...audited(),
  },
  (t) => [index('issues_location_date_idx').on(t.locationId, t.issuedAt), index('issues_newest_idx').on(sql`${t.issuedAt} DESC`, t.id)],
);

export const issueLines = pgTable(
  'issue_lines',
  {
    id: id(),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'restrict' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id),
    qty: integer('qty').notNull(),
  },
  (t) => [index('issue_lines_issue_idx').on(t.issueId), check('issue_lines_qty', sql`${t.qty} >= 1`)],
);

export const transfers = pgTable(
  'transfers',
  {
    id: id(),
    fromLocationId: uuid('from_location_id')
      .notNull()
      .references(() => locations.id),
    toLocationId: uuid('to_location_id')
      .notNull()
      .references(() => locations.id),
    notes: varchar('notes', { length: 300 }),
    ...audited(),
  },
  (t) => [check('transfers_distinct', sql`${t.fromLocationId} <> ${t.toLocationId}`)],
);

export const transferLines = pgTable(
  'transfer_lines',
  {
    id: id(),
    transferId: uuid('transfer_id')
      .notNull()
      .references(() => transfers.id, { onDelete: 'restrict' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id),
    qty: integer('qty').notNull(),
  },
  (t) => [check('transfer_lines_qty', sql`${t.qty} >= 1`)],
);

/** Requests to correct stock; the movement is only posted when an administrator approves. */
export const stockAdjustments = pgTable(
  'stock_adjustments',
  {
    id: id(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id),
    type: adjustmentTypeEnum('type').notNull(),
    qtyChange: integer('qty_change').notNull(),
    reason: text('reason').notNull(),
    status: approvalStatusEnum('status').notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: ts('decided_at'),
    decisionNote: text('decision_note'),
    ...audited(),
  },
  (t) => [
    index('stock_adjustments_status_idx').on(t.status),
    check('stock_adjustments_qty', sql`${t.qtyChange} <> 0`),
    check('stock_adjustments_sign', sql`${t.type} = 'adjust' OR ${t.qtyChange} < 0`),
    check(
      'stock_adjustments_not_self_approved',
      sql`${t.decidedBy} IS NULL OR ${t.createdBy} IS NULL OR ${t.decidedBy} <> ${t.createdBy}`,
    ),
  ],
);

export const stockCounts = pgTable(
  'stock_counts',
  {
    id: id(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    categoryId: uuid('category_id').references(() => categories.id),
    status: countStatusEnum('status').notNull().default('draft'),
    notes: text('notes'),
    countedAt: ts('counted_at'),
    submittedBy: uuid('submitted_by').references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    approvedAt: ts('approved_at'),
    decisionNote: text('decision_note'),
    ...audited(),
  },
  (t) => [
    index('stock_counts_location_idx').on(t.locationId, t.status),
    check(
      'stock_counts_not_self_approved',
      sql`${t.approvedBy} IS NULL OR ${t.submittedBy} IS NULL OR ${t.approvedBy} <> ${t.submittedBy}`,
    ),
  ],
);

export const stockCountLines = pgTable(
  'stock_count_lines',
  {
    id: id(),
    countId: uuid('count_id')
      .notNull()
      .references(() => stockCounts.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id),
    expected: integer('expected').notNull(),
    counted: integer('counted'),
  },
  (t) => [
    uniqueIndex('stock_count_lines_uq').on(t.countId, t.batchId),
    check('stock_count_lines_values', sql`${t.expected} >= 0 AND (${t.counted} IS NULL OR ${t.counted} >= 0)`),
  ],
);

/* ---------- Old void requests ---------- */

/** No longer written: deleting is now one step (deletions.ts). Kept so earlier requests are not lost. */
export const voidRequests = pgTable(
  'void_requests',
  {
    id: id(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'restrict' }),
    /** Null when the whole entry is to be voided. */
    paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'restrict' }),
    reason: text('reason').notNull(),
    status: approvalStatusEnum('status').notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: ts('decided_at'),
    decisionNote: text('decision_note'),
    ...audited(),
  },
  (t) => [
    index('void_requests_status_idx').on(t.status),
    index('void_requests_invoice_idx').on(t.invoiceId),
    uniqueIndex('void_requests_invoice_pending_uq').on(t.invoiceId).where(sql`${t.status} = 'pending' AND ${t.paymentId} IS NULL`),
    uniqueIndex('void_requests_payment_pending_uq').on(t.paymentId).where(sql`${t.status} = 'pending' AND ${t.paymentId} IS NOT NULL`),
    check('void_requests_not_self_approved', sql`${t.decidedBy} IS NULL OR ${t.createdBy} IS NULL OR ${t.decidedBy} <> ${t.createdBy}`),
    check('void_requests_decided', sql`${t.status} = 'pending' OR (${t.decidedBy} IS NOT NULL AND ${t.decidedAt} IS NOT NULL)`),
  ],
);

/* ---------- Audit ---------- */

/** Every change with old and new values. Append-only, even for Admin (trigger enforced). */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    at: ts('at').notNull().defaultNow(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict' }),
    action: auditActionEnum('action').notNull(),
    entity: varchar('entity', { length: 40 }).notNull(),
    entityId: uuid('entity_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    ip: inet('ip'),
    device: text('device'),
  },
  (t) => [
    index('audit_log_at_idx').on(t.at),
    index('audit_log_entity_idx').on(t.entity, t.entityId),
    index('audit_log_user_idx').on(t.userId, t.at),
  ],
);
