/**
 * The API contract: every endpoint under /api/v1 with its method, path, who may call it,
 * and the Zod schemas for params, query, body and response.
 *
 * - The backend registers one Fastify route per entry and validates with these schemas.
 * - The frontend's API client and the MSW mocks are typed and validated from the same entries.
 * Change a shape here and both sides fail to compile until they agree.
 */
import { z } from 'zod';
import type { Permission } from './permissions.ts';
import { ReportName } from './enums.ts';
import { Id, ListQuery, Ok, Paged, ReasonBody } from './primitives.ts';
import * as A from './schemas/auth.ts';
import * as C from './schemas/catalogue.ts';
import * as I from './schemas/insights.ts';
import * as P from './schemas/purchasing.ts';
import * as S from './schemas/settings.ts';
import * as K from './schemas/stock.ts';

export const API_PREFIX = '/api/v1';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/**
 * Who may call an endpoint:
 * - 'public': no session needed (sign-in only)
 * - 'session': any signed-in user
 * - Permission[]: signed in AND the role has at least one of these
 */
export type Access = 'public' | 'session' | readonly Permission[];

export interface Endpoint {
  method: HttpMethod;
  path: string;
  access: Access;
  summary: string;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  response: z.ZodType;
  /** HTTP status on success (200 unless stated). */
  status?: 200 | 201;
}

const def = <const E extends Endpoint>(e: E) => e;

const IdParam = z.object({ id: Id });

