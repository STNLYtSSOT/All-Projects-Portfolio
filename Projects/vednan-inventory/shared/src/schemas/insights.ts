/**
 * Read-only views: alerts, dashboard, reports and the audit log.
 */
import { z } from 'zod';
import { AuditAction, ExpiryStatus, ReportFormat, ReportName, Unit } from '../enums.ts';
import { Id, IsoDate, IsoDateTime, ListQuery, Money } from '../primitives.ts';
import { InvoiceListItem } from './purchasing.ts';

/* ---------- Alerts ---------- */

export const LowStockAlert = z.object({
  productId: Id,
  productName: z.string(),
  categoryName: z.string(),
  unit: Unit,
  onHand: z.number().int(),
  reorderLevel: z.number().int(),
  reorderQty: z.number().int(),
  /** reorderQty, or enough to get back above the reorder level, whichever is more. */
  suggestedOrderQty: z.number().int(),
  lastSupplierId: Id.nullable(),
  lastSupplierName: z.string().nullable(),
});
export type LowStockAlert = z.infer<typeof LowStockAlert>;

/** A place that needs topping up, and where the stock could come from. */
export const PlaceStockAlert = z.object({
  productId: Id,
  productName: z.string(),
  unit: Unit,
  locationId: Id,
  locationName: z.string(),
  onHand: z.number().int(),
  minLevel: z.number().int().nullable(),
  status: z.enum(['low', 'out']),
  /** Usable stock at all other places. */
  elsewhere: z.number().int(),
  /** The other place holding the most, if any. */
  fromLocationId: Id.nullable(),
  fromLocationName: z.string().nullable(),
});
export type PlaceStockAlert = z.infer<typeof PlaceStockAlert>;

export const ExpiryAlert = z.object({
  batchId: Id,
  batchNo: z.string(),
  productId: Id,
  productName: z.string(),
  expiryDate: IsoDate,
  daysToExpiry: z.number().int(),
  expiryStatus: ExpiryStatus,
  onHand: z.number().int(),
  value: Money,
});
export type ExpiryAlert = z.infer<typeof ExpiryAlert>;

export const ExpiringQuery = z.object({
  days: z.coerce.number().int().min(1).max(365).default(90),
  includeExpired: z.enum(['true', 'false']).default('true'),
});

/* ---------- Alerts on a phone ---------- */

/** SHA-256 of a browser's push address, in hex. */
const PushId = z.string().regex(/^[0-9a-f]{64}$/);
const base64url = (length: number) => z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${length}}$`));

export const PhoneAlertsQuery = z.object({ phone: PushId.optional() });
export const PhoneAlertsStatus = z.object({
  /** The server's public key, which the browser needs to accept its messages. */
  publicKey: base64url(87),
  /** Whether this phone (?phone) gets the alerts. */
  on: z.boolean(),
});
export type PhoneAlertsStatus = z.infer<typeof PhoneAlertsStatus>;

/** What the browser hands out when someone allows notifications (PushSubscription.toJSON()). */
export const PhoneAlertsRequest = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: base64url(87), auth: base64url(22) }),
});
export type PhoneAlertsRequest = z.infer<typeof PhoneAlertsRequest>;
export const ThisPhoneRequest = z.object({ phone: PushId });

/* ---------- Dashboard ---------- */

export const MonthlySpend = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  medication: Money,
  general: Money,
  service: Money,
  total: Money,
});
export type MonthlySpend = z.infer<typeof MonthlySpend>;

export const DashboardSummary = z.object({
  generatedAt: IsoDateTime,
  kpis: z.object({
    /** All three registers together, for all time, voided entries left out. */
    combinedSpend: Money,
    /** Entries in all three registers, voided ones left out. */
    purchaseCount: z.number().int(),
    stockValue: Money,
    productCount: z.number().int(),
    batchCount: z.number().int(),
    itemsBelowReorder: z.number().int(),
    itemsOutOfStock: z.number().int(),
    expiringIn30Days: z.number().int(),
    expiredWithStock: z.number().int(),
    pendingCheques: z.object({ count: z.number().int(), amount: Money }),
    spendThisMonth: Money,
    spendLastMonth: Money,
    outstandingToSuppliers: Money,
  }),
  /** Every month from the first entry (at least the last 12, at most 10 years), oldest first, none skipped. */
  spendByMonth: z.array(MonthlySpend),
  topSuppliers: z.array(z.object({ supplierId: Id, name: z.string(), total: Money })),
  /** The latest entries of each register by date, voided ones left out. */
  recent: z.object({
    medication: z.array(InvoiceListItem),
    general: z.array(InvoiceListItem),
    service: z.array(InvoiceListItem),
  }),
});
export type DashboardSummary = z.infer<typeof DashboardSummary>;

/* ---------- Reports ---------- */

export const ReportQuery = z.object({
  from: IsoDate.optional(),
  to: IsoDate.optional(),
  format: ReportFormat.default('json'),
  supplierId: Id.optional(),
  locationId: Id.optional(),
});
export type ReportQuery = z.infer<typeof ReportQuery>;

export const ReportColumn = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum(['text', 'number', 'money', 'date']),
  /** Left out of the PDF, where width is short. */
  excelOnly: z.boolean().optional(),
});

/**
 * Every report has the same table shape, so one screen and one exporter handle all.
 * format=xlsx and format=pdf return a file download instead of this JSON.
 */
export const Report = z.object({
  name: ReportName,
  title: z.string(),
  /** Something the reader must know, such as rows left out of a very long report. */
  note: z.string().nullable().optional(),
  from: IsoDate.nullable(),
  to: IsoDate.nullable(),
  generatedAt: IsoDateTime,
  columns: z.array(ReportColumn),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
  totals: z.record(z.string(), z.union([z.string(), z.number(), z.null()])).nullable(),
});
export type Report = z.infer<typeof Report>;

/* ---------- Register book: all three registers in one file ---------- */

export const RegisterBookQuery = z.object({ from: IsoDate.optional(), to: IsoDate.optional(), format: ReportFormat.default('json') });

const BookRow = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
export const RegisterBook = z.object({
  title: z.string(),
  from: IsoDate.nullable(),
  to: IsoDate.nullable(),
  generatedAt: IsoDateTime,
  summary: z.object({
    total: Money,
    medication: Money,
    general: Money,
    service: Money,
    entries: z.number().int(),
    outstanding: Money,
    pendingCheques: z.object({ count: z.number().int(), amount: Money }),
  }),
  sections: z.array(
    z.object({
      key: z.enum(['medication', 'general', 'service', 'monthly', 'suppliers', 'methods']),
      title: z.string(),
      columns: z.array(ReportColumn),
      rows: z.array(BookRow),
      totals: BookRow.nullable(),
    }),
  ),
});
export type RegisterBook = z.infer<typeof RegisterBook>;

/* ---------- Audit log ---------- */

export const AuditEntry = z.object({
  id: Id,
  at: IsoDateTime,
  userId: Id.nullable(),
  userName: z.string().nullable(),
  action: AuditAction,
  entity: z.string(),
  entityId: Id.nullable(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  /** Names for the ids above, so nobody has to read an id. An entry with no supplier reads "for Generator servicing". */
  names: z.record(z.string(), z.string()),
  ip: z.string().nullable(),
  device: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;

export const AuditQuery = ListQuery.extend({
  userId: Id.optional(),
  entity: z.string().max(40).optional(),
  action: AuditAction.optional(),
});
export type AuditQuery = z.infer<typeof AuditQuery>;
