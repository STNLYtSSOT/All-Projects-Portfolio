# API contract

Generated from `shared/src/contract.ts` by `npm run docs -w shared`. Do not edit by hand.

All routes are under `/api/v1`. Lists take `?page&limit&q&from&to&sort` and return `{ data, page, limit, total }`. Errors return `{ error: { code, message, fields? } }`. Money is a decimal string in GH₵ ("1250.50").

80 endpoints.

## /auth

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `login` | POST | `/auth/login` | Public | Sign in with password (+2FA) or PIN on an approved device. Sets the session cookie. |
| `logout` | POST | `/auth/logout` | Any signed-in user | End the current session. |
| `me` | GET | `/auth/me` | Any signed-in user | The signed-in user and session timing. |
| `changePin` | POST | `/auth/change-pin` | Any signed-in user | Change your own PIN. |
| `changePassword` | POST | `/auth/change-password` | Any signed-in user | Change your own password (Admin and Manager). |
| `startMfaSetup` | POST | `/auth/mfa/setup` | Any signed-in user | Admin and Manager: get a new authenticator secret to scan. Not active until confirmed. |
| `confirmMfaSetup` | POST | `/auth/mfa/confirm` | Any signed-in user | Confirm the authenticator with a code; turns on 2FA and returns 10 recovery codes (shown once). |

## /users

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listUsers` | GET | `/users` | `users.manage` or `audit.view` | All staff accounts. |
| `createUser` | POST | `/users` | `users.manage` | Create an account; returns a one-time PIN or password. |
| `updateUser` | PATCH | `/users/:id` | `users.manage` | Rename, change email or role. |
| `disableUser` | POST | `/users/:id/disable` | `users.manage` | Disable an account and end its sessions. History is kept. |
| `enableUser` | POST | `/users/:id/enable` | `users.manage` | Re-enable a disabled account. |
| `resetUserSecret` | POST | `/users/:id/reset-pin` | `users.manage` | Issue a new one-time PIN (or password for Admin/Manager) and unlock. |

## /devices

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listDevices` | GET | `/devices` | `devices.manage` | Devices that asked for, or have, PIN sign-in approval. |
| `approveDevice` | POST | `/devices/:id/approve` | `devices.manage` | Allow PIN sign-in from this device. |
| `revokeDevice` | POST | `/devices/:id/revoke` | `devices.manage` | Withdraw PIN sign-in from this device. |

## /products

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listProducts` | GET | `/products` | `stock.view` | Catalogue with live stock on hand and status. |
| `createProduct` | POST | `/products` | `catalogue.manage` | Add a product to the catalogue. |
| `getProduct` | GET | `/products/:id` | `stock.view` | One product with live stock. |
| `updateProduct` | PATCH | `/products/:id` | `catalogue.manage` | Edit or deactivate a product. |
| `listProductBatches` | GET | `/products/:id/batches` | `stock.view` | Batches of a product, earliest expiry first. |
| `listProductMovements` | GET | `/products/:id/movements` | `stock.view` | Movement history of a product, newest first. |
| `listProductPlaces` | GET | `/products/:id/places` | `stock.view` | Usable stock and the minimum level at each open place. |
| `updateProductPlace` | PATCH | `/products/:id/places/:locationId` | `catalogue.manage` | Set the minimum level a place should keep (null clears it, 0 turns its warning off). |

## /suppliers

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listSuppliers` | GET | `/suppliers` | `suppliers.view` | Suppliers with totals and outstanding balance. |
| `createSupplier` | POST | `/suppliers` | `suppliers.manage` | Add a supplier. |
| `getSupplier` | GET | `/suppliers/:id` | `suppliers.view` | One supplier with totals. |
| `updateSupplier` | PATCH | `/suppliers/:id` | `suppliers.manage` | Edit or archive a supplier. |
| `supplierStatement` | GET | `/suppliers/:id/statement` | `suppliers.view` | Invoices and payments with running balance. |

## /invoices

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listInvoices` | GET | `/invoices` | `invoices.view` | Registers: filter by register=medication|general|service. |
| `createInvoice` | POST | `/invoices` | `invoices.receive` or `purchases.record` or `services.record` | Record an invoice or service with lines and optional payments; optionally receive into stock at once. lumpSum records medication as one amount, with no stock. |
| `getInvoice` | GET | `/invoices/:id` | `invoices.view` | Invoice with lines and payments. |
| `updateInvoice` | PATCH | `/invoices/:id` | `invoices.receive` or `purchases.record` or `services.record` | Correct an entry and its payments, saved or received. The audit log keeps the old and new values; stock already issued is protected. |
| `receiveInvoice` | POST | `/invoices/:id/receive` | `invoices.receive` | Create batches and receive movements for every product line. |
| `requestInvoiceVoid` | POST | `/invoices/:id/void-request` | `voids.request` | Ask for an entry to be voided, with a reason. Nothing changes until another administrator approves. |

## /payments

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listPayments` | GET | `/payments` | `payments.view` | All payments, filterable by method, status, register and supplier. |
| `createPayment` | POST | `/payments` | `payments.record` | Record a (part-)payment against an invoice. |
| `clearCheque` | POST | `/payments/:id/clear` | `cheques.clear` | Mark a pending cheque as cleared on a date. |
| `bounceCheque` | POST | `/payments/:id/bounce` | `cheques.clear` | Mark a pending cheque as bounced; the invoice balance goes back up. |
| `requestPaymentVoid` | POST | `/payments/:id/void-request` | `voids.request` | Ask for a payment recorded in error to be voided. Nothing changes until another administrator approves. |

