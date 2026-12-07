# Deployment and operations

_Purpose: what is deployed where, and the runbook for redeploying and operating it. No secrets or
account identifiers are written here; env vars are named, never valued. Read
[gotchas.md](gotchas.md) before changing dependencies. Last verified against commit `828d2a4`._

## What is live

| Part       | Where                                                                                                                                   | Notes                                                                                                                 |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| API        | Vercel project `rs-stationers-api`, production alias **https://rs-stationers-api.vercel.app**                                           | One Fluid-compute function, Node 22, region near Mumbai                                                               |
| Swagger UI | `/api/docs` (JSON `/api/docs-json`)                                                                                                     | Public, because `SWAGGER_ENABLED=true`                                                                                |
| Health     | `/api/v1/health`                                                                                                                        | 200 with `database: "connected"`                                                                                      |
| Database   | MongoDB Atlas, free **M0** cluster (AWS Mumbai), database `rs_stationers`                                                               | A dedicated database user with read/write on any database. Network access `0.0.0.0/0` because Vercel has no fixed IPs |
| Email job  | Vercel Cron daily at 02:00 UTC (`vercel.json`) and an optional GitHub Actions run every 5 minutes (`.github/workflows/send-emails.yml`) | No-op until SMTP is configured                                                                                        |
| Source     | GitHub repository, branch `feat/admin-nop-parity` (not merged to `main` yet)                                                            | The deployed code was uploaded with the Vercel CLI, not built from GitHub                                             |

The production alias is public. The per-deployment URLs (`rs-stationers-<hash>-....vercel.app`) sit
behind Vercel Authentication and answer with a login redirect; always test the alias.

## Production environment variables

Set in Vercel → Project Settings → Environment Variables (Production). Meaning of each:
[README: Environment variables](../README.md#environment-variables).

| Set | Variable                                                                                  | Note                                                                                                                                                |
| --- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| yes | `MONGODB_URI`                                                                             | Atlas `mongodb+srv://` string with the database name `rs_stationers`. Sensitive                                                                     |
| yes | `JWT_SECRET`                                                                              | Random, 32+ bytes. Rotating it signs every customer out. Sensitive                                                                                  |
| yes | `CRON_SECRET`                                                                             | Random, 16+ characters. Sensitive                                                                                                                   |
| yes | `NODE_ENV`                                                                                | `production` (required, Vercel sets `VERCEL_ENV=production`)                                                                                        |
| yes | `SWAGGER_ENABLED`                                                                         | `true`: public API docs. Set `false` to hide them                                                                                                   |
| yes | `CORS_ORIGINS`                                                                            | The API's own URL for now. Add the website origin when it exists. Native mobile apps do not need CORS                                               |
| yes | `APP_NAME`                                                                                | `Rs Stationers`                                                                                                                                     |
| no  | `WEBSITE_URL`                                                                             | Needed for password recovery links and product share links                                                                                          |
| no  | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `STORE_OWNER_EMAIL` | Email stays off until `SMTP_HOST` is set. Order emails and password recovery need it                                                                |
| no  | `CLOUDINARY_URL`                                                                          | Picture uploads answer 503 until set                                                                                                                |
| no  | `CREDENTIALS_ENCRYPTION_KEY`                                                              | `openssl rand -base64 32`. Encrypts the Firebase service account; uploads answer 503 until set. Sensitive. After changing it, upload the file again |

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

First request after a quiet period takes a few seconds (cold start plus the MongoDB handshake).

### Indexes (after any schema change)

```bash
npm run build && NODE_ENV=production npm run db:indexes
```

Prints a summary and exits 1 if a collection failed. Required in production; see
[data-model.md](data-model.md#indexes-in-production).

### Seed data

```bash
npm run build && NODE_ENV=production npm run db:seed:directory   # districts and cities, safe to re-run
NODE_ENV=production npm run db:seed:topics                        # system content pages, safe to re-run
NODE_ENV=production npm run db:seed -- --force --allow-remote     # DEMO catalog: only on an empty store
```

The demo seed refuses a database that already has orders. The live database holds the demo catalog;
delete or edit it through the admin API before real trading.

### Make an administrator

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

To change the Atlas database user's password: Atlas → Database Access → Edit, update `MONGODB_URI`
in Vercel and in your local ignored file, redeploy.

## MongoDB Atlas notes

- Free M0: 512 MB, shared, about 500 connections. A free cluster that sees no activity is **paused**
  by Atlas, and an old paused M0 may be impossible to resume ("backup snapshot is too old"; this
  happened to an earlier cluster). Resume it promptly if it pauses, or upgrade for a real store.
- Orders need a replica set (transactions). Every Atlas cluster is one.
- Back up before destructive work; M0 has no scheduled backups. Use `mongodump` against the URI.
- Tighten Network Access from `0.0.0.0/0` when you move to a plan with private networking or
  a Vercel static-IP add-on.

## Scheduled email job

`GET|POST /api/v1/internal/jobs/send-emails` needs `Authorization: Bearer <CRON_SECRET>`. Vercel Cron
sends it itself once a day. For every 5 minutes use the GitHub Actions workflow (set the repository
secret `CRON_SECRET` and variable `API_BASE_URL`) or any external scheduler. See
[README: Sending emails on a schedule](../README.md#sending-emails-on-a-schedule).

## What is not configured yet

- Email (SMTP) and `STORE_OWNER_EMAIL`: no order emails, password recovery answers 503.
- Picture uploads (`CLOUDINARY_URL`): uploads answer 503, so products have no pictures.
- `WEBSITE_URL`: product share links are null, password recovery is off.
- `CREDENTIALS_ENCRYPTION_KEY` and a Firebase service account: no credentials stored for push.
- An administrator account.
- Deploys from GitHub (auto-deploy on push). Today deployment is manual with the CLI.
