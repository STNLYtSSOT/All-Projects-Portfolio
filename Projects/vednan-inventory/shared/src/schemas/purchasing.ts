/**
 * Invoices (the prototype's three registers in one table) and payments.
 */
import { z } from 'zod';
import { addMoney, lineCosts, toPesewas } from '../money.ts';
import {
  ApprovalStatus,
  InvoiceStatus,
  PaymentMethod,
  PaymentState,
  PaymentStatus,
  Register,
} from '../enums.ts';
import {
  ChequeDate,
  ExpiryDate,
  Id,
  IsoDate,
  IsoDateTime,
  ListQuery,
  Money,
  MOST_MONEY,
  NonNegativeMoney,
  OptionalText,
  PastDate,
  PositiveMoney,
  Qty,
  RequiredText,
  Timestamps,
  TOO_MUCH_MONEY,
  UnitCost,
} from '../primitives.ts';

/* ---------- Payments ---------- */

const PaymentFields = {
  amount: PositiveMoney,
  method: PaymentMethod,
  paidOn: PastDate,
  bankId: Id.nullable().optional(),
  chequeNo: OptionalText(30),
  /** The date written on the cheque. Later than the payment date when it is post-dated. */
  chequeDate: ChequeDate.nullable().optional(),
  momoRef: OptionalText(40),
  /** Bank transfer reference. */
  transferRef: OptionalText(60),
  /** Cheques only: the date the bank cleared it, if it already has. */
  clearedOn: PastDate.nullable().optional(),
  notes: OptionalText(500),
};

type PaymentShape = {
  paidOn: string;
  chequeDate?: string | null;
  clearedOn?: string | null;
  method: z.infer<typeof PaymentMethod>;
  bankId?: string | null;
  chequeNo?: string | null;
  momoRef?: string | null;
};

/** The prototype's rules: cheques need bank + number; MoMo needs a reference. */
function checkPaymentDetails(v: PaymentShape, ctx: z.RefinementCtx, prefix: (string | number)[] = []) {
  if (v.method === 'cheque') {
    if (!v.bankId) ctx.addIssue({ code: 'custom', path: [...prefix, 'bankId'], message: 'Choose the bank' });
    if (!v.chequeNo)
      ctx.addIssue({ code: 'custom', path: [...prefix, 'chequeNo'], message: 'Enter the cheque number' });
    if (v.clearedOn && v.clearedOn < v.paidOn)
      ctx.addIssue({ code: 'custom', path: [...prefix, 'clearedOn'], message: 'This is before the cheque was paid' });
    else if (v.clearedOn && v.chequeDate && v.clearedOn < v.chequeDate)
      ctx.addIssue({ code: 'custom', path: [...prefix, 'clearedOn'], message: 'This is before the date on the cheque' });
  }
  if (v.method === 'momo' && !v.momoRef)
    ctx.addIssue({ code: 'custom', path: [...prefix, 'momoRef'], message: 'Enter the MoMo reference' });
  if (v.method === 'bank_transfer' && !v.bankId)
    ctx.addIssue({ code: 'custom', path: [...prefix, 'bankId'], message: 'Choose the bank' });
}

export const Payment = z.object({
  id: Id,
  invoiceId: Id,
  amount: Money,
  method: PaymentMethod,
  paidOn: IsoDate,
  bankId: Id.nullable(),
  chequeNo: z.string().nullable(),
  chequeDate: IsoDate.nullable(),
  momoRef: z.string().nullable(),
  transferRef: z.string().nullable(),
  notes: z.string().nullable(),
  status: PaymentStatus,
  clearedOn: IsoDate.nullable(),
  voidedAt: IsoDateTime.nullable(),
  voidReason: z.string().nullable(),
  ...Timestamps,
});
export type Payment = z.infer<typeof Payment>;

/** A payment row in the payments and cheques lists, with names for display. */
export const PaymentListItem = Payment.extend({
  bankName: z.string().nullable(),
  supplierId: Id.nullable(),
  supplierName: z.string().nullable(),
  invoiceNo: z.string().nullable(),
  register: Register,
  description: z.string(),
});
export type PaymentListItem = z.infer<typeof PaymentListItem>;

export const PaymentListQuery = ListQuery.extend({
  method: PaymentMethod.optional(),
  status: PaymentStatus.optional(),
  register: Register.optional(),
  supplierId: Id.optional(),
  bankId: Id.optional(),
});
export type PaymentListQuery = z.infer<typeof PaymentListQuery>;

export const ChequeListQuery = ListQuery.extend({
  status: z.enum(['pending', 'cleared', 'bounced', 'voided', 'all']).default('pending'),
  bankId: Id.optional(),
});
export type ChequeListQuery = z.infer<typeof ChequeListQuery>;

/** Payment details without the invoice: used inside the invoice wizard. */
export const PaymentInput = z.object(PaymentFields).superRefine((v, ctx) => checkPaymentDetails(v, ctx));
export type PaymentInput = z.infer<typeof PaymentInput>;

