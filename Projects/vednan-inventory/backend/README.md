# backend

The API server: Fastify + TypeScript + Drizzle ORM on Postgres (Neon in production).
Every route comes from the shared contract (`shared/src/contract.ts`), so the web
app, the mocks and the server cannot disagree. Endpoints not built yet answer 501.

## Run it

```bash
cp .env.example .env          # set DATABASE_URL and APP_KEY
npm run setup -w backend -- --name "Ama Owusu" --username ama --email ama@example.com
npm run dev -w backend        # http://localhost:3000, migrations run on start
npm run dev:api -w frontend   # web app on the real API (http://localhost:5173)
```

`setup` creates the main store and the first administrator and prints a one-time
password. At first sign-in they choose a password and scan a QR code into an
authenticator app.

## What is built (days 8 to 10)

| Area | Endpoints |
|---|---|
| Sign-in | login, logout, me, change PIN, change password, authenticator setup and confirm |
| Staff | list, create (one-time PIN or password), edit, role change, disable, enable, reset |
| Devices | list, approve, withdraw |
| Settings and lists | clinic settings, banks, categories, locations |
| Audit log | list with filters |
| Products | list with live stock, value and first expiry; detail, create, edit; batches with stock per location; movement history |
| Suppliers | list with invoiced, paid and owed; detail, create, edit; statement of account |
| Invoices (all three registers) | list with filters and search, detail, create (with payments made at the same time), edit drafts, receive into stock, void |
| Stock | stock levels by batch and location, movement ledger |
| Issuing | preview and issue, earliest expiry first (expired batches are never issued), list |
| Transfers | move batches between locations |
| Adjustments | request, approve, reject; stock changes only when someone other than the requester approves |
| Payments and cheques | record, list, clear, bounce, void; cheque list by status |
| Alerts | low stock (with suggested order and last supplier), expiring and expired batches, daily email |

Receiving an invoice creates (or tops up) each batch and writes a `receive` row to the
stock ledger; a database trigger keeps `stock_levels` in step and refuses stock going below
zero. Voiding an invoice takes its stock back out, but only if none of it has been issued
and its payments were voided first. Stock counts, reports and the dashboard answer 501 until day 11.

### Daily alert email

Once a day after `DIGEST_HOUR` (default 07:00, Ghana time), the server emails low-stock and
expiry alerts to the addresses under Users & settings, if "Email low-stock alerts" is on and there
is something to report. Set `RESEND_API_KEY` and `MAIL_FROM` (a sender on a domain verified with
[Resend](https://resend.com), free for 100 emails a day). Without a key the email is written to the
server log instead.

## Security

- Admin and Manager: password (12+ characters) and a 6-digit authenticator code; ten one-time recovery codes. A code cannot be used twice.
- Storekeeper, Accounts, Viewer: 6-digit PIN, only in a browser an administrator approved for that person. A new browser shows up under Devices, waiting.
- New and reset accounts must choose their own PIN or password before anything else works; Admin and Manager must also turn on 2FA. The server enforces this, not only the screens.
- 5 wrong tries lock the account for 15 minutes; sign-in is also limited to 10 tries a minute per address. Wrong username and wrong secret get the same answer and take the same time.
- Secrets: Argon2id (19 MiB, 2 passes). Session and device cookies are random 256-bit tokens, httpOnly, SameSite=Lax, Secure in production; only their SHA-256 is stored. Authenticator secrets are encrypted with AES-256-GCM using `APP_KEY`.
- Sessions end after the clinic's idle time (Settings, default 30 minutes) or 12 hours, on sign-out, and when the person is disabled, reset or changes their PIN or password (other sessions).
- Requests that change data must come from the web app's own address (Origin check), plus CORS and Helmet headers.
- Every reply is parsed with the contract before it leaves, so a hash or secret can never be sent by mistake; the audit log drops any field that looks like a secret.
- The audit log and stock ledger cannot be changed or deleted, even directly in the database.

## Tests

`npm test -w backend` runs the database rules and the API in-process on PGlite
(real Postgres compiled to WebAssembly) with the real migrations.
