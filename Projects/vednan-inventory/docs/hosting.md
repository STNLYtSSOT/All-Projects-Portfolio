# Hosting

| | Live | Test site |
| --- | --- | --- |
| Web app | vednanmedicalcentre.org, Cloudflare Worker `vednan-web` | test.vednanmedicalcentre.org, `vednan-web-test` |
| API server | api.vednanmedicalcentre.org, Render `vednan-api` | api-test.vednanmedicalcentre.org, Render `vednan-api-test` (free, sleeps after 15 minutes) |
| Database | Render Postgres `vednan-db`, reachable only by the server | Neon, free plan |
| Built from | branch `main` | branch `test` |
| Data | the clinic's | made up (`backend/src/sample-data.ts`) |

The test site's database has 100 free compute hours a month and sleeps when nobody asks it anything. So the
test server runs no timed jobs (no alert emails, no backups). If the hours ever run out, only the test site stops, until the next month.

The web app and its server must stay on the same domain, or browsers drop the sign-in cookie.
`render.yaml` describes everything on Render, `frontend/wrangler.jsonc` everything on Cloudflare.

## How an update goes live

1. Work on a branch and open a pull request.
2. Merge the branch into `test` and push it. The test site updates by itself. Try it there, and let the client try it.
3. Merge the pull request into `main`. `main` only accepts it after the check "Vednan tests passed".
4. Render and Cloudflare publish `main` by themselves. If the update changes the database, the server first
   saves a backup under `before-update/`. If that backup fails, the new version does not start and the old one keeps running.

The web app and the server update separately, a minute or two apart, so a change to the API should still
accept what the previous web app sends.

To go back: in Render, open the service's earlier deploy and choose Rollback; in Cloudflare, open the
Worker's Deployments. A rollback does not undo a database change.

## Settings

Names only; the values live in Render, Cloudflare and the clinic's password manager.

| Where | Setting | Secret | From |
| --- | --- | --- | --- |
| Render, `vednan-api` | `APP_KEY` | yes | made by Render; **copy it to the password manager, no backup opens without it** |
| | `RESEND_API_KEY` | yes | Resend, API Keys |
| | `TURNSTILE_SECRET_KEY` | yes | Cloudflare, Turnstile |
| | `BACKUP_S3_URL`, `BACKUP_S3_KEY_ID`, `BACKUP_S3_SECRET` | the last two | Cloudflare, R2 |
| Render, `vednan-api-test` | `DATABASE_URL` | yes | Neon, the direct address without `-pooler` |
| | `SAMPLE_PASSWORD` | yes | made up, at least 12 characters |
| Cloudflare, `vednan-web` build | `VITE_TURNSTILE_SITE_KEY` | no | Cloudflare, Turnstile |

Everything else is in `render.yaml` and `backend/.env.example`. With `TURNSTILE_SECRET_KEY` on the server
but no site key in the web app, nobody can sign in: set both or neither.

## Backups

Each file is encrypted with `APP_KEY`. The app never deletes from the bucket; lifecycle rules there do:

| Folder | When | Kept |
| --- | --- | --- |
| `nightly/` | every night after 01:00 | 30 days |
| `monthly/` | the first of each month | 1 year |
| `before-update/` | before an update that changes the database | 90 days |
| `by-hand/` | `npm run backup -w backend` | 1 year |

Render also keeps 3 days of its own history. Restoring is in [backend/README.md](../backend/README.md#backups).
A failed nightly backup is only written to the server's log, so look in the bucket now and then.

## Load test

`npm run load-test -w backend` fills an **empty** database with three busy years of made-up records, lets
3, 10, 20 and 40 people work at once, prints how long screens take, and empties the database again. It
refuses a database that has users. Run it in Render's Shell for `vednan-api` before the first
administrator is created. If it is interrupted, `npm run load-test -w backend -- --clean-up` empties the database.

## Costs

Before tax, checked 2026-12-24. Fixed: server $7 a month, database $6, its storage $0.30. The rest is on
free plans, so the test site adds nothing. These could add to it:

- Storage over 1 GB: the next size is 5 GB, $1.20 a month more. It does not grow by itself. Three busy years take about 0.25 GB.
- More than 5 GB sent by the servers in a month: $0.15 per GB.
- More than 500 build minutes a month: $5 per 1,000. Set a spend limit of $0 to stop builds instead.
- A third custom domain on Render: $0.25 a month. The two included are both in use.
