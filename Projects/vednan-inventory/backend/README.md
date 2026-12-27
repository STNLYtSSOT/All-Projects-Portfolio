# backend

The API server: Fastify + TypeScript + Drizzle ORM on Postgres (Render in production).
Every route comes from the shared contract (`shared/src/contract.ts`), so the web
app, the mocks and the server cannot disagree. Every endpoint in the contract is built.

## Run it

```bash
npm install                   # if npm blocks esbuild's install script (newer npm, e.g. on Kali): npm install-scripts approve esbuild
cp .env.example .env          # set DATABASE_URL and APP_KEY
npm run setup -w backend -- --name "Ama Owusu" --username ama --email ama@example.com
npm run dev -w backend        # http://localhost:3000, migrations run on start
npm run dev -w frontend       # web app on the real API (http://localhost:5173)
```

`setup` creates the main store, the pharmacy counter and the first administrator and prints a one-time
password. At first sign-in they choose a password and scan a QR code into an
authenticator app.

## What is built (days 8 to 11)

| Area | Endpoints |
|---|---|
| Sign-in | login, logout, me, change PIN, change password, authenticator setup and confirm |
| Staff | list, create (typed first password, or one-time PIN), edit, role change, remove access (with a reason), give it back, reset |
| Devices | list, approve, withdraw |
| Settings and lists | clinic settings, banks, categories, locations |
| Audit log | list with filters |
| Products | list with live stock, value and first expiry; detail, create, edit; batches with stock per location; movement history |
| Suppliers | list with invoiced, paid and owed; detail, create, edit; statement of account |
| Invoices (all three registers) | list with filters and search, detail, create (with payments made at the same time), edit drafts, receive into stock |
| Deleting | an administrator deletes an entry or a payment at once, with a reason, and can restore it; nothing is erased |
| Stock | stock levels by batch and location, movement ledger |
| Issuing | preview and issue, earliest expiry first (expired batches are never issued), list |
| Transfers | move batches between locations, list |
| Places | usable stock and a minimum level per product and location; alerts and the daily email say what to top up |
| Adjustments | request, approve, reject; stock changes only when someone other than the requester approves |
| Payments and cheques | record, list, clear, bounce; cheque list by status |
| Alerts | low stock (with suggested order and last supplier), expiring and expired batches, daily email |
| Stock counts | start (snapshots every batch at a location, optionally one category), save counts, submit, approve or send back; differences post as adjustments |
| Dashboard | stock value, reorder and expiry counts, cheques pending, spend this and last month, owed to suppliers, 12 months of spend, top suppliers, recent activity. Money figures are only sent to roles allowed to see payments |
| Reports | monthly spend, supplier summary, payment summary, stock valuation, expiry losses, movement history; on screen, or as Excel (.xlsx) and PDF downloads. Storekeepers get the three stock reports only |
| Old register import | `npm run import:prototype` (below) |
| Notifications | new alerts on phones and computers, also when the app is closed (below) |
| Backups | nightly, plus `npm run backup` and `npm run restore` (below) |

Receiving an invoice creates (or tops up) each batch and writes a `receive` row to the
stock ledger; a database trigger keeps `stock_levels` in step and refuses stock going below
zero. Deleting an entry takes its payments and its stock with it, but only if none of the stock
has been issued or moved. Restoring it brings the same ones back.

A stock count compares each batch's counted quantity with what the system expected at the
moment the count was submitted. Stock that moves between counting and approval (an issue during
the count, say) is allowed for, so approving never undoes real movements. The person who submitted
a count can't approve it.

### Daily alert email

