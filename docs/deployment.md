# Deployment and operations

_Purpose: what is deployed where, and the runbook for redeploying and operating it. No secrets or
account identifiers are written here; env vars are named, never valued. Read
[gotchas.md](gotchas.md) before changing dependencies. Last verified against commit `28e98c7`._

## What is live

| Part       | Where                                                                                                                                                                                                                                | Notes                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| API        | Vercel project `rs-stationers-api`, production alias **https://rs-stationers-api.vercel.app**                                                                                                                                        | One Fluid-compute function, Node 22, region near Mumbai                                                                              |
| Swagger UI | `/api/docs` (JSON `/api/docs-json`)                                                                                                                                                                                                  | Public, because `SWAGGER_ENABLED=true`                                                                                               |
| Health     | `/api/v1/health`                                                                                                                                                                                                                     | 200 with `database: "connected"`                                                                                                     |
| Database   | PostgreSQL 17 on **Neon**, one project with a `production` branch (and a `dev` branch for testing)                                                                                                                                   | Vercel connects through Neon's pooled (`-pooler`) host; migrations use the direct host. Neon accepts connections from anywhere (TLS) |
| Jobs       | Vercel Cron: email job daily at 02:00 UTC and the expiry purge daily at 03:00 UTC and reservation expiry daily at 04:00 UTC (`vercel.json`) and an optional GitHub Actions run every 5 minutes (`.github/workflows/send-emails.yml`) | No-op until SMTP is configured                                                                                                       |
| Source     | GitHub repository, branch `feat/admin-nop-parity` (not merged to `main` yet)                                                                                                                                                         | The deployed code was uploaded with the Vercel CLI, not built from GitHub                                                            |

The production alias is public. The per-deployment URLs (`rs-stationers-<hash>-....vercel.app`) sit
behind Vercel Authentication and answer with a login redirect; always test the alias.

## Production environment variables