export const CreatePaymentRequest = z
  .object({ invoiceId: Id, ...PaymentFields })
  .superRefine((v, ctx) => checkPaymentDetails(v, ctx));
export type CreatePaymentRequest = z.infer<typeof CreatePaymentRequest>;

export const ClearChequeRequest = z.object({ clearedOn: PastDate });
export type ClearChequeRequest = z.infer<typeof ClearChequeRequest>;

export const BounceChequeRequest = z.object({ reason: RequiredText(500) });
export type BounceChequeRequest = z.infer<typeof BounceChequeRequest>;

/* ---------- Invoices ---------- */

export const InvoiceLine = z.object({
  id: Id,
  invoiceId: Id,
  /** Null for services and for historical purchases imported from the prototype. */
  productId: Id.nullable(),
  productName: z.string().nullable(),
  description: z.string(),
  qty: z.number().int().min(1),
  unitCost: UnitCost,
  lineTotal: Money,
  batchNo: z.string().nullable(),
  expiryDate: IsoDate.nullable(),
  /** Set once the invoice is received and the batch exists. */
  batchId: Id.nullable(),
});
export type InvoiceLine = z.infer<typeof InvoiceLine>;

export const Invoice = z.object({
  id: Id,
  register: Register,
  supplierId: Id.nullable(),
  supplierName: z.string().nullable(),
  invoiceNo: z.string().nullable(),
  invoiceDate: IsoDate,
  status: InvoiceStatus,
  subtotal: Money,
  total: Money,
  amountPaid: Money,
  balance: Money,
  paymentState: PaymentState,
  notes: z.string().nullable(),
  receivedAt: IsoDateTime.nullable(),
  receivedBy: Id.nullable(),
  /** Who recorded the entry; for old-register rows, the name written there. */
  enteredByName: z.string().nullable(),
  receivedIntoLocationId: Id.nullable(),
  voidedAt: IsoDateTime.nullable(),
  voidReason: z.string().nullable(),
  /** True for rows imported from the prototype (no line detail). */
  isHistorical: z.boolean(),
  ...Timestamps,
});
export type Invoice = z.infer<typeof Invoice>;

/** How an entry was paid, as the registers show it (live payments only). */
export const PaymentBrief = z.object({
  id: Id,
  method: PaymentMethod,
  amount: Money,
  bankName: z.string().nullable(),
  chequeNo: z.string().nullable(),
  momoRef: z.string().nullable(),
  transferRef: z.string().nullable(),
  status: PaymentStatus,
  clearedOn: IsoDate.nullable(),
});
export type PaymentBrief = z.infer<typeof PaymentBrief>;

export const InvoiceListItem = Invoice.extend({
  lineCount: z.number().int().min(0),
  /** First line's description, for the register table ("Paracetamol 500mg + 4 more"). */
  summary: z.string(),
  payments: z.array(PaymentBrief),
});
export type InvoiceListItem = z.infer<typeof InvoiceListItem>;

export const InvoiceDetail = Invoice.extend({
  lines: z.array(InvoiceLine),
  payments: z.array(PaymentListItem),
});
export type InvoiceDetail = z.infer<typeof InvoiceDetail>;

export const InvoiceListQuery = ListQuery.extend({
  register: Register.optional(),
  status: InvoiceStatus.optional(),
  paymentState: PaymentState.optional(),
  supplierId: Id.optional(),
  method: PaymentMethod.optional(),
});
export type InvoiceListQuery = z.infer<typeof InvoiceListQuery>;

export const InvoiceLineInput = z.object({
  productId: Id.nullable().optional(),
  description: RequiredText(200),
  qty: Qty,
  /** General items give this or the total. Medication gives only the total, and the server works this out. */
  unitCost: NonNegativeMoney.optional(),
  /** The line's total. With a unit cost as well, it overrides qty × unitCost (a discount) and is flagged in the audit log. */
  lineTotal: NonNegativeMoney.optional(),
  batchNo: OptionalText(40),
  expiryDate: ExpiryDate.nullable().optional(),
});
export type InvoiceLineInput = z.infer<typeof InvoiceLineInput>;

const InvoiceHeaderFields = {
  register: Register,
  supplierId: Id.nullable().optional(),
  invoiceNo: OptionalText(40),
  invoiceDate: PastDate,
  notes: OptionalText(1000),
};

