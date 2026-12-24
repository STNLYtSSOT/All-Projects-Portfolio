# Vednan Medical Centre Inventory System

Inventory, purchases, payments and analytics for Vednan Medical Centre.

Plan: https://claude.ai/artifact/YEDUUf9HATm68oScQ94CBe

## Folders

| Folder | What goes there |
|---|---|
| `shared/` | Zod schemas, enums, permissions and the API contract used by both sides |
| `backend/` | API server: Fastify + TypeScript + Drizzle ORM, Postgres on Neon. Database schema and rules; sign-in (PIN on approved devices, password + 2FA), staff, devices, settings, reference lists and audit log. See backend/README.md |
| `frontend/` | Web app: React + Vite + Tailwind CSS + daisyUI, React Router, TanStack Query, Motion. Landing page, sign-in, app shell, dashboard (Recharts), stock, supplier, register, receiving, issuing, payment, counts and adjustments, reports, audit log and users & settings screens, a demo reset and a shareable demo build (`npm run build:demo -w frontend`, see docs/demo-guide.md), served by the MSW mock API until the backend lands |
| `docs/` | Data model, API contract (generated), client documents |
| `design/` | Palette, fonts, mockups, icons and images |

## Getting started

Needs Node 22+. If `npm install` stops with a message about esbuild's install script
(newer npm versions block install scripts by default, e.g. on Kali), run
`npm install-scripts approve esbuild` and install again.

```bash
npm install
npm run dev:web      # http://localhost:5173, served by the mock API
# or, against the real API (see backend/README.md):
npm run dev:api      # API on :3000
npm run dev:web:api  # web app using it
npm run typecheck    # all workspaces
npm test             # contract, database rules (real Postgres via PGlite), mocks
```

Demo sign-in (mock data only): `ama` (admin) or `kwame` (manager) with password `Vednan-Demo-2026` and any 6-digit code; `efua` (storekeeper), `yaw` (accounts), `akosua` (viewer) with PIN `246810`.

## How the contract works

`shared/src/contract.ts` lists every endpoint with its method, path, who may call it, and the Zod schemas for its params, query, body and response.

- The **frontend** and the **MSW mocks** are typed from it, and every mock response is checked against it at runtime.
- The **backend** (day 8 onwards) registers its Fastify routes from the same entries.
- `npm run docs -w shared` regenerates [docs/api-contract.md](docs/api-contract.md).

See [docs/data-model.md](docs/data-model.md) for the tables and the rules Postgres enforces.

## Database

```bash
cp backend/.env.example backend/.env   # add the Neon connection string
npm run db:generate                     # after changing backend/src/db/schema.ts
npm run db:migrate -w backend
```
