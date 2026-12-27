/**
 * Batches, the stock movement ledger, issues, transfers, adjustments and stock counts.
 * Stock on hand is never typed in: it is always the sum of movements.
 */
import { z } from 'zod';
import {
  AdjustmentType,
  ApprovalStatus,
  CountStatus,
  ExpiryStatus,
  LocationType,
  MovementRefType,
  MovementType,
  StockStatus,
  Unit,
} from '../enums.ts';
import {
  Id,
  IsoDate,
  IsoDateTime,
  ListQuery,
  Money,
  OptionalText,
  Qty,
  RequiredText,
  SignedQty,
  Timestamps,
  UnitCost,
} from '../primitives.ts';

/* ---------- Batches and levels ---------- */

export const Batch = z.object({
  id: Id,
  productId: Id,
  batchNo: z.string(),
  expiryDate: IsoDate,
  unitCost: UnitCost,
  supplierId: Id.nullable(),
  invoiceLineId: Id.nullable(),
  ...Timestamps,
});
export type Batch = z.infer<typeof Batch>;

export const BatchWithStock = Batch.extend({
  supplierName: z.string().nullable(),
  onHand: z.number().int(),
  value: Money,
  daysToExpiry: z.number().int(),
  expiryStatus: ExpiryStatus,
  byLocation: z.array(
    z.object({ locationId: Id, locationName: z.string(), onHand: z.number().int() }),
  ),
});
export type BatchWithStock = z.infer<typeof BatchWithStock>;

/** One row of GET /stock: on hand for a product + batch + location. */
export const StockLevel = z.object({
  productId: Id,
  productName: z.string(),
  unit: Unit,
  batchId: Id,
  batchNo: z.string(),
  expiryDate: IsoDate,
  expiryStatus: ExpiryStatus,
  locationId: Id,
  locationName: z.string(),
  onHand: z.number().int().min(0),
  unitCost: UnitCost,
  value: Money,
});
export type StockLevel = z.infer<typeof StockLevel>;

export const StockQuery = ListQuery.extend({
  productId: Id.optional(),
  locationId: Id.optional(),
  categoryId: Id.optional(),
  expiryStatus: ExpiryStatus.optional(),
  /** Include batches with nothing left (default false). */
  includeEmpty: z.enum(['true', 'false']).optional(),
});
export type StockQuery = z.infer<typeof StockQuery>;

/* ---------- Movements ---------- */

export const StockMovement = z.object({
  id: Id,
  productId: Id,
  productName: z.string(),
  batchId: Id,
  batchNo: z.string(),
  locationId: Id,
  locationName: z.string(),
  /** Positive in, negative out. */
  qty: SignedQty,
  type: MovementType,
  reason: z.string().nullable(),
  refType: MovementRefType,
  refId: Id,
  movedAt: IsoDateTime,
  createdBy: Id.nullable(),
  createdByName: z.string().nullable(),
});
export type StockMovement = z.infer<typeof StockMovement>;

export const MovementListQuery = ListQuery.extend({
  type: MovementType.optional(),
  locationId: Id.optional(),
  batchId: Id.optional(),
});
export type MovementListQuery = z.infer<typeof MovementListQuery>;

/* ---------- Issues (stock leaving to a ward, counter or patient) ---------- */

export const IssueLineInput = z.object({
  productId: Id,
  qty: Qty,
  /** Leave out to let the server pick earliest-expiry-first (FEFO). */
  batchId: Id.optional(),
});
export type IssueLineInput = z.infer<typeof IssueLineInput>;

const IssueHeaderFields = {
  locationId: Id,
  issuedTo: RequiredText(120), // "Ward A", "OPD pharmacy", "Patient #4512"
  purpose: OptionalText(300),
};

export const CreateIssueRequest = z.object({
  ...IssueHeaderFields,
  issuedAt: IsoDateTime.optional(),
  lines: z.array(IssueLineInput).min(1).max(100),
});
export type CreateIssueRequest = z.infer<typeof CreateIssueRequest>;

/** How a requested quantity is split across batches, earliest expiry first. */
export const BatchAllocation = z.object({
  batchId: Id,
  batchNo: z.string(),
  expiryDate: IsoDate,
  expiryStatus: ExpiryStatus,
  qty: Qty,
});
export type BatchAllocation = z.infer<typeof BatchAllocation>;

export const IssuePreviewRequest = z.object({
  locationId: Id,
  lines: z.array(IssueLineInput).min(1).max(100),
});
export type IssuePreviewRequest = z.infer<typeof IssuePreviewRequest>;

export const IssuePreviewLine = z.object({
  productId: Id,
  productName: z.string(),
  requested: z.number().int(),
  available: z.number().int(),
  allocations: z.array(BatchAllocation),
  /** False when there is not enough stock; the issue would be refused. */
  ok: z.boolean(),
  /** Set when an expired batch was skipped or a chosen batch expires within 30 days. */
  warning: z.string().nullable(),
});
export type IssuePreviewLine = z.infer<typeof IssuePreviewLine>;

export const IssuePreviewResponse = z.object({ lines: z.array(IssuePreviewLine) });
export type IssuePreviewResponse = z.infer<typeof IssuePreviewResponse>;