export const contract = {
  /* ---------- Auth ---------- */
  login: def({
    method: 'POST',
    path: '/auth/login',
    access: 'public',
    summary: 'Sign in with password (+2FA) or PIN on an approved device. Sets the session cookie.',
    body: A.LoginRequest,
    response: A.Session,
  }),
  logout: def({
    method: 'POST',
    path: '/auth/logout',
    access: 'session',
    summary: 'End the current session.',
    response: Ok,
  }),
  me: def({
    method: 'GET',
    path: '/auth/me',
    access: 'session',
    summary: 'The signed-in user and session timing.',
    response: A.Session,
  }),
  changePin: def({
    method: 'POST',
    path: '/auth/change-pin',
    access: 'session',
    summary: 'Change your own PIN.',
    body: A.ChangePinRequest,
    response: Ok,
  }),
  changePassword: def({
    method: 'POST',
    path: '/auth/change-password',
    access: 'session',
    summary: 'Change your own password (Admin and Manager).',
    body: A.ChangePasswordRequest,
    response: Ok,
  }),
  startMfaSetup: def({
    method: 'POST',
    path: '/auth/mfa/setup',
    access: 'session',
    summary: 'Admin and Manager: get a new authenticator secret to scan. Not active until confirmed.',
    response: A.MfaSetupResponse,
  }),
  confirmMfaSetup: def({
    method: 'POST',
    path: '/auth/mfa/confirm',
    access: 'session',
    summary: 'Confirm the authenticator with a code; turns on 2FA and returns 10 recovery codes (shown once).',
    body: A.MfaConfirmRequest,
    response: A.MfaConfirmResponse,
  }),

  /* ---------- Users and devices ---------- */
  listUsers: def({
    method: 'GET',
    path: '/users',
    // Audit log readers need the names for its "Person" filter.
    access: ['users.manage', 'audit.view'],
    summary: 'All staff accounts.',
    query: A.UserListQuery,
    response: Paged(A.User),
  }),
  createUser: def({
    method: 'POST',
    path: '/users',
    access: ['users.manage'],
    summary: 'Create an account with a first password (Admin and Manager); PIN roles get a one-time PIN back.',
    body: A.CreateUserRequest,
    response: A.CreateUserResponse,
    status: 201,
  }),
  updateUser: def({
    method: 'PATCH',
    path: '/users/:id',
    access: ['users.manage'],
    summary: 'Rename, change email or role.',
    params: IdParam,
    body: A.UpdateUserRequest,
    response: A.User,
  }),
  disableUser: def({
    method: 'POST',
    path: '/users/:id/disable',
    access: ['users.manage'],
    summary: 'Remove someone’s access, with a reason, and end their sessions at once. History is kept. Never your own or the last administrator’s.',
    params: IdParam,
    body: ReasonBody,
    response: A.User,
  }),
  enableUser: def({
    method: 'POST',
    path: '/users/:id/enable',
    access: ['users.manage'],
    summary: 'Give access back.',
    params: IdParam,
    response: A.User,
  }),
  resetUserSecret: def({
    method: 'POST',
    path: '/users/:id/reset-pin',
    access: ['users.manage'],
    summary: 'Set a new password for someone else (or, for PIN roles, issue a one-time PIN) and unlock. They choose their own at the next sign-in.',
    params: IdParam,
    body: A.ResetSecretRequest,
    response: A.ResetSecretResponse,
  }),
  listDevices: def({
    method: 'GET',
    path: '/devices',
    access: ['devices.manage'],
    summary: 'Devices that asked for, or have, PIN sign-in approval.',
    query: ListQuery,
    response: Paged(A.Device),
  }),
  approveDevice: def({
    method: 'POST',
    path: '/devices/:id/approve',
    access: ['devices.manage'],
    summary: 'Allow PIN sign-in from this device.',
    params: IdParam,
    response: A.Device,
  }),
  revokeDevice: def({
    method: 'POST',
    path: '/devices/:id/revoke',
    access: ['devices.manage'],
    summary: 'Withdraw PIN sign-in from this device.',
    params: IdParam,
    response: A.Device,
  }),

  /* ---------- Products ---------- */
  listProducts: def({
    method: 'GET',
    path: '/products',
    access: ['stock.view'],
    summary: 'Catalogue with live stock on hand and status.',
    query: C.ProductListQuery,
    response: Paged(C.ProductListItem),
  }),
  createProduct: def({
    method: 'POST',
    path: '/products',
    access: ['catalogue.manage'],
    summary: 'Add a product to the catalogue.',
    body: C.CreateProductRequest,
    response: C.Product,
    status: 201,
  }),
  getProduct: def({
    method: 'GET',
    path: '/products/:id',
    access: ['stock.view'],
    summary: 'One product with live stock.',
    params: IdParam,
    response: C.ProductListItem,
  }),
  updateProduct: def({
    method: 'PATCH',
    path: '/products/:id',
    access: ['catalogue.manage'],
    summary: 'Edit or deactivate a product.',
    params: IdParam,
    body: C.UpdateProductRequest,
    response: C.Product,
  }),
  listProductBatches: def({
    method: 'GET',
    path: '/products/:id/batches',
    access: ['stock.view'],
    summary: 'Batches of a product, earliest expiry first.',
    params: IdParam,
    query: z.object({ includeEmpty: z.enum(['true', 'false']).optional() }),
    response: z.array(K.BatchWithStock),
  }),
  listProductMovements: def({
    method: 'GET',
    path: '/products/:id/movements',
    access: ['stock.view'],
    summary: 'Movement history of a product, newest first.',
    params: IdParam,
    query: K.MovementListQuery,
    response: Paged(K.StockMovement),
  }),
  listProductPlaces: def({
    method: 'GET',
    path: '/products/:id/places',
    access: ['stock.view'],
    summary: 'Usable stock and the minimum level at each open place.',
    params: IdParam,
    response: z.array(K.ProductPlace),
  }),
  updateProductPlace: def({
    method: 'PATCH',
    path: '/products/:id/places/:locationId',
    access: ['catalogue.manage'],
    summary: 'Set the minimum level a place should keep (null clears it, 0 turns its warning off).',
    params: z.object({ id: Id, locationId: Id }),
    body: K.UpdateProductPlaceRequest,
    response: z.array(K.ProductPlace),
  }),

  /* ---------- Suppliers ---------- */
  listSuppliers: def({
    method: 'GET',
    path: '/suppliers',
    access: ['suppliers.view'],
    summary: 'Suppliers with totals and outstanding balance.',
    query: C.SupplierListQuery,
    response: Paged(C.SupplierListItem),
  }),
  createSupplier: def({
    method: 'POST',
    path: '/suppliers',
    access: ['suppliers.manage'],
    summary: 'Add a supplier.',
    body: C.CreateSupplierRequest,
    response: C.Supplier,
    status: 201,
  }),
  getSupplier: def({
    method: 'GET',
    path: '/suppliers/:id',
    access: ['suppliers.view'],
    summary: 'One supplier with totals.',
    params: IdParam,
    response: C.SupplierListItem,
  }),
  updateSupplier: def({
    method: 'PATCH',
    path: '/suppliers/:id',
    access: ['suppliers.manage'],
    summary: 'Edit or archive a supplier.',
    params: IdParam,
    body: C.UpdateSupplierRequest,
    response: C.Supplier,
  }),
  supplierStatement: def({
    method: 'GET',
    path: '/suppliers/:id/statement',
    access: ['suppliers.view'],
    summary: 'Invoices and payments with running balance.',
    params: IdParam,
    query: C.DateRangeQuery,
    response: C.SupplierStatement,
  }),

  /* ---------- Invoices (all three registers) ---------- */
  listInvoices: def({
    method: 'GET',
    path: '/invoices',
    access: ['invoices.view'],
    summary: 'Registers: filter by register=medication|general|service.',
    query: P.InvoiceListQuery,
    response: Paged(P.InvoiceListItem),
  }),
  createInvoice: def({
    method: 'POST',
    path: '/invoices',
    access: ['invoices.receive', 'purchases.record', 'services.record'],
    summary:
      'Record an invoice or service with lines and optional payments; optionally receive into stock at once. lumpSum records medication as one amount, with no stock.',
    body: P.CreateInvoiceRequest,
    response: P.InvoiceDetail,
    status: 201,
  }),
  getInvoice: def({
    method: 'GET',
    path: '/invoices/:id',
    access: ['invoices.view'],
    summary: 'Invoice with lines and payments.',
    params: IdParam,
    response: P.InvoiceDetail,
  }),
  updateInvoice: def({
    method: 'PATCH',
    path: '/invoices/:id',
    access: ['invoices.receive', 'purchases.record', 'services.record'],
    summary: 'Correct an entry and its payments, saved or received. The audit log keeps the old and new values; stock already issued is protected.',
    params: IdParam,
    body: P.UpdateInvoiceRequest,
    response: P.InvoiceDetail,
  }),
  receiveInvoice: def({
    method: 'POST',
    path: '/invoices/:id/receive',
    access: ['invoices.receive'],
    summary: 'Create batches and receive movements for every product line.',
    params: IdParam,
    body: P.ReceiveInvoiceRequest,
    response: P.InvoiceDetail,
  }),
  deleteInvoice: def({
    method: 'POST',
    path: '/invoices/:id/delete',
    access: ['records.delete'],
    summary: 'Delete an entry with its payments, giving a reason. Its stock is taken back out, so it is refused once any was issued or moved. The entry is hidden, not erased.',
    params: IdParam,
    body: ReasonBody,
    response: P.InvoiceDetail,
  }),
  restoreInvoice: def({
    method: 'POST',
    path: '/invoices/:id/restore',
    access: ['records.delete'],
    summary: 'Bring back a deleted entry, with the payments and stock that went with it.',
    params: IdParam,
    response: P.InvoiceDetail,
  }),

  /* ---------- Payments and cheques ---------- */
  listPayments: def({
    method: 'GET',
    path: '/payments',
    access: ['payments.view'],
    summary: 'All payments, filterable by method, status, register and supplier. Deleted ones only with status=voided.',
    query: P.PaymentListQuery,
    response: Paged(P.PaymentListItem),
  }),
  createPayment: def({
    method: 'POST',
    path: '/payments',
    access: ['payments.record'],
    summary: 'Record a (part-)payment against an invoice.',
    body: P.CreatePaymentRequest,
    response: P.PaymentListItem,
    status: 201,
  }),
  clearCheque: def({
    method: 'POST',
    path: '/payments/:id/clear',
    access: ['cheques.clear'],
    summary: 'Mark a pending cheque as cleared on a date.',
    params: IdParam,
    body: P.ClearChequeRequest,
    response: P.PaymentListItem,
  }),
  bounceCheque: def({
    method: 'POST',
    path: '/payments/:id/bounce',
    access: ['cheques.clear'],
    summary: 'Mark a pending cheque as bounced; the invoice balance goes back up.',
    params: IdParam,
    body: P.BounceChequeRequest,
    response: P.PaymentListItem,
  }),
  deletePayment: def({
    method: 'POST',
    path: '/payments/:id/delete',
    access: ['records.delete'],
    summary: 'Delete a payment recorded in error, giving a reason. The amount is owed again. The payment is hidden, not erased.',
    params: IdParam,
    body: ReasonBody,
    response: P.PaymentListItem,
  }),
  restorePayment: def({
    method: 'POST',
    path: '/payments/:id/restore',
    access: ['records.delete'],
    summary: 'Bring back a deleted payment, if the entry still has room for it.',
    params: IdParam,
    response: P.PaymentListItem,
  }),
  listCheques: def({
    method: 'GET',
    path: '/cheques',
    access: ['payments.view'],
    summary: 'Cheques across all registers: status=pending|cleared|bounced|all, or voided for deleted ones.',
    query: P.ChequeListQuery,
    response: Paged(P.PaymentListItem),
  }),

  /* ---------- Stock ---------- */
  listStock: def({
    method: 'GET',
    path: '/stock',
    access: ['stock.view'],
    summary: 'On hand by product, batch and location.',
    query: K.StockQuery,
    response: Paged(K.StockLevel),
  }),
  listMovements: def({
    method: 'GET',
    path: '/stock/movements',
    access: ['stock.view'],
    summary: 'The stock ledger, newest first.',
    query: K.MovementListQuery,
    response: Paged(K.StockMovement),
  }),
  previewIssue: def({
    method: 'POST',
    path: '/issues/preview',
    access: ['stock.move'],
    summary: 'Show which batches an issue would take (earliest expiry first) without saving.',
    body: K.IssuePreviewRequest,
    response: K.IssuePreviewResponse,
  }),
  listIssues: def({
    method: 'GET',
    path: '/issues',
    access: ['stock.view'],
    summary: 'Issues, newest first.',
    query: K.IssueListQuery,
    response: Paged(K.Issue),
  }),
  createIssue: def({
    method: 'POST',
    path: '/issues',
    access: ['stock.move'],
    summary: 'Issue stock; refused with INSUFFICIENT_STOCK if any line cannot be met.',
    body: K.CreateIssueRequest,
    response: K.Issue,
    status: 201,
  }),
  listTransfers: def({
    method: 'GET',
    path: '/transfers',
    access: ['stock.view'],
    summary: 'Stock moved between places, newest first.',
    query: K.TransferListQuery,
    response: Paged(K.Transfer),
  }),
  createTransfer: def({
    method: 'POST',
    path: '/transfers',
    access: ['stock.move'],
    summary: 'Move batches between locations.',
    body: K.CreateTransferRequest,
    response: K.Transfer,
    status: 201,
  }),
  listAdjustments: def({
    method: 'GET',
    path: '/adjustments',
    access: ['adjustments.request', 'adjustments.approve'],
    summary: 'Adjustment requests; status=pending for the approval queue.',
    query: K.AdjustmentListQuery,
    response: Paged(K.Adjustment),
  }),
  createAdjustment: def({
    method: 'POST',
    path: '/adjustments',
    access: ['adjustments.request', 'adjustments.approve'],
    summary: 'Request an adjustment (expired, damaged, returned, found). Needs approval.',
    body: K.CreateAdjustmentRequest,
    response: K.Adjustment,
    status: 201,
  }),
  approveAdjustment: def({
    method: 'POST',
    path: '/adjustments/:id/approve',
    access: ['adjustments.approve'],
    summary: 'Approve: posts the movement. Cannot approve your own request.',
    params: IdParam,
    body: K.DecisionNote,
    response: K.Adjustment,
  }),
  rejectAdjustment: def({
    method: 'POST',
    path: '/adjustments/:id/reject',
    access: ['adjustments.approve'],
    summary: 'Reject with a note.',
    params: IdParam,
    body: K.DecisionNote,
    response: K.Adjustment,
  }),

  /* ---------- Stock counts ---------- */
  listCounts: def({
    method: 'GET',
    path: '/counts',
    access: ['counts.record', 'adjustments.approve'],
    summary: 'Stock counts, newest first.',
    query: K.CountListQuery,
    response: Paged(K.StockCount),
  }),
  createCount: def({
    method: 'POST',
    path: '/counts',
    access: ['counts.record'],
    summary: 'Start a count: snapshots expected quantities at a location.',
    body: K.CreateCountRequest,
    response: K.StockCountDetail,
    status: 201,
  }),
  getCount: def({
    method: 'GET',
    path: '/counts/:id',
    access: ['counts.record', 'adjustments.approve'],
    summary: 'A count with its lines.',
    params: IdParam,
    response: K.StockCountDetail,
  }),
  updateCountLines: def({
    method: 'PATCH',
    path: '/counts/:id/lines',
    access: ['counts.record'],
    summary: 'Enter counted quantities (draft counts only).',
    params: IdParam,
    body: K.UpdateCountLinesRequest,
    response: K.StockCountDetail,
  }),
  submitCount: def({
    method: 'POST',
    path: '/counts/:id/submit',
    access: ['counts.record'],
    summary: 'Submit for approval; every line must be counted.',
    params: IdParam,
    response: K.StockCountDetail,
  }),
  approveCount: def({
    method: 'POST',
    path: '/counts/:id/approve',
    access: ['adjustments.approve'],
    summary: 'Approve: differences post as adjust movements.',
    params: IdParam,
    body: K.DecisionNote,
    response: K.StockCountDetail,
  }),
  rejectCount: def({
    method: 'POST',
    path: '/counts/:id/reject',
    access: ['adjustments.approve'],
    summary: 'Send a count back to draft with a note.',
    params: IdParam,
    body: K.DecisionNote,
    response: K.StockCountDetail,
  }),

  /* ---------- Alerts, dashboard, reports, audit ---------- */
  lowStockAlerts: def({
    method: 'GET',
    path: '/alerts/low-stock',
    access: ['stock.view'],
    summary: 'Products at or below reorder level, with a suggested order quantity.',
    response: z.array(I.LowStockAlert),
  }),
  placeStockAlerts: def({
    method: 'GET',
    path: '/alerts/places',
    access: ['stock.view'],
    summary: 'Places running low or out of a product, and where it could be moved from.',
    response: z.array(I.PlaceStockAlert),
  }),
  expiringAlerts: def({
    method: 'GET',
    path: '/alerts/expiring',
    access: ['stock.view'],
    summary: 'Batches with stock expiring within ?days (default 90), plus expired.',
    query: I.ExpiringQuery,
    response: z.array(I.ExpiryAlert),
  }),
  phoneAlerts: def({
    method: 'GET',
    path: '/alerts/phone',
    access: ['stock.view'],
    summary: 'Whether this phone or computer gets new alerts as notifications, and the key it needs for them.',
    query: I.PhoneAlertsQuery,
    response: I.PhoneAlertsStatus,
  }),
  turnOnPhoneAlerts: def({
    method: 'POST',
    path: '/alerts/phone',
    access: ['stock.view'],
    summary: 'Send new alerts to this phone or computer from now on, also when the app is closed.',
    body: I.PhoneAlertsRequest,
    response: Ok,
  }),
  turnOffPhoneAlerts: def({
    method: 'POST',
    path: '/alerts/phone/off',
    access: ['stock.view'],
    summary: 'Stop sending alerts to this phone or computer.',
    body: I.ThisPhoneRequest,
    response: Ok,
  }),
  testPhoneAlerts: def({
    method: 'POST',
    path: '/alerts/phone/test',
    access: ['stock.view'],
    summary: 'Send one test notification to this phone or computer.',
    body: I.ThisPhoneRequest,
    response: Ok,
  }),
  dashboardSummary: def({
    method: 'GET',
    path: '/dashboard/summary',
    access: ['dashboard.view'],
    summary: 'Everything the dashboard shows, in one call.',
    response: I.DashboardSummary,
  }),
  getReport: def({
    method: 'GET',
    path: '/reports/:name',
    access: ['reports.export', 'reports.export_stock_only'],
    summary: 'A report as JSON, or as a file with format=xlsx|pdf. Storekeepers get stock reports only.',
    params: z.object({ name: ReportName }),
    query: I.ReportQuery,
    response: I.Report,
  }),
  registerBook: def({
    method: 'GET',
    path: '/register-book',
    access: ['reports.export'],
    summary: 'All three registers with payment details and summaries, as JSON or one file with format=xlsx|pdf.',
    query: I.RegisterBookQuery,
    response: I.RegisterBook,
  }),
  listAudit: def({
    method: 'GET',
    path: '/audit',
    access: ['audit.view'],
    summary: 'The audit log, newest first.',
    query: I.AuditQuery,
    response: Paged(I.AuditEntry),
  }),

  /* ---------- Settings and reference lists ---------- */
  getSettings: def({
    method: 'GET',
    path: '/settings',
    access: 'session',
    summary: 'Clinic details and thresholds (everyone needs the clinic name and warning days).',
    response: S.Settings,
  }),
  updateSettings: def({
    method: 'PATCH',
    path: '/settings',
    access: ['settings.manage'],
    summary: 'Change clinic details and thresholds.',
    body: S.UpdateSettingsRequest,
    response: S.Settings,
  }),
  listBanks: def({
    method: 'GET',
    path: '/banks',
    access: 'session',
    summary: 'Banks for cheque and transfer forms.',
    response: z.array(S.Bank),
  }),
  createBank: def({
    method: 'POST',
    path: '/banks',
    access: ['settings.manage'],
    summary: 'Add a bank.',
    body: S.CreateBankRequest,
    response: S.Bank,
    status: 201,
  }),
  updateBank: def({
    method: 'PATCH',
    path: '/banks/:id',
    access: ['settings.manage'],
    summary: 'Rename or hide a bank.',
    params: IdParam,
    body: S.UpdateBankRequest,
    response: S.Bank,
  }),
  listCategories: def({
    method: 'GET',
    path: '/categories',
    access: 'session',
    summary: 'Product and spend categories.',
    response: z.array(S.Category),
  }),
  createCategory: def({
    method: 'POST',
    path: '/categories',
    access: ['catalogue.manage'],
    summary: 'Add a category.',
    body: S.CreateCategoryRequest,
    response: S.Category,
    status: 201,
  }),
  updateCategory: def({
    method: 'PATCH',
    path: '/categories/:id',
    access: ['catalogue.manage'],
    summary: 'Rename or hide a category.',
    params: IdParam,
    body: S.UpdateCategoryRequest,
    response: S.Category,
  }),
  listLocations: def({
    method: 'GET',
    path: '/locations',
    access: 'session',
    summary: 'Stores, pharmacy, wards.',
    response: z.array(S.Location),
  }),
  createLocation: def({
    method: 'POST',
    path: '/locations',
    access: ['catalogue.manage'],
    summary: 'Add a location.',
    body: S.CreateLocationRequest,
    response: S.Location,
    status: 201,
  }),
  updateLocation: def({
    method: 'PATCH',
    path: '/locations/:id',
    access: ['catalogue.manage'],
    summary: 'Rename or hide a location.',
    params: IdParam,
    body: S.UpdateLocationRequest,
    response: S.Location,
  }),
} as const satisfies Record<string, Endpoint>;