## /cheques

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listCheques` | GET | `/cheques` | `payments.view` | Cheques across all registers: status=pending|cleared|bounced|all. |

## /void-requests

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listVoidRequests` | GET | `/void-requests` | `voids.request` or `records.void` | Requests to void an entry or payment; status=pending for the approval queue. |
| `approveVoidRequest` | POST | `/void-requests/:id/approve` | `records.void` | Approve: voids the record, and takes back its stock if none was issued. Cannot approve your own request. |
| `rejectVoidRequest` | POST | `/void-requests/:id/reject` | `records.void` | Reject with a note; the record stays as it is. |

## /stock

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listStock` | GET | `/stock` | `stock.view` | On hand by product, batch and location. |
| `listMovements` | GET | `/stock/movements` | `stock.view` | The stock ledger, newest first. |

## /issues

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `previewIssue` | POST | `/issues/preview` | `stock.move` | Show which batches an issue would take (earliest expiry first) without saving. |
| `listIssues` | GET | `/issues` | `stock.view` | Issues, newest first. |
| `createIssue` | POST | `/issues` | `stock.move` | Issue stock; refused with INSUFFICIENT_STOCK if any line cannot be met. |

## /transfers

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listTransfers` | GET | `/transfers` | `stock.view` | Stock moved between places, newest first. |
| `createTransfer` | POST | `/transfers` | `stock.move` | Move batches between locations. |

## /adjustments

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listAdjustments` | GET | `/adjustments` | `adjustments.request` or `adjustments.approve` | Adjustment requests; status=pending for the approval queue. |
| `createAdjustment` | POST | `/adjustments` | `adjustments.request` or `adjustments.approve` | Request an adjustment (expired, damaged, returned, found). Needs approval. |
| `approveAdjustment` | POST | `/adjustments/:id/approve` | `adjustments.approve` | Approve: posts the movement. Cannot approve your own request. |
| `rejectAdjustment` | POST | `/adjustments/:id/reject` | `adjustments.approve` | Reject with a note. |

## /counts

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listCounts` | GET | `/counts` | `counts.record` or `adjustments.approve` | Stock counts, newest first. |
| `createCount` | POST | `/counts` | `counts.record` | Start a count: snapshots expected quantities at a location. |
| `getCount` | GET | `/counts/:id` | `counts.record` or `adjustments.approve` | A count with its lines. |
| `updateCountLines` | PATCH | `/counts/:id/lines` | `counts.record` | Enter counted quantities (draft counts only). |
| `submitCount` | POST | `/counts/:id/submit` | `counts.record` | Submit for approval; every line must be counted. |
| `approveCount` | POST | `/counts/:id/approve` | `adjustments.approve` | Approve: differences post as adjust movements. |
| `rejectCount` | POST | `/counts/:id/reject` | `adjustments.approve` | Send a count back to draft with a note. |

## /alerts

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `lowStockAlerts` | GET | `/alerts/low-stock` | `stock.view` | Products at or below reorder level, with a suggested order quantity. |
| `placeStockAlerts` | GET | `/alerts/places` | `stock.view` | Places running low or out of a product, and where it could be moved from. |
| `expiringAlerts` | GET | `/alerts/expiring` | `stock.view` | Batches with stock expiring within ?days (default 90), plus expired. |

## /dashboard

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `dashboardSummary` | GET | `/dashboard/summary` | `dashboard.view` | Everything the dashboard shows, in one call. |

## /reports

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `getReport` | GET | `/reports/:name` | `reports.export` or `reports.export_stock_only` | A report as JSON, or as a file with format=xlsx|pdf. Storekeepers get stock reports only. |

## /register-book

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `registerBook` | GET | `/register-book` | `reports.export` | All three registers with payment details and summaries, as JSON or one file with format=xlsx|pdf. |

## /audit

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listAudit` | GET | `/audit` | `audit.view` | The audit log, newest first. |

## /settings

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `getSettings` | GET | `/settings` | Any signed-in user | Clinic details and thresholds (everyone needs the clinic name and warning days). |
| `updateSettings` | PATCH | `/settings` | `settings.manage` | Change clinic details and thresholds. |

## /banks

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listBanks` | GET | `/banks` | Any signed-in user | Banks for cheque and transfer forms. |
| `createBank` | POST | `/banks` | `settings.manage` | Add a bank. |
| `updateBank` | PATCH | `/banks/:id` | `settings.manage` | Rename or hide a bank. |

## /categories

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listCategories` | GET | `/categories` | Any signed-in user | Product and spend categories. |
| `createCategory` | POST | `/categories` | `catalogue.manage` | Add a category. |
| `updateCategory` | PATCH | `/categories/:id` | `catalogue.manage` | Rename or hide a category. |

## /locations

| Name | Method | Path | Who | What |
| --- | --- | --- | --- | --- |
| `listLocations` | GET | `/locations` | Any signed-in user | Stores, pharmacy, wards. |
| `createLocation` | POST | `/locations` | `catalogue.manage` | Add a location. |
| `updateLocation` | PATCH | `/locations/:id` | `catalogue.manage` | Rename or hide a location. |
