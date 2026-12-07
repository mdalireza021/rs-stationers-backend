# Status and roadmap

_Purpose: where the project stands and what comes next. This is the page most likely to go stale:
update it when something here changes. Last verified against commit `828d2a4` (2026-12-06)._

## Done

- Complete storefront API for the Flutter app and the planned website: catalog and search, product
  page, cart, wishlist, coupons, shipping estimate, cash-on-delivery checkout, order history,
  customer account, address book, password recovery.
- Complete admin API (117 endpoints, [reference](admin-api/README.md)): catalog, orders and their state machine, customers, discounts,
  shipping, directory, settings, topics, home slider, email queue and templates, activity log,
  reports and dashboard, CSV exports, picture upload, maintenance.
- Mobile API: device registration (`POST /appstart`), admin device list, Firebase service account
  storage. Not deployed yet.
- Roles and permissions, rate limiting, activity log, email outbox and retry job.
- Test suites (unit, e2e, integration) and CI.
- **Deployed:** https://rs-stationers-api.vercel.app on Vercel with MongoDB Atlas, Swagger public
  ([deployment.md](deployment.md)).

## Known gaps and decisions pending

| Item                                                       | Effect                                                                            | What to do                                                                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| No administrator account yet                               | The admin app cannot sign in as an admin                                          | Register a customer, then `npm run admin:grant` ([deployment.md](deployment.md#make-an-administrator))                                  |
| SMTP not configured                                        | No order emails; password recovery answers 503                                    | Set `SMTP_HOST`, `EMAIL_FROM`, ... on Vercel; set `CRON_SECRET` in GitHub for the 5-minute job                                          |
| Cloudinary not configured                                  | `POST /admin/pictures` answers 503; products have no pictures                     | Set `CLOUDINARY_URL`                                                                                                                    |
| Mobile API not deployed; apps do not call it yet           | No devices are registered                                                         | Set `CREDENTIALS_ENCRYPTION_KEY`, redeploy, run `db:indexes`; add FCM and `appstart` to the storefront app and screens to the admin app |
| `WEBSITE_URL` not set                                      | Product share links are null                                                      | Set it when the website exists                                                                                                          |
| Demo catalog in the live database                          | Sample products 1001-1003, coupons `WELCOME100`, `FREESHIP`                       | Replace through the admin API before trading                                                                                            |
| Work is on `feat/admin-nop-parity`, not merged to `main`   | CI only runs on `main` and pull requests                                          | Open a pull request and merge                                                                                                           |
| Manual deploys only                                        | Each release needs the CLI steps                                                  | Connect the GitHub repo to Vercel once the commit-author email issue is solved ([gotchas.md](gotchas.md#vercel-cli-and-deploy-hygiene)) |
| `sanitize-html` pinned, `@nestjs/throttler` replaced       | Dependency upgrades are constrained                                               | Revisit when Vercel supports `require()` of ES modules ([gotchas.md](gotchas.md#vercel-runtime-and-es-modules))                         |
| Free Atlas M0                                              | 512 MB, idle pause, no backups                                                    | Move to a paid tier before real orders                                                                                                  |
| CORS lists only the API's own origin                       | A website on another origin is blocked in browsers                                | Add its origin to `CORS_ORIGINS`                                                                                                        |
| `Permission.AccessAdminPanel` is not required by any route | An account with only that permission gets nothing; it is only a role marker today | Decide whether the admin app should gate on it                                                                                          |
| Online payments, tax, reviews, customer returns            | Out of scope                                                                      | Not planned                                                                                                                             |

## Next: the admin mobile app

Goal: a mobile app for the shop owner to run the store from a phone. It is a client of the existing
admin API; nothing new is required on the server to start. Read [api-guide.md](api-guide.md) first.

Suggested first milestones, in order (each maps to existing routes):

1. **Sign-in and session:** `POST /customer/login`, store `Token` and `deviceId`, probe
   `GET /admin/reports/dashboard` to confirm the account is an administrator, handle 401/403/429.
2. **Dashboard:** `/admin/reports/*` (sales, orders by status, low stock, best sellers).
3. **Orders:** list and filter, detail, process/ship/deliver/mark paid/cancel, notes, edit items and
   addresses, CSV export.
4. **Catalog:** products (stock and published toggles first, full edit later), categories, brands,
   picture upload (needs Cloudinary).
5. **Customers:** search, view, activate/deactivate, unlock.
6. **Discounts, shipping, content, settings, email queue, activity log** as later screens.

Server-side items the app may prompt, to decide when they appear:

- A "who am I / my permissions" endpoint (today the app probes an admin route).
- Push notifications for new orders (devices and the Firebase key can be stored; sending is not built; email to `STORE_OWNER_EMAIL` exists once SMTP is on).
- A smaller order-list payload for mobile if the list response proves heavy.

## Where the full history is

`git log` on `feat/admin-nop-parity`. Commits follow `type(scope): summary`; the feature commits
(`feat(orders): ...`, `feat(topics): ...`) each describe one area, and `fix(deploy)` records the
Vercel work.