Set in Vercel → Project Settings → Environment Variables (Production). Meaning of each:
[README: Environment variables](../README.md#environment-variables).

| Set | Variable                                                                                  | Note                                                                                                                  |
| --- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| yes | `DATABASE_URL`                                                                            | Neon's **pooled** connection string (host contains `-pooler`, `sslmode=require`). Sensitive                           |
| yes | `JWT_SECRET`                                                                              | Random, 32+ bytes. Rotating it signs every customer out. Sensitive                                                    |
| yes | `CRON_SECRET`                                                                             | Random, 16+ characters. Sensitive                                                                                     |
| yes | `NODE_ENV`                                                                                | `production` (required, Vercel sets `VERCEL_ENV=production`)                                                          |
| yes | `SWAGGER_ENABLED`                                                                         | `true`: public API docs. Set `false` to hide them                                                                     |
| yes | `CORS_ORIGINS`                                                                            | The API's own URL for now. Add the website origin when it exists. Native mobile apps do not need CORS                 |
| yes | `APP_NAME`                                                                                | `Rs Stationers`                                                                                                       |
| no  | `WEBSITE_URL`                                                                             | Needed for password recovery links and product share links                                                            |
| no  | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `STORE_OWNER_EMAIL` | Email stays off until `SMTP_HOST` is set. Order emails and password recovery need it                                  |
| yes | `CLOUDINARY_URL`                                                                          | Picture uploads. A wrong API secret makes uploads answer 502 (`Invalid Signature` in the logs). Sensitive             |
| yes | `CREDENTIALS_ENCRYPTION_KEY`                                                              | `openssl rand -base64 32`. Encrypts the Firebase service account. Sensitive. After changing it, upload the file again |

Never set `NODE_OPTIONS=--experimental-require-module`; it makes the function fail
([gotchas.md](gotchas.md#vercel-runtime-and-es-modules)).

Change a variable (value read from stdin so it never appears in a command line or log), then redeploy:

```bash
printf '%s' "$VALUE" | npx vercel@68.6.0 env add NAME production --sensitive --force
```

Variables only reach new deployments, so redeploy after changing one.

## Runbook

All commands run from the repo root with Node 22 (`nvm use`). Put production database access in a
**git-ignored** file, for example `.env.production.local` (`.env.*` is ignored), and load it with
`set -a; . ./.env.production.local; set +a`. Never commit it, paste it in chat or print it.

### Redeploy

Every production deployment follows three rules:

1. **Deploy only committed code**, so the running version can always be found again.
2. **Tag the deployed commit** `deploy-YYYY-MM-DD` (add `-2` for a second one that day) and push the
   tag. `git log <previous tag>..<new tag>` lists what a release contains.
3. **Add an entry to the [deployment log](deployment-log.md)**, also when a deployment fails or is
   rolled back.

The Vercel CLI (not installed globally; use `npx vercel@68.6.0`) uploads the working tree. Vercel
refuses a deployment whose latest commit author is not a member of the Vercel account
(`DEPLOYMENT_BLOCKED / TEAM_ACCESS_REQUIRED`). Two ways out: add the commit email to the Vercel
account (Account Settings → Emails), or deploy from a copy without `.git`:

```bash
D=$(mktemp -d)
rsync -a --exclude .git --exclude node_modules --exclude dist --exclude '.env' --exclude '.env.*' \
  --exclude .claude --exclude coverage --exclude '*.tsbuildinfo' ./ "$D/"
cd "$D" && npx vercel@68.6.0 deploy --prod --yes      # needs .vercel/ (the project link) in the copy
```

The copy needs the `.vercel/` folder (it holds the project link and is git-ignored, so `rsync`
carries it). On a fresh machine run `npx vercel@68.6.0 login` and `npx vercel@68.6.0 link` first.
`vercel link` edits `.gitignore` and writes `.env.local` with a token: revert the `.gitignore` change
and delete `.env.local` (see gotchas).

After deploying, wait a few seconds (the alias updates after the build), then check:

```bash
curl -s https://rs-stationers-api.vercel.app/api/v1/health      # 200, "database":"connected"
curl -s -o /dev/null -w '%{http_code}\n' https://rs-stationers-api.vercel.app/api/docs      # 200 is not enough:
# open it in a browser and check that the page is not blank (see gotchas: Swagger UI assets)
```

First request after a quiet period takes a few seconds (cold start plus the database handshake; Neon may also be waking from idle).

### Migrations (after any schema change)

```bash
npm run build && node --env-file=.env.production.local dist/scripts/migrate.js
```

`.env.production.local` (git-ignored) holds `DATABASE_URL_UNPOOLED`, Neon's **direct** connection
string; a pooled connection is not suited to schema changes. Safe to re-run. Run it **before** the
deploy that needs the new schema. See [data-model.md](data-model.md#migrations).

### Seed data

```bash
# each with the production DATABASE_URL in the environment, e.g. node --env-file=.env.production.local ...
npm run build && NODE_ENV=production npm run db:seed:directory   # districts and cities, safe to re-run
NODE_ENV=production npm run db:seed:topics                        # system content pages, safe to re-run
NODE_ENV=production npm run db:seed -- --force --allow-remote     # DEMO catalog: only on an empty store
```

The demo seed refuses a database that already has orders. The live catalog was emptied on 2026-12-10
([catalog-reset.md](catalog-reset.md)); do not seed it again.

### Make an administrator

On a new database there is no customer yet. Create the first administrator in one step; the password
is typed (hidden, twice) in your terminal:

```bash
npm run build && node --env-file=.env.production.local dist/scripts/create-admin.js \
  --email <email> --first <first name> --last <last name> --phone <phone>
```

To promote someone who already registered:

Register the person (`POST /api/v1/customer/register`), then:

```bash
npm run build && NODE_ENV=production npm run admin:grant -- --email <their email> [--role Administrators]
```

### Logs and debugging

```bash
npx vercel@68.6.0 logs --environment production --since 30m --limit 50     # runtime logs
npx vercel@68.6.0 inspect <deployment-url> --logs                          # build logs
```

- A function that **never starts** shows no runtime logs at all and answers
  `INTERNAL_FUNCTION_INVOCATION_FAILED` after about 60 seconds. That points at startup (module
  loading, `main.ts`), not at the database. [gotchas.md](gotchas.md#debugging-a-function-that-will-not-start)
  has a method to find the cause.
- `FUNCTION_INVOCATION_FAILED` with a log such as `ERR_REQUIRE_ESM` is a dependency problem
  ([gotchas.md](gotchas.md#vercel-runtime-and-es-modules)).
- Logs of the older deployment appear in the same listing; check the `deploymentId` field.

### Rotate a secret

1. Generate: `openssl rand -base64 32` (JWT) or `openssl rand -hex 32` (cron).
2. `printf '%s' "$NEW" | npx vercel@68.6.0 env add JWT_SECRET production --sensitive --force`
3. Redeploy. For `CRON_SECRET` also update the GitHub secret of the same name.
4. Rotating `JWT_SECRET` signs out every customer and admin.

To change the database password: Neon console → the project's Roles → reset the password, update
`DATABASE_URL` in Vercel and `DATABASE_URL_UNPOOLED` in your local ignored file, redeploy.

## Neon notes

- **Set-up (once):** create a Neon project (Postgres 17, the region closest to the Vercel function),
  copy the pooled and the direct connection strings from **Connect**, put the pooled one in Vercel
  as `DATABASE_URL`, and keep the direct one only in `.env.production.local`. The Neon integration
  in the Vercel dashboard can inject `DATABASE_URL` for you. Create a `dev` branch for testing so
  production is never touched while developing.
- **Pooled vs direct:** the app uses the pooled host (PgBouncer, transaction mode): no session
  state, so the code uses `SET LOCAL` inside transactions and no advisory locks or session-level
  settings. The `pg` pool is small (5 per function instance) on purpose.
- **Idle:** on the free plan the compute scales to zero after a few minutes without traffic; the
  first request afterwards waits for it to wake. A paid plan can keep it running.
- **Backups:** Neon keeps a short point-in-time restore window (longer on paid plans); take a
  branch or `pg_dump` (direct host) before destructive work.
- **Starting over:** the migration from MongoDB loaded no data. A new database needs
  `db:migrate`, the three seeds above as needed, and `admin:grant` for the first administrator.

## Releasing district-based shipping

The backend was deployed on 2026-12-10 ([log](deployment-log.md)). Still to do: release the new admin
and storefront app builds (older storefront builds cannot place orders, and the old charge screens get
404), and place one test order.

Rolling back the code works with the new schema, but the old code charges by `shipping_rates`, which
is empty in production and does not know the new methods.

## Scheduled email job

`GET|POST /api/v1/internal/jobs/send-emails` needs `Authorization: Bearer <CRON_SECRET>`. Vercel Cron
sends it itself once a day. For every 5 minutes use the GitHub Actions workflow (set the repository
secret `CRON_SECRET` and variable `API_BASE_URL`) or any external scheduler. See
[README: Sending emails on a schedule](../README.md#sending-emails-on-a-schedule).

## Reservation expiry job

`GET|POST /api/v1/internal/jobs/expire-reservations`, with the same `CRON_SECRET`. Vercel Cron calls
it daily (`vercel.json`) and `.github/workflows/expire-reservations.yml` every 5 minutes. Reserving
also expires overdue holds on the items asked for. Both schedules start only once this code is
deployed and the workflow is on the default branch.

## What is not configured yet

- Email (SMTP) and `STORE_OWNER_EMAIL`: no order emails, password recovery answers 503.
- `WEBSITE_URL`: product share links are null, password recovery is off.
- A Firebase service account: none uploaded, so no credentials are stored for push.
- Deploys from GitHub (auto-deploy on push). Today deployment is manual with the CLI.

## System management setup (development only)

Set these only on the **Preview/development** environment, never on Production (the server refuses to start
with `SYSTEM_MANAGEMENT_ENABLED=true` in a Vercel production deployment).

1. Neon: an API key, the project id and the development branch id (`NEON_*`). Keep the default branch
   protected if the plan allows.
2. R2 or S3: a private bucket and an access key limited to it (`S3_*`).
3. GitHub: a fine-grained token with Actions read/write on this repository (`GITHUB_TOKEN`, `GITHUB_REPO`,
   `GITHUB_REF`). Create the environment `database-ops` with secrets `DATABASE_URL_UNPOOLED` (the dev
   branch's direct, non-pooler URL), `S3_*` and `SYSTEM_WORKER_SECRET`, and the variable `DEV_DB_HOST`
   (host of the dev branch; the scripts refuse any other host).
4. `SYSTEM_WORKER_SECRET` (32+ characters) and `SYSTEM_CALLBACK_BASE_URL` (the preview API's public URL).
5. Vercel: a Deploy Hook for the dev branch (`VERCEL_DEPLOY_HOOK_URL`); optionally `VERCEL_API_TOKEN`,
   `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` and `APP_HEALTH_URL`.
6. Run the migration (`0022_system_jobs`) on the dev database and grant the role:
   `npm run admin:grant` with `--role SuperAdministrators` (see "Make an administrator").
