# frontend

The web app staff use in the browser.

- Stack: React + Vite + Tailwind CSS + daisyUI, TanStack Query, React Hook Form + Zod, Recharts
- Screens: landing page, sign-in, dashboard, stock, purchases, payments, reports
- Built first against mock data (MSW), then wired to the real API
- Hosting: Cloudflare Workers, as plain files (wrangler.jsonc, ../docs/hosting.md)
