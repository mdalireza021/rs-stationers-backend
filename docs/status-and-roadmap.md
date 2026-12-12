# Status and roadmap

_Purpose: where the project stands and what comes next. This is the page most likely to go stale:
update it when something here changes. Last verified against commit `3be726a` (2026-12-07)._

## Done

- Complete storefront API for the Flutter app and the planned website: catalog and search, product
  page, cart, wishlist, delivery charges by place, cash-on-delivery checkout, order history,
  customer account, address book, password recovery.
- Complete admin API (117 endpoints, [reference](admin-api/README.md)): catalog, orders and their state machine, customers,
  shipping, directory, settings, topics, home slider, email queue and templates, activity log,
  reports and dashboard, CSV exports, picture upload, maintenance.
- Mobile API: device registration (`POST /appstart`), admin device list, Firebase service account
  storage.
- Push notifications (Android, FCM): order updates, admin campaigns (all devices, one device, one
  customer), campaign templates, editable order wording, an on/off setting, history
  ([admin guide](admin-push-notifications-api.md)). Live since 2026-12-09; off until an admin turns it on.
- Widget zones: shop-owner hand-picked, ordered product lists (Featured, Trending, Special offers...),
  15 admin routes under `/admin/widget-zones` and customer routes under `/storefront/widget-zones`. Live since
  2026-12-12 ([admin guide](WIDGET_ZONE_ADMIN_API_DOCUMENTATION.md)). The six starter zones exist (empty) until an admin fills them.
- Roles and permissions, rate limiting, activity log, email outbox and retry job.
- Test suites (unit, e2e, integration) and CI.
- **Deployed:** https://rs-stationers-api.vercel.app on Vercel with PostgreSQL on Neon, Swagger public
  ([deployment.md](deployment.md)).

## Known gaps and decisions pending

| Item                                                       | Effect                                                                            | What to do                                                                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| SMTP not configured                                        | No order emails; password recovery answers 503                                    | Set `SMTP_HOST`, `EMAIL_FROM`, ... on Vercel; set `CRON_SECRET` in GitHub for the 5-minute job                                          |
| Apps do not call the mobile API yet                        | No devices are registered                                                         | Add FCM and `appstart` to the storefront app and screens to the admin app; upload the Firebase service account                          |
| `WEBSITE_URL` not set                                      | Product share links are null                                                      | Set it when the website exists                                                                                                          |
| New shipping is live but the app builds are not released   | Old storefront builds cannot place orders; old admin charge screens get 404       | Release the app builds and place a test order                                                                                           |
| Demo catalog in the live database                          | Sample products 1001-1003                                                         | Replace through the admin API before trading                                                                                            |
| Work is on `feat/admin-nop-parity`, not merged to `main`   | `main` does not hold the deployed code                                            | Merge [pull request 1](https://github.com/mdalireza021/rs-stationers-backend/pull/1)                                                    |
| Manual deploys only                                        | Each release needs the CLI steps                                                  | Connect the GitHub repo to Vercel once the commit-author email issue is solved ([gotchas.md](gotchas.md#vercel-cli-and-deploy-hygiene)) |
| `sanitize-html` pinned, `@nestjs/throttler` replaced       | Dependency upgrades are constrained                                               | Revisit when Vercel supports `require()` of ES modules ([gotchas.md](gotchas.md#vercel-runtime-and-es-modules))                         |
| Free Neon plan                                             | Small storage, compute scales to zero when idle, short restore window             | Move to a paid plan before real orders                                                                                                  |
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
3. **Orders:** list and filter, detail, confirm/process/ship/deliver/mark paid/cancel, notes, edit items and
   addresses, CSV export.
4. **Catalog:** products (stock and published toggles first, full edit later), categories, brands,
   picture upload.
5. **Customers:** search, view, activate/deactivate, unlock.
6. **Shipping, content, settings, email queue, activity log** as later screens.

Server-side items the app may prompt, to decide when they appear:

- A "who am I / my permissions" endpoint (today the app probes an admin route).
- Push to the **store owner** for new orders (customers' pushes are built; the owner still gets email to `STORE_OWNER_EMAIL` once SMTP is on). iOS push, a per-customer campaign opt-out and an in-app notification inbox are not built.
- A smaller order-list payload for mobile if the list response proves heavy.

## Where the full history is

`git log` on `feat/admin-nop-parity`. Commits follow `type(scope): summary`; the feature commits
(`feat(orders): ...`, `feat(topics): ...`) each describe one area, and `fix(deploy)` records the
Vercel work.

## System management (branch `feature/admin-system-backup-restore`)

Built and tested against a real local PostgreSQL 17 (integration tests, `pg_dump`/`pg_restore` round trip).
Not yet run against live Neon, GitHub Actions, R2 or Vercel: that needs the credentials listed in
`docs/deployment.md` ("System management setup"). Not built: automatic purge of expired backups, cancelling a
running restore, rollback of a deployment.
