# Vednan Medical Centre Inventory System

Inventory, purchases, payments and analytics for Vednan Medical Centre.

Plan: https://claude.ai/artifact/YEDUUf9HATm68oScQ94CBe

## Folders

| Folder | What goes there |
|---|---|
| `shared/` | Zod schemas, enums, permissions and the API contract used by both sides |
| `backend/` | API server: Fastify + TypeScript + Drizzle ORM, Postgres. Runs on Render. Every endpoint of the contract: sign-in, staff and devices, stock, purchases and payments, counts, dashboard, reports (Excel and PDF), old register import, nightly backups. See backend/README.md |
| `frontend/` | Web app: React + Vite + Tailwind CSS + daisyUI, React Router, TanStack Query, Motion. Landing page, sign-in, app shell, dashboard (Recharts), stock, supplier, register, receiving, issuing, payment, counts and adjustments, reports, audit log and users & settings screens, on the real API. A separate demo build runs on sample data in the browser (`npm run build:demo -w frontend`, see docs/demo-guide.md); the real build carries no mock code |
| `e2e/` | Browser tests (Playwright): every role signs in and does its daily work against the real API on a fresh database |
| `docs/` | [Hosting](docs/hosting.md), data model, API contract (generated), client documents |
| `design/` | Palette, fonts, mockups, icons and images |

## Getting started

Needs Node 22+. If `npm install` stops with a message about esbuild's install script
(newer npm versions block install scripts by default, e.g. on Kali), run
`npm install-scripts approve esbuild` and install again.

```bash
npm install
npm run dev:api      # API on :3000 (first time: see backend/README.md for .env and setup)
npm run dev:web      # web app on http://localhost:5173, using that API
npm run dev:demo     # or: the sample-data demo, no server needed
npm run typecheck    # all workspaces
npm test             # contract, database rules and API (real Postgres via PGlite), mocks
npm run e2e          # browser tests for every role (see below)
```

Browser tests: `cd e2e && npx playwright install chromium` once, then `npm run e2e` from
the project folder. They start their own API (port 3100, fresh database each run) and web
app (port 5180), so they don't touch your data.

Demo sign-in (`dev:demo` and the demo build only): `nana`, `kwabena` or `akosua` (all administrators) with password `Vednan-Demo-2026` and any 6-digit code.

## How the contract works

`shared/src/contract.ts` lists every endpoint with its method, path, who may call it, and the Zod schemas for its params, query, body and response.

- The **frontend** and the **MSW mocks** are typed from it, and every mock response is checked against it at runtime.
- The **backend** (day 8 onwards) registers its Fastify routes from the same entries.
- `npm run docs -w shared` regenerates [docs/api-contract.md](docs/api-contract.md).

Live and test site, updates, backups and costs: [docs/hosting.md](docs/hosting.md).

See [docs/data-model.md](docs/data-model.md) for the tables and the rules Postgres enforces.

## Database

```bash
cp backend/.env.example backend/.env   # set DATABASE_URL; pglite://./.data/dev needs no database server
npm run db:generate                     # after changing backend/src/db/schema.ts
npm run db:migrate -w backend
```
