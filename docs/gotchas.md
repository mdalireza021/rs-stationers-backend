# Gotchas and decisions

_Purpose: traps that cost real time, with the reason for each rule. **Read before changing
dependencies, `src/main.ts` or `vercel.json`.** Last verified against commit `828d2a4`._

## Vercel runtime and ES modules

**Rule:** a CommonJS dependency must not `require()` an ES-module-only package. The app is ESM
(`"type": "module"`) and NestJS 12 itself is ESM-only. Node 22 can `require()` ES modules, but
Vercel's Node runtime (its own loader and bytecode cache) does not, and fails with
`ERR_REQUIRE_ESM`. Local runs and the test suites pass anyway, so the problem only shows on Vercel.

What it already broke, and the fix kept in the repo:

| Problem                                                                                          | Fix                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@nestjs/throttler` (CommonJS, latest 6.8.0, no NestJS 12 release) `require()`s `@nestjs/common` | Replaced by our own `RateLimitGuard` in `src/modules/rate-limit/` (same PostgreSQL storage, same 429 and `Retry-After` behaviour). Do not add `@nestjs/throttler` back                                                         |
| `sanitize-html` 2.18 depends on `htmlparser2` 12 (ESM-only)                                      | `sanitize-html` is **pinned to exactly 2.17.5** in `package.json` (last release on `htmlparser2` 10, which also ships CommonJS). Do not bump it with `npm update` or a caret range until Vercel supports `require()` of ESM |
| `NODE_OPTIONS=--experimental-require-module` (Vercel's documented workaround)                    | Tried: the function then failed with `INTERNAL_FUNCTION_INVOCATION_FAILED` and no logs. Do not set it                                                                                                                       |

**Before adding or upgrading any dependency**, check it the way Vercel loads it. Build, then boot
with `require(esm)` switched off, using a production-like environment and a reachable PostgreSQL:

```bash
npm run build
NODE_ENV=production PORT=3100 DATABASE_URL=... JWT_SECRET=<32+ random bytes> \
  node --no-experimental-require-module dist/main.js
curl -s localhost:3100/api/v1/health
```

A `ERR_REQUIRE_ESM` in the output names the offending package pair. Prefer an ESM or dual
(CJS + ESM) package, an older release that is dual, or a small in-repo replacement.

## PDF invoices (`pdfkit`)

- `src/modules/order/invoice/invoice.pdf.ts` imports Helvetica and registers it. Without that,
  pdfkit reads font metrics from disk on first use, which a deployment may not package. Register
  any further built-in font the same way.
- The built-in fonts are Latin only. Bangla needs an embedded Unicode font (not added).

## `src/main.ts` rules

- **Keep `bufferLogs: false`** in `NestFactory.create`. With `bufferLogs: true` the function never
  started on Vercel (no logs, `INTERNAL_FUNCTION_INVOCATION_FAILED` after 60 s), although it worked
  locally and the same app started fine when the logger was not buffered.
- **No top-level `await`.** `bootstrap()` is called with a `.catch` that logs the error and exits.
  Buffered Nest logs are lost on a crash, so a failed start must be logged explicitly.
- **`src/main.ts` must call `NestFactory`.** Vercel finds the entrypoint by looking for
  `src/main.*` that imports NestJS; a file without `NestFactory` fails the build with
  "No entrypoint found which imports nestjs".
- It must keep calling `app.listen(PORT)`; Vercel's preset runs the listening app.

## Build and config

- **`vercel.json` has `"framework": "nestjs"`.** Without it Vercel detected the project as Vite (the
  Vitest config files confuse it) and used the wrong build.
- **`helmet` import form** (`src/app.setup.ts`): helmet's types declare only a default export, and
  Vercel's type-check reads that default as the whole module, not the function (local `tsc` reads
  it correctly). `helmetMiddleware()` follows `.default` until it finds a function, which compiles
  and runs under both. Do not "simplify" it back to `import helmet from 'helmet'`.
- **Vercel runs its own TypeScript check** after `nest build` (error code `NODE_TYPESCRIPT_ERROR`),
  with different resolution than `tsc -p tsconfig.json`. A build can pass locally and fail there.
- **Swagger UI loads its CSS and scripts from a CDN** (`src/config/swagger.setup.ts`). On Vercel the
  `swagger-ui-dist` files are not packaged into the function (`vercel.json` `functions.includeFiles`
  is refused for the NestJS preset: "doesn't match any Serverless Functions inside the `api`
  directory"), so `/api/docs/swagger-ui.css` and the bundles answer 404 and the page is blank even
  though `/api/docs` answers 200. The CDN version must match `npm ls swagger-ui-dist`, and the CDN
  origin is allowed in the Content-Security-Policy in `src/app.setup.ts`. The two 404s for the local
  files in the browser console are expected and harmless. Check Swagger in a browser after a deploy.
- `NODE_ENV` must be `production` when `VERCEL_ENV=production`, and production refuses the
  `.env.example` `JWT_SECRET`; the app exits at startup otherwise (by design).
- Schema changes are SQL migrations in `drizzle/`: change `src/database/schema/`, run
  `npm run db:generate`, commit the new file and run `npm run db:migrate` against each database
  ([data-model.md](data-model.md#migrations)).
- Relative imports end in `.js`, tests use `vi.fn()`, and an injected class is never `import type`
  (dependency injection needs the runtime reference). See `AGENTS.md`.
- npm 10 can crash on `npm install <pkg>` with `Cannot read properties of null (reading
'edgesOut')`; use `npx npm@11 install <pkg>`.

## Vercel CLI and deploy hygiene

- A deploy is blocked when the latest commit's author email is not on the Vercel account. Deploy a
  copy without `.git` or add the email ([deployment.md](deployment.md#redeploy)).
- `vercel link` appends `.vercel` and `.env*` to `.gitignore` (the second line would also ignore
  `.env.example`; revert it with `git checkout -- .gitignore`) and writes `.env.local` containing a
  token. Delete that file.
- Never ship `.env`, `.env.*` or `.git` to Vercel; the redeploy `rsync` excludes them.
- The deploy output says `Production: https://rs-stationers-<hash>-....vercel.app`; that URL is
  behind Vercel Authentication. Test the alias `https://rs-stationers-api.vercel.app`.