export const Issue = z.object({
  id: Id,
  ...IssueHeaderFields,
  locationName: z.string(),
  purpose: z.string().nullable(),
  issuedAt: IsoDateTime,
  lines: z.array(
    z.object({
      id: Id,
      productId: Id,
      productName: z.string(),
      batchId: Id,
      batchNo: z.string(),
      expiryDate: IsoDate,
      qty: Qty,
    }),
  ),
  ...Timestamps,
});
export type Issue = z.infer<typeof Issue>;

export const IssueListQuery = ListQuery.extend({ locationId: Id.optional() });

/* ---------- Transfers between locations ---------- */

export const CreateTransferRequest = z
  .object({
    fromLocationId: Id,
    toLocationId: Id,
    notes: OptionalText(300),
    lines: z.array(z.object({ batchId: Id, qty: Qty })).min(1).max(100),
  })
  .refine((v) => v.fromLocationId !== v.toLocationId, {
    path: ['toLocationId'],
    message: 'Choose a different destination',
  });
export type CreateTransferRequest = z.infer<typeof CreateTransferRequest>;

export const Transfer = z.object({
  id: Id,
  fromLocationId: Id,
  fromLocationName: z.string(),
  toLocationId: Id,
  toLocationName: z.string(),
  notes: z.string().nullable(),
  createdByName: z.string().nullable(),
  lines: z.array(z.object({ batchId: Id, batchNo: z.string(), productId: Id, productName: z.string(), qty: Qty })),
  ...Timestamps,
});
export type Transfer = z.infer<typeof Transfer>;

/** Transfers in or out of one place. */
export const TransferListQuery = ListQuery.extend({ locationId: Id.optional() });

/* ---------- A product at each place ---------- */

export const ProductPlace = z.object({
  locationId: Id,
  locationName: z.string(),
  locationType: LocationType,
  /** Usable (not expired) stock. */
  onHand: z.number().int(),
  /** Warn when stock here is at or below this. Null: not set. 0: never warn. */
  minLevel: z.number().int().nullable(),
  status: StockStatus,
});
export type ProductPlace = z.infer<typeof ProductPlace>;

export const UpdateProductPlaceRequest = z.object({ minLevel: z.number().int().min(0).max(1_000_000).nullable() });
export type UpdateProductPlaceRequest = z.infer<typeof UpdateProductPlaceRequest>;

/* ---------- Adjustments (need an administrator's approval) ---------- */

export const CreateAdjustmentRequest = z
  .object({
    locationId: Id,
    batchId: Id,
    type: AdjustmentType,
    /** Signed: +5 found, −3 broken. Expire, damage and return must be negative. */
    qtyChange: SignedQty.refine((n) => Math.abs(n) <= 10_000_000, 'This quantity is too big'),
    reason: RequiredText(500),
  })
  .refine((v) => v.type === 'adjust' || v.qtyChange < 0, {
    path: ['qtyChange'],
    message: 'Expired, damaged and returned stock must be a negative change',
  });
export type CreateAdjustmentRequest = z.infer<typeof CreateAdjustmentRequest>;

export const Adjustment = z.object({
  id: Id,
  locationId: Id,
  locationName: z.string(),
  batchId: Id,
  batchNo: z.string(),
  productId: Id,
  productName: z.string(),
  type: AdjustmentType,
  qtyChange: SignedQty,
  reason: z.string(),
  status: ApprovalStatus,
  decidedBy: Id.nullable(),
  decidedAt: IsoDateTime.nullable(),
  decisionNote: z.string().nullable(),
  requestedByName: z.string().nullable(),
  ...Timestamps,
});
export type Adjustment = z.infer<typeof Adjustment>;

export const AdjustmentListQuery = ListQuery.extend({ status: ApprovalStatus.optional() });

export const DecisionNote = z.object({ note: OptionalText(500) });

/* ---------- Stock counts ---------- */

export const StockCountLine = z.object({
  id: Id,
  batchId: Id,
  batchNo: z.string(),
  productId: Id,
  productName: z.string(),
  expiryDate: IsoDate,
  expected: z.number().int().min(0),
  counted: z.number().int().min(0).nullable(),
  difference: z.number().int().nullable(),
});
export type StockCountLine = z.infer<typeof StockCountLine>;

export const StockCount = z.object({
  id: Id,
  locationId: Id,
  locationName: z.string(),
  status: CountStatus,
  notes: z.string().nullable(),
  countedAt: IsoDateTime.nullable(),
  submittedBy: Id.nullable(),
  approvedBy: Id.nullable(),
  approvedAt: IsoDateTime.nullable(),
  lineCount: z.number().int(),
  linesCounted: z.number().int(),
  varianceValue: Money,
  ...Timestamps,
});
export type StockCount = z.infer<typeof StockCount>;

export const StockCountDetail = StockCount.extend({ lines: z.array(StockCountLine) });
export type StockCountDetail = z.infer<typeof StockCountDetail>;

/** Starting a count snapshots expected quantities for every batch at the location. */
export const CreateCountRequest = z.object({
  locationId: Id,
  categoryId: Id.optional(),
  notes: OptionalText(500),
});
export type CreateCountRequest = z.infer<typeof CreateCountRequest>;

export const UpdateCountLinesRequest = z.object({
  lines: z
    .array(z.object({ lineId: Id, counted: z.number().int().min(0).max(10_000_000) }))
    .min(1)
    .max(500),
});
export type UpdateCountLinesRequest = z.infer<typeof UpdateCountLinesRequest>;

export const CountListQuery = ListQuery.extend({
  status: CountStatus.optional(),
  locationId: Id.optional(),
});