export type Contract = typeof contract;
export type EndpointName = keyof Contract;

type InferOr<T, Fallback> = T extends z.ZodType ? z.input<T> : Fallback;
type OutputOr<T, Fallback> = T extends z.ZodType ? z.output<T> : Fallback;

/** What the caller sends (before defaults are applied). */
export type ParamsOf<N extends EndpointName> = InferOr<Contract[N] extends { params: infer P } ? P : never, never>;
export type QueryOf<N extends EndpointName> = InferOr<Contract[N] extends { query: infer Q } ? Q : never, never>;
export type BodyOf<N extends EndpointName> = InferOr<Contract[N] extends { body: infer B } ? B : never, never>;
/** What the server receives after validation (defaults applied). */
export type ParsedBodyOf<N extends EndpointName> = OutputOr<Contract[N] extends { body: infer B } ? B : never, never>;
export type ParsedQueryOf<N extends EndpointName> = OutputOr<Contract[N] extends { query: infer Q } ? Q : never, never>;
export type ResponseOf<N extends EndpointName> = z.output<Contract[N]['response']>;

/** Fill ":id"-style placeholders: buildPath('/products/:id', { id }) → "/products/…". */
export function buildPath(path: string, params: Record<string, string> = {}): string {
  return path.replace(/:([a-zA-Z]+)/g, (_, key: string) => {
    const value = params[key];
    if (value === undefined) throw new Error(`Missing path param "${key}" for ${path}`);
    return encodeURIComponent(value);
  });
}

/** Path parameter names in a contract path. */
export function pathParamNames(path: string): string[] {
  return [...path.matchAll(/:([a-zA-Z]+)/g)].map((m) => m[1] as string);
}