- The alias may serve the previous deployment for a few seconds after "ready".

## Debugging a function that will not start

Symptom: requests hang about a minute then answer `INTERNAL_FUNCTION_INVOCATION_FAILED`, and
`vercel logs` shows nothing for the new deployment. Method that found the causes:

1. Reproduce locally with `node --no-experimental-require-module dist/main.js` (above). If that
   fails, you have the answer.
2. If local is fine, deploy a **throwaway probe** (from a copy, never commit it): replace
   `src/main.ts` with a tiny server that imports `NestFactory` (so Vercel detects Nest), listens
   at once on `process.env.PORT`, and on the first request `import()`s `./app.module.js`, runs
   `NestFactory.create` with a collecting logger and a timeout, then returns the stages reached and
   the error text as JSON. This separates "the database is unreachable" from "app code stalls".
3. Change one thing at a time (this is how `bufferLogs` was found) and redeploy the copy.

## Application behaviour worth knowing

- **The startup log says `AuthenticationStorage: in-memory stores`.** It is informational today:
  tokens are verified by our own `CustomerTokenProvider`, revocation is stored in PostgreSQL
  (`revoked_tokens`) and the password-version check reads the customer, so nothing relies on that
  store. If you ever enable a feature of `@nestjs/authentication` that keeps state (refresh tokens,
  API keys, sessions), first give it a shared store: serverless instances do not share memory and
  production would otherwise lose that state on every cold start.
- **Roles come from the database on every admin call**, never from the token, by design: demoting
  an administrator takes effect at once.
- **A route with no access decorator is denied** (`@Can.Anyone()`, `@RequirePermission(...)` or
  `@Public()` is required). A new endpoint that "always returns 403" has forgotten one.
- **Storefront and admin envelopes differ** on purpose (the Flutter app depends on the legacy one);
  do not unify them.
- **Dhaka time:** a date without a time means that whole Dhaka day. Use `@DayBoundaryDate`.
- **Activity log skips request bodies** on purpose (they can hold passwords).
- **Neon compute scales to zero** when idle: the first request after a quiet period waits a moment
  for the database to wake ([deployment.md](deployment.md#neon-notes)).
- **Keep every database call of a transaction on its transaction.** The pool holds 5 connections: a
  read made on the pool from inside `TransactionRunner.run` takes a second connection while the
  transaction holds one, and a burst of requests then waits for each other until the 5-second
  connection timeout. Read first, or pass the transaction (`executor`) down.
- **Descending indexes are `NULLS FIRST`** (`desc().nullsFirst()` in the schema): PostgreSQL sorts
  `DESC` with nulls first, and an index with another null order cannot serve `ORDER BY ... DESC`.
- **Payload limits on Vercel:** 4.5 MB request and response, hence the 4 MB picture and CSV caps.
