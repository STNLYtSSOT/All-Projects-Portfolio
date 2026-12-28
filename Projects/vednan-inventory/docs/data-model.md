# Data model

Source of truth: `backend/src/db/schema.ts` (Drizzle) and `backend/drizzle/*.sql` (migrations).
The API shapes are in `shared/src/` and listed in [api-contract.md](api-contract.md).

## Principles

- **Stock is a ledger.** `stock_movements` is append-only. `stock_levels` (on hand per batch and location) is kept current by a trigger; nobody types a stock figure.
- **Money** is `numeric(14,2)` in GH₵, sent over the API as a decimal string ("1250.50") and added in pesewas (`shared/src/money.ts`), never as floats.
- **Ids** are UUIDs. Every table has `created_at`, `updated_at`, `created_by`.
- **Enums** are defined once in `shared/src/enums.ts` and reused by Postgres, the API and the UI.

## Tables (23)

| Area | Tables |
| --- | --- |
| People and access | `users`, `sessions`, `devices` |
| Reference data | `locations`, `categories`, `banks`, `settings` |
| Catalogue | `products`, `suppliers` |
| Purchasing | `invoices` (the three registers: medication, general, service), `invoice_lines`, `payments` |
| Stock | `batches`, `stock_movements`, `stock_levels`, `issues`, `issue_lines`, `transfers`, `transfer_lines`, `location_minimums`, `stock_adjustments`, `stock_counts`, `stock_count_lines` |
| Audit | `audit_log` |

## Rules Postgres enforces (`drizzle/0001_rules.sql` + checks)

| Rule | How |
| --- | --- |
| No batch goes below zero at a location | Trigger on `stock_movements` insert → `INSUFFICIENT_STOCK` |
| Ledger and audit log cannot be edited or deleted, even by Admin | Triggers → `APPEND_ONLY` |
| Movement direction matches its type (issue is negative, receive positive) | Check constraint |
| Invoice total equals its lines when received | Trigger → `INVALID_STATE` |
| Received invoices can be corrected, but at commit the total must equal the lines and cover the payments; deleted ones (status `voided`) are frozen, and a restore may only undo the deletion | Triggers (deferred) |
| A correction changes stock with a new `adjust` movement for the difference, never by editing the ledger, and cannot take back stock already issued | API, then triggers → `INSUFFICIENT_STOCK` |
| Cheques need bank + number; transfers need a bank; a MoMo reference is optional | Check constraints |
| Live payments never exceed the invoice total; payments are never deleted | Deferred trigger; delete trigger |
| Nobody approves their own adjustment or stock count | Check constraints |
| Admin and Manager accounts must have a password | Check constraint |
| Unique: username, supplier name per kind, invoice no. per supplier, batch no. per product, cheque no. per bank | Unique indexes |

`backend/test/schema.test.ts` runs the real migrations on an in-process Postgres (PGlite) and proves each rule.

## Day 1 decisions that differ from the plan doc

| Plan said | Built | Why |
| --- | --- | --- |
| `stock_levels` materialised view | Summary table kept by trigger | Always current, instant reads, no refresh job |
| Adjustments post a movement directly | `stock_adjustments` table with pending → approved | The client's survey says administrators approve |
| Voids happen at once | Deleting is one step with a reason, and can be restored. `void_requests` is no longer used | All the users are administrators, and the client asked for it |
| One reorder level per product | `location_minimums` adds a minimum per place | The clinic keeps stock in the main store and at the pharmacy counter |
| Transfers not listed as tables | `transfers` + `transfer_lines` | Each movement needs a reference row |
| — | `POST /payments/:id/bounce`, `/payments/:id/delete`, `/payments/:id/restore` | Bounced cheques and mistakes are kept on record, never erased |
| — | `/devices` endpoints | Admin approves devices for PIN sign-in (Security section) |
| Unit cost to the pesewa | `unit_cost` holds 8 decimals | Medication is entered by its total; GH₵ 100 for 3,000 tablets must still be worth GH₵ 100 in stock |
| Services name who was paid | Services have no supplier | The client asked for it |
| Every purchase names its supplier | General items may have none (medication always does) | Bills such as electricity; the client asked for it |
| — | `POST /issues/preview` | The issue screen shows which batches FEFO will use before saving |
| `purchase_orders` | Not created yet | Phase 3 in the plan |
| Invoice status draft → received | Medication invoices are drafts until received into stock; general, service and amount-only medication entries are complete when saved | They hold no stock |