function checkInvoice(
  v: {
    register: z.infer<typeof Register>;
    supplierId?: string | null;
    lines?: z.infer<typeof InvoiceLineInput>[];
    lumpSum?: boolean;
  },
  ctx: z.RefinementCtx,
  partial = false,
) {
  const supplierGiven = !partial || 'supplierId' in v;
  let total = '0';
  v.lines?.forEach((line, i) => {
    if (line.unitCost === undefined && line.lineTotal === undefined) return ctx.addIssue({ code: 'custom', path: ['lines', i, 'lineTotal'], message: 'Enter the amount' });
    // Refinements can run even when a field already failed, so only add up valid amounts.
    if (![line.unitCost, line.lineTotal].every((m) => m === undefined || NonNegativeMoney.safeParse(m).success) || !Qty.safeParse(line.qty).success) return;
    total = addMoney(total, lineCosts(line).lineTotal);
    if (toPesewas(total) > MOST_MONEY * 100) ctx.addIssue({ code: 'custom', path: ['lines', i, 'lineTotal'], message: TOO_MUCH_MONEY });
  });
  if (v.register === 'medication' && supplierGiven && !v.supplierId)
    ctx.addIssue({ code: 'custom', path: ['supplierId'], message: 'Choose the supplier' });
  if (v.lumpSum) {
    if (v.register !== 'medication')
      ctx.addIssue({ code: 'custom', path: ['lumpSum'], message: 'Only medication purchases can be entered as one amount' });
    if (v.lines && (v.lines.length !== 1 || v.lines[0]!.productId || v.lines[0]!.batchNo || v.lines[0]!.expiryDate))
      ctx.addIssue({ code: 'custom', path: ['lines'], message: 'An amount-only purchase has one line and no stock details' });
    return;
  }
  if (v.register === 'service' && v.supplierId) ctx.addIssue({ code: 'custom', path: ['supplierId'], message: 'Services and allowances have no supplier' });
  v.lines?.forEach((line, i) => {
    if (v.register === 'service' && line.productId)
      ctx.addIssue({ code: 'custom', path: ['lines', i, 'productId'], message: 'Services have no product' });
    if (v.register === 'medication') {
      if (!line.productId)
        ctx.addIssue({ code: 'custom', path: ['lines', i, 'productId'], message: 'Choose the product' });
      if (!line.batchNo)
        ctx.addIssue({ code: 'custom', path: ['lines', i, 'batchNo'], message: 'Enter the batch number' });
      if (!line.expiryDate)
        ctx.addIssue({ code: 'custom', path: ['lines', i, 'expiryDate'], message: 'Enter the expiry date' });
    }
  });
}

export const CreateInvoiceRequest = z
  .object({
    ...InvoiceHeaderFields,
    /** Medication recorded as one amount: no products or batches, and no stock is added. */
    lumpSum: z.boolean().default(false),
    lines: z.array(InvoiceLineInput).min(1, 'Add at least one line').max(200),
    /** Receive into stock straight away (skips the draft step). */
    receiveIntoLocationId: Id.nullable().optional(),
    /** Payments made at the same time (wizard step 3); may be part-payments. */
    payments: z.array(PaymentInput).max(10).default([]),
  })
  .superRefine((v, ctx) => {
    checkInvoice(v, ctx);
    if (v.lumpSum && v.receiveIntoLocationId)
      ctx.addIssue({ code: 'custom', path: ['receiveIntoLocationId'], message: 'An amount-only purchase adds no stock' });
    // Refinements can run even when a field already failed, so only total up valid amounts.
    const cents = (m: unknown) => (typeof m === 'string' && Money.safeParse(m).success ? toPesewas(m) : null);
    const lineTotals = v.lines.map((l) => (l.lineTotal !== undefined ? cents(l.lineTotal) : cents(l.unitCost) === null ? null : toPesewas(lineCosts(l).lineTotal)));
    const paidParts = v.payments.map((p) => cents(p.amount));
    if (lineTotals.includes(null) || paidParts.includes(null)) return;
    const total = (lineTotals as number[]).reduce((s, n) => s + n, 0);
    const paid = (paidParts as number[]).reduce((s, n) => s + n, 0);
    if (paid > total)
      ctx.addIssue({ code: 'custom', path: ['payments'], message: 'Payments are more than the invoice total' });
  });
export type CreateInvoiceRequest = z.input<typeof CreateInvoiceRequest>;
export type CreateInvoiceParsed = z.output<typeof CreateInvoiceRequest>;

/** A correction to a payment already on the entry. */
export const PaymentCorrection = z
  .object({
    id: Id,
    ...PaymentFields,
    /** The payment's `updatedAt` when the form was opened. */
    openedAs: IsoDateTime.optional(),
  })
  .superRefine((v, ctx) => checkPaymentDetails(v, ctx));
export type PaymentCorrection = z.infer<typeof PaymentCorrection>;

/**
 * Corrects an entry, saved or received, together with its payments. Deleted entries
 * stay as they are. Changed quantities are posted to stock as corrections.
 */
export const UpdateInvoiceRequest = z
  .object({
    ...InvoiceHeaderFields,
    lumpSum: z.boolean(),
    payments: z.array(PaymentCorrection).max(50),
    lines: z.array(InvoiceLineInput).min(1).max(200),
    /** The entry's `updatedAt` when the form was opened. If someone else changed it since, nothing is saved. */
    openedAs: IsoDateTime,
  })
  .partial()
  .required({ register: true })
  .superRefine((v, ctx) => checkInvoice(v, ctx, true));
export type UpdateInvoiceRequest = z.infer<typeof UpdateInvoiceRequest>;

export const ReceiveInvoiceRequest = z.object({ locationId: Id });
export type ReceiveInvoiceRequest = z.infer<typeof ReceiveInvoiceRequest>;