Once a day after `DIGEST_HOUR` (default 07:00, Ghana time), the server emails low-stock and
expiry alerts to the addresses under Users & settings, if "Email low-stock alerts" is on and there
is something to report. Set `RESEND_API_KEY` and `MAIL_FROM` (a sender on a domain verified with
[Resend](https://resend.com), free for 100 emails a day). Without a key the email is written to the
server log instead.

### Notifications on phones

At the foot of the bell, each person can switch on notifications for the phone or computer they
hold. From then on it is told what is new in the bell, also when the app is closed: a product that
runs low or out, a place to top up, a batch with 30 days left, a batch that expired. Each thing is
told once, at any hour, about a minute after the change (dates are looked at every 10 minutes), and
again only after it was solved and came back. No money and no names of staff are in them, because a
locked phone shows them too.

- It is Web Push: no app store, no account and no cost. The messages go through the browser's maker (Google, Apple, Mozilla or Microsoft), encrypted so that only that phone can read them.
- Nothing to set up. The signing key is made from `APP_KEY`; if that key ever changes, each phone signs up again when the app is next opened on it.
- An iPhone or iPad needs iOS 16.4 or newer and the app on the Home Screen, which is Apple's rule. The bell shows how.
- They go on after signing out. They stop when switched off, when notifications are blocked in the phone's settings, when the person's access is removed, and when an administrator says their phone is lost.
- A phone without internet gets them when it is back, up to 3 days later.
- The test site has no timer, so it tells phones about changes to stock but not about dates.

`src/lib/push.ts` sends, `src/modules/phone-alerts.ts` decides what is new and words it, and in the
web app `src/lib/phone-alerts.ts` and `public/sw.js` do the phone's part.

### Web address renewal

The clinic's web address is renewed by hand. From 60 days before it expires, administrators see a
notice in the app, and each gets an email at 60, 30, 14, 7, 3 and 1 days (whatever the alert
settings say). Both stop when someone enters the new expiry date. The app cannot check the date
with Namecheap: it goes by what was typed. The rules are in `shared/src/renewal.ts`.

### Email when an account is locked

When 5 wrong tries lock an account, every active administrator with an email address is told who,
when, and from which device and internet address. The email goes out in the background, so sign-in
never waits for it. At most one is sent per account every 6 hours, so a stranger who keeps locking
the same account cannot flood anyone; every lock is in the audit log. It uses the same
`RESEND_API_KEY` and `MAIL_FROM` as the daily email.

### Email when an account is changed, or a backup fails

Every active administrator is also told when someone adds an account, removes or gives back access,
resets a password or phone, or changes an email address or role (the replaced address is told too).
If the nightly backup cannot be made or copied to the bucket, they get one email that day while the
server keeps trying every 10 minutes.

### Bot check on sign-in

[Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) (free). Make a widget in
Cloudflare for the web app's domain, "Managed" type, then set both keys, or neither:

| Key | Where |
|---|---|
| Secret key | `TURNSTILE_SECRET_KEY` on the API server |
| Site key | `VITE_TURNSTILE_SITE_KEY` in the web app's build settings, then build again |

With only the secret key set, nobody can sign in. If Cloudflare itself is down, sign-in carries on
without the check (the account lock, the limit per address and the phone code still apply) and the
server log says so. In an emergency, remove `TURNSTILE_SECRET_KEY` and restart to switch it off.
In production the server refuses Cloudflare's test keys, and warns at start-up when a key is missing.

### Importing the old register

The clinic's Python app keeps everything in one SQLite file. Copy it next to the server and run:

```bash
npm run import:prototype -w backend -- vednan_register.db --as ama --dry-run   # check, change nothing
npm run import:prototype -w backend -- vednan_register.db --as ama             # import
```

Each old row becomes a received invoice marked as imported, with its payment: medication
purchases (amount only, the old app had no item detail), general purchases (one line: item,
quantity, unit cost) and services and allowances. Suppliers are matched by name or created,
banks likewise. Pending cheques stay pending, so they show up under Cheques to clear. A cheque
number used twice at the same bank, a part quantity, or a missing MoMo reference is kept and
listed under "things to check". The import runs in one transaction and refuses to run a second
time unless `--force` is added.

### Backups

Every night after `BACKUP_HOUR` (default 01:00) the server writes the whole database to
`BACKUP_DIR` as one encrypted file (gzipped JSON, AES-256-GCM with a key made from `APP_KEY`) and keeps the newest `BACKUP_KEEP` (default 14). Render wipes
that disk on every update, so also set `BACKUP_S3_URL`, `BACKUP_S3_KEY_ID` and
`BACKUP_S3_SECRET` to copy each file to a bucket ([Cloudflare R2](https://developers.cloudflare.com/r2/)
gives 10 GB free). In the bucket, `nightly/` has every night, `monthly/` the first of each month,
`before-update/` one from just before every update that changes the database, and `by-hand/` the ones you
take yourself; rules on the bucket decide how long each is kept (docs/hosting.md). Render also keeps 3 days of its own point-in-time history.

```bash
npm run backup -w backend                                       # take one now
DATABASE_URL=pglite://./.data/restore-test \
  npm run restore -w backend -- backups/vednan-2026-12-19T0100.json.gz.enc --yes
```

Restore only loads into an empty database (a new Render database, or a local PGlite folder as
above), so it can never overwrite live data. Phones that get notifications are left out of backups, so a practice copy never sends any. Practise it once a month. Use the same
`APP_KEY` the backup was made with, and keep a copy of that key away from the server: **without it
a backup cannot be opened**. Older, unencrypted `.json.gz` files still restore.

## Security

- Admin and Manager: password (12+ characters) and a 6-digit authenticator code; ten one-time recovery codes. A code cannot be used twice.
- Storekeeper, Accounts, Viewer: 6-digit PIN, only in a browser an administrator approved for that person. A new browser waits in `/devices`. Only administrators use the app now, so the web app has no Devices screen; approve through the API if a PIN role is ever used.
- New and reset accounts must choose their own PIN or password before anything else works; Admin and Manager must also turn on 2FA. The server enforces this, not only the screens.
- 5 wrong tries lock the account for 15 minutes, on the sign-in page and when changing a PIN or password (there it also signs the person out). Tries are counted before they are checked, so sending many at once does not help. Sign-in is also limited to 10 tries a minute per address. Other requests are limited per signed-in session (`REQUEST_LIMIT_PER_MINUTE`, default 600), not per address, because the whole clinic usually shares one internet address. Wrong username and wrong secret get the same answer and take the same time, and a username that does not exist locks like a real one.
- A stranger who keeps an account locked cannot keep its owner out: a browser that has signed in to the account before has its own count of 5 tries. It shows a signed cookie that is worth nothing once the password changes (`src/lib/tries.ts`).
- When two people have the same entry open, the second to save is told that it changed and nothing is overwritten.
- An administrator's reset sets a password they type, which the person must replace at the next sign-in. The phone code stays on, unless they say the phone is lost too; then 2FA is set up again as well.
- Nobody can remove their own access or the last administrator's, even when two do it at the same moment.
- Behind a proxy (`TRUST_PROXY`) only the address the host itself adds is believed, so visitors cannot fake theirs.
- The web app's build writes a `_headers` file (content security policy, no framing, `noindex`) that Cloudflare applies by itself.
- Search engines are asked not to list the site: a `noindex` tag on every page and a header on the site and the API. `robots.txt` blocks nothing on purpose, because a search engine has to open a page to read the tag.
- Secrets: Argon2id (19 MiB, 2 passes). Session and device cookies are random 256-bit tokens, httpOnly, SameSite=Lax, and in production Secure with the `__Host-` prefix; only their SHA-256 is stored. Authenticator secrets are encrypted with AES-256-GCM using `APP_KEY`.
- Sessions end after the clinic's idle time (Settings, default 30 minutes) or 12 hours, on sign-out, and when the person is disabled, reset or changes their PIN or password (other sessions). The web app signs its own screen out after the same idle time, so records do not stay on an unattended computer.
- The server only ever sends notifications to the four browser makers' own addresses, whatever address a browser hands in, so it cannot be used to reach anything inside the host's network.
- Requests that change data must come from the web app's own address (Origin check; one without an Origin is refused), plus CORS and Helmet headers.
- Every reply is parsed with the contract before it leaves, so a hash or secret can never be sent by mistake; the audit log drops any field that looks like a secret.
- The audit log and stock ledger cannot be changed or deleted by the app or by ordinary database commands. Someone with the database owner's password could still switch those rules off, so keep `DATABASE_URL` private.

## Tests

`npm test -w backend` runs the database rules and the API in-process on PGlite
(real Postgres compiled to WebAssembly) with the real migrations.
