/**
 * In-memory mock database for the clickable demo. Rows mirror the Postgres tables
 * (backend/src/db/schema.ts); everything the API derives (stock on hand, balances,
 * statuses) is derived in views.ts the same way the real API will.
 */
import type {
  AdjustmentType,
  ApprovalStatus,
  AuditAction,
  Bank,
  Category,
  CountStatus,
  InvoiceStatus,
  Location,
  MovementRefType,
  MovementType,
  PaymentMethod,
  PaymentStatus,
  Product,
  Register,
  Role,
  Settings,
  Supplier,
} from '@vednan/shared';

export interface UserRow {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: Role;
  /** Mock only: plain demo secrets. The real API stores Argon2id hashes. */
  pin: string | null;
  password: string | null;
  mfaEnabled: boolean;
  mustChangeSecret: boolean;
  isActive: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface DeviceRow {
  id: string;
  userId: string;
  name: string;
  approvedBy: string | null;
  approvedAt: string | null;
  revokedAt: string | null;
  lastSeenAt: string | null;
  note: string | null;
  createdAt: string;
}

export interface InvoiceRow {
  id: string;
  register: Register;
  supplierId: string | null;
  invoiceNo: string | null;
  invoiceDate: string;
  status: InvoiceStatus;
  subtotal: string;
  total: string;
  notes: string | null;
  receivedAt: string | null;
  receivedBy: string | null;
  receivedIntoLocationId: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  isHistorical: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface InvoiceLineRow {
  id: string;
  invoiceId: string;
  lineNo: number;
  productId: string | null;
  description: string;
  qty: number;
  unitCost: string;
  lineTotal: string;
  batchNo: string | null;
  expiryDate: string | null;
}

export interface PaymentRow {
  id: string;
  invoiceId: string;
  amount: string;
  method: PaymentMethod;
  paidOn: string;
  bankId: string | null;
  chequeNo: string | null;
  chequeDate: string | null;
  momoRef: string | null;
  transferRef: string | null;
  notes: string | null;
  status: PaymentStatus;
  clearedOn: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface BatchRow {
  id: string;
  productId: string;
  batchNo: string;
  expiryDate: string;
  unitCost: string;
  supplierId: string | null;
  invoiceLineId: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface MovementRow {
  id: string;
  batchId: string;
  productId: string;
  locationId: string;
  qty: number;
  type: MovementType;
  reason: string | null;
  refType: MovementRefType;
  refId: string;
  movedAt: string;
  createdBy: string | null;
}

export interface IssueRow {
  id: string;
  locationId: string;
  issuedTo: string;
  purpose: string | null;
  issuedAt: string;
  lines: { id: string; batchId: string; qty: number }[];
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface TransferRow {
  id: string;
  fromLocationId: string;
  toLocationId: string;
  notes: string | null;
  lines: { batchId: string; qty: number }[];
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface AdjustmentRow {
  id: string;
  locationId: string;
  batchId: string;
  type: AdjustmentType;
  qtyChange: number;
  reason: string;
  status: ApprovalStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

/** The least of a product a place should keep. */
export interface MinimumRow {
  productId: string;
  locationId: string;
  minLevel: number;
}

export interface VoidRequestRow {
  id: string;
  invoiceId: string;
  paymentId: string | null;
  reason: string;
  status: ApprovalStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface CountRow {
  id: string;
  locationId: string;
  status: CountStatus;
  notes: string | null;
  countedAt: string | null;
  submittedBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  lines: { id: string; batchId: string; expected: number; counted: number | null }[];
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface AuditRow {
  id: string;
  at: string;
  userId: string | null;
  action: AuditAction;
  entity: string;
  entityId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  device: string | null;
}

export interface MockDb {
  /** "Today" for the demo, YYYY-MM-DD. Seed dates are relative to it. */
  today: string;
  users: UserRow[];
  devices: DeviceRow[];
  locations: Location[];
  categories: Category[];
  banks: Bank[];
  settings: Settings;
  products: Product[];
  suppliers: Supplier[];
  invoices: InvoiceRow[];
  invoiceLines: InvoiceLineRow[];
  payments: PaymentRow[];
  batches: BatchRow[];
  movements: MovementRow[];
  issues: IssueRow[];
  transfers: TransferRow[];
  minimums: MinimumRow[];
  adjustments: AdjustmentRow[];
  voidRequests: VoidRequestRow[];
  counts: CountRow[];
  audit: AuditRow[];
  /** Signed-in user id for the mock session (null = signed out). */
  sessionUserId: string | null;
}
