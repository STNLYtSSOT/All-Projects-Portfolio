import { z } from 'zod';
import { ExpiryStatus, ProductForm, StockStatus, SupplierKind, Unit } from '../enums.ts';
import {
  Id,
  IsoDate,
  ListQuery,
  Money,
  OptionalText,
  Phone,
  RequiredText,
  Timestamps,
} from '../primitives.ts';

/* ---------- Products ---------- */

const ProductFields = {
  name: RequiredText(120),
  genericName: OptionalText(120),
  brand: OptionalText(80),
  strength: OptionalText(40), // "500 mg", "250 mg/5 ml"
  form: ProductForm,
  unit: Unit,
  /** Base units per pack as supplied, e.g. 100 tablets per box. */
  packSize: z.number().int().min(1).max(100_000),
  categoryId: Id,
  reorderLevel: z.number().int().min(0).max(1_000_000),
  reorderQty: z.number().int().min(0).max(1_000_000),
  barcode: OptionalText(64),
  isControlled: z.boolean(),
  storageNotes: OptionalText(300),
};

export const Product = z.object({
  id: Id,
  ...ProductFields,
  isActive: z.boolean(),
  ...Timestamps,
});
export type Product = z.infer<typeof Product>;

/** A product row in the catalogue list, with live stock figures. */
export const ProductListItem = Product.extend({
  categoryName: z.string(),
  onHand: z.number().int(),
  /** Usable stock at each place that has some. */
  byLocation: z.array(z.object({ locationId: Id, locationName: z.string(), onHand: z.number().int() })),
  stockValue: Money,
  stockStatus: StockStatus,
  nearestExpiry: IsoDate.nullable(),
  nearestExpiryStatus: ExpiryStatus.nullable(),
});
export type ProductListItem = z.infer<typeof ProductListItem>;

export const ProductListQuery = ListQuery.extend({
  categoryId: Id.optional(),
  /** Figures for one place only: products kept there, with its own minimum deciding the status. */
  locationId: Id.optional(),
  stockStatus: StockStatus.optional(),
  active: z.enum(['true', 'false']).optional(),
});
export type ProductListQuery = z.infer<typeof ProductListQuery>;

export const CreateProductRequest = z.object({
  ...ProductFields,
  isControlled: z.boolean().default(false),
  reorderLevel: ProductFields.reorderLevel.default(0),
  reorderQty: ProductFields.reorderQty.default(0),
  packSize: ProductFields.packSize.default(1),
});
export type CreateProductRequest = z.infer<typeof CreateProductRequest>;

export const UpdateProductRequest = z.object({ ...ProductFields, isActive: z.boolean() }).partial();
export type UpdateProductRequest = z.infer<typeof UpdateProductRequest>;

/* ---------- Suppliers ---------- */

const SupplierFields = {
  name: RequiredText(120),
  kind: SupplierKind,
  phone: Phone.nullable().optional(),
  email: z.email().nullable().optional(),
  address: OptionalText(300),
  /** Ghana Revenue Authority Taxpayer Identification Number. */
  tin: OptionalText(20),
  contactPerson: OptionalText(100),
  notes: OptionalText(1000),
};

export const Supplier = z.object({
  id: Id,
  ...SupplierFields,
  isActive: z.boolean(),
  ...Timestamps,
});
export type Supplier = z.infer<typeof Supplier>;

export const SupplierListItem = Supplier.extend({
  invoiceCount: z.number().int().min(0),
  totalInvoiced: Money,
  totalPaid: Money,
  /** Invoiced minus cleared and pending payments. */
  balance: Money,
  lastInvoiceDate: IsoDate.nullable(),
});
export type SupplierListItem = z.infer<typeof SupplierListItem>;

export const SupplierListQuery = ListQuery.extend({
  kind: SupplierKind.optional(),
  active: z.enum(['true', 'false']).optional(),
  withBalance: z.enum(['true', 'false']).optional(),
});
export type SupplierListQuery = z.infer<typeof SupplierListQuery>;

export const CreateSupplierRequest = z.object(SupplierFields);
export type CreateSupplierRequest = z.infer<typeof CreateSupplierRequest>;

export const UpdateSupplierRequest = z.object({ ...SupplierFields, isActive: z.boolean() }).partial();
export type UpdateSupplierRequest = z.infer<typeof UpdateSupplierRequest>;

/** Statement of account: invoices (debits) and payments (credits) with a running balance. */
export const SupplierStatementEntry = z.object({
  date: IsoDate,
  kind: z.enum(['invoice', 'payment']),
  refId: Id,
  reference: z.string(), // invoice no., cheque no. or MoMo ref
  description: z.string(),
  debit: Money,
  credit: Money,
  balance: Money,
});
export type SupplierStatementEntry = z.infer<typeof SupplierStatementEntry>;

export const SupplierStatement = z.object({
  supplier: Supplier,
  from: IsoDate.nullable(),
  to: IsoDate.nullable(),
  openingBalance: Money,
  entries: z.array(SupplierStatementEntry),
  closingBalance: Money,
});
export type SupplierStatement = z.infer<typeof SupplierStatement>;

export const DateRangeQuery = z.object({ from: IsoDate.optional(), to: IsoDate.optional() });
