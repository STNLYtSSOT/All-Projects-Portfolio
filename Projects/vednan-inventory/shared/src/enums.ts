/**
 * Every closed list the system uses. The database enums (backend/src/db/schema.ts)
 * are built from these arrays, so the API, the UI and Postgres can never disagree.
 */
import { z } from 'zod';

export const ROLES = ['admin', 'manager', 'storekeeper', 'accounts', 'viewer'] as const;
export const Role = z.enum(ROLES);
export type Role = z.infer<typeof Role>;

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrator',
  manager: 'Manager',
  storekeeper: 'Storekeeper',
  accounts: 'Accounts',
  viewer: 'Viewer',
};

/** Roles that must sign in with a password + authenticator app instead of a PIN. */
export const PASSWORD_ROLES: readonly Role[] = ['admin', 'manager'];

export const LOCATION_TYPES = ['store', 'pharmacy', 'ward', 'lab'] as const;
export const LocationType = z.enum(LOCATION_TYPES);
export type LocationType = z.infer<typeof LocationType>;

export const CATEGORY_KINDS = ['medication', 'consumable', 'general', 'service'] as const;
export const CategoryKind = z.enum(CATEGORY_KINDS);
export type CategoryKind = z.infer<typeof CategoryKind>;

export const PRODUCT_FORMS = [
  'tablet',
  'capsule',
  'syrup',
  'suspension',
  'injection',
  'infusion',
  'cream',
  'ointment',
  'drops',
  'inhaler',
  'suppository',
  'powder',
  'device',
  'consumable',
  'other',
] as const;
export const ProductForm = z.enum(PRODUCT_FORMS);
export type ProductForm = z.infer<typeof ProductForm>;

/** The smallest unit stock is counted in. Quantities are always whole numbers of this unit. */
export const UNITS = [
  'tablet',
  'capsule',
  'bottle',
  'vial',
  'ampoule',
  'bag',
  'tube',
  'sachet',
  'piece',
  'pair',
  'box',
  'pack',
  'roll',
  'kit',
] as const;
export const Unit = z.enum(UNITS);
export type Unit = z.infer<typeof Unit>;

export const SUPPLIER_KINDS = ['medical', 'general'] as const;
export const SupplierKind = z.enum(SUPPLIER_KINDS);
export type SupplierKind = z.infer<typeof SupplierKind>;

/** The prototype's three registers, kept as one invoices table with this column. */
export const REGISTERS = ['medication', 'general', 'service'] as const;
export const Register = z.enum(REGISTERS);
export type Register = z.infer<typeof Register>;

export const REGISTER_LABELS: Record<Register, string> = {
  medication: 'Medication purchases',
  general: 'General purchases',
  service: 'Services & allowances',
};

/** The client's own wording for what a service or allowance was, used everywhere it is named. */
export const SERVICE_DESCRIPTION_LABEL = 'Description / Service type';

/** `voided` is what people see as Deleted: hidden, out of every total, and restorable. */
export const INVOICE_STATUSES = ['draft', 'received', 'voided'] as const;
export const InvoiceStatus = z.enum(INVOICE_STATUSES);
export type InvoiceStatus = z.infer<typeof InvoiceStatus>;

/** Derived from payments, never stored. */
export const PAYMENT_STATES = ['unpaid', 'part_paid', 'paid'] as const;
export const PaymentState = z.enum(PAYMENT_STATES);
export type PaymentState = z.infer<typeof PaymentState>;

export const PAYMENT_METHODS = ['cheque', 'momo', 'cash', 'bank_transfer'] as const;
export const PaymentMethod = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof PaymentMethod>;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cheque: 'Cheque',
  momo: 'MoMo',
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
};

/** Cheques start pending; cash, MoMo and transfers are cleared when recorded. `voided` shows as Deleted. */
export const PAYMENT_STATUSES = ['pending', 'cleared', 'bounced', 'voided'] as const;
export const PaymentStatus = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

export const MOVEMENT_TYPES = [
  'receive',
  'issue',
  'transfer_in',
  'transfer_out',
  'adjust',
  'return',
  'expire',
  'damage',
] as const;
export const MovementType = z.enum(MOVEMENT_TYPES);
export type MovementType = z.infer<typeof MovementType>;

/** Movement types a person may request as a stock adjustment (all need approval). */
export const ADJUSTMENT_TYPES = ['adjust', 'return', 'expire', 'damage'] as const;
export const AdjustmentType = z.enum(ADJUSTMENT_TYPES);
export type AdjustmentType = z.infer<typeof AdjustmentType>;

/** What a stock movement points back to. */
export const MOVEMENT_REF_TYPES = ['invoice', 'issue', 'transfer', 'adjustment', 'count'] as const;
export const MovementRefType = z.enum(MOVEMENT_REF_TYPES);
export type MovementRefType = z.infer<typeof MovementRefType>;

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const ApprovalStatus = z.enum(APPROVAL_STATUSES);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;

export const COUNT_STATUSES = ['draft', 'submitted', 'approved', 'rejected'] as const;
export const CountStatus = z.enum(COUNT_STATUSES);
export type CountStatus = z.infer<typeof CountStatus>;

/** Derived per product from stock on hand vs reorder level. */
export const STOCK_STATUSES = ['ok', 'low', 'out'] as const;
export const StockStatus = z.enum(STOCK_STATUSES);
export type StockStatus = z.infer<typeof StockStatus>;

/** Derived per batch from its expiry date. */
export const EXPIRY_STATUSES = ['expired', 'within_30', 'within_60', 'within_90', 'ok'] as const;
export const ExpiryStatus = z.enum(EXPIRY_STATUSES);
export type ExpiryStatus = z.infer<typeof ExpiryStatus>;

export const AUDIT_ACTIONS = [
  'sign_in',
  'sign_in_failed',
  'sign_out',
  'create',
  'update',
  'delete',
  'void',
  'receive',
  'approve',
  'reject',
  'clear_cheque',
  'export',
  'backup',
  'restore',
  'role_change',
  'disable',
  'enable',
  'reset_pin',
  'lockout',
] as const;
export const AuditAction = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof AuditAction>;

export const REPORT_NAMES = [
  'monthly-spend',
  'supplier-summary',
  'payment-summary',
  'stock-valuation',
  'expiry-losses',
  'movement-history',
] as const;
export const ReportName = z.enum(REPORT_NAMES);
export type ReportName = z.infer<typeof ReportName>;

export const REPORT_FORMATS = ['json', 'xlsx', 'pdf'] as const;
export const ReportFormat = z.enum(REPORT_FORMATS);
export type ReportFormat = z.infer<typeof ReportFormat>;

/** Seeded into the banks table; the prototype hard-coded this list. */
export const DEFAULT_BANKS = [
  'Access Bank',
  'Stanbic Bank',
  'GCB Bank',
  'Absa Bank',
  'Ecobank',
  'Fidelity Bank',
  'CalBank',
  'Zenith Bank',
  'Other',
] as const;
