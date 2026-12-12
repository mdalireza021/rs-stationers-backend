# Deployment log

_Purpose: what each production deployment shipped and how it was checked. Newest first. The steps
are in [deployment.md](deployment.md#redeploy). No secrets, account identifiers or per-deployment
Vercel URLs here._

## Entry template

Copy this above the newest entry. Write what happened, including failures and anything skipped.

```markdown
## YYYY-MM-DD: short title

- Tag / commit: `deploy-YYYY-MM-DD` (`<sha>`), pull request link
- Previous: tag or commit of the deployment before
- Changes:
- Client impact: breaking or behaviour changes for the apps
- Environment: variables added, changed or removed (names only)
- Database: indexes, migrations, seeds run
- Checks: local suites, CI, live checks, with results
- Not verified: what was skipped and why
- Result: succeeded, failed or rolled back, with follow-ups
```

## 2026-12-12 (3): widget zones

- Tag / commit: `deploy-2026-12-12-3` (`987a1e3`, merge of `feature/widget-zone-management`)
- Previous: `deploy-2026-12-12-2` (`3bba9b6`)
- Changes: widget zones: 15 admin routes under `/admin/widget-zones` (`ManageContent`), customer routes
  `GET /storefront/widget-zones` and `/:systemName/products`, seed script `db:seed:widget-zones`.
  Handover: [WIDGET_ZONE_ADMIN_API_DOCUMENTATION.md](WIDGET_ZONE_ADMIN_API_DOCUMENTATION.md)
- Client impact: additive only; no existing route changed
- Environment: no changes
- Database: backup taken first; migration `0021_widget_zones` applied (two new tables, existing tables
  untouched); 22 migrations recorded. Starter zones seeded afterwards with `db:seed:widget-zones` (6 added, all
  active and empty; live list checked)
- Checks: local: format, lint, build, unit (1278), e2e (287), integration (345); rehearsal on a fresh
  database (migrate twice, boot with `--no-experimental-require-module`). Live: health 200 with the
  database connected; `GET /storefront/widget-zones` 200 with an empty list; `/admin/widget-zones` 401
  without a token; 11 widget zone paths in `/api/docs-json`; `/api/docs` 200
- Not verified: admin writes on production (need an administrator session); Swagger UI not opened in a
  browser; deployed from a copy without `.git`
- Result: succeeded

## 2026-12-12 (2): mobile envelope and storefront hardening

- Tag / commit: `deploy-2026-12-12-2` (`3bba9b6`)
- Previous: `deploy-2026-12-12` (`18e015c`)
- Changes: `8553d7e` hardens the home, cart and wishlist storefront APIs; `3bba9b6` makes storefront
  200 responses return `Message: "Request completed successfully"` instead of an empty string
  (`ErrorList` keeps `[""]` on success); API docs and tests updated. `git log deploy-2026-12-12..deploy-2026-12-12-2`
  lists the commits
- Client impact: `Message` on mobile 200 responses is no longer `""`. An app that tests `Message == ""` to
  detect success must test the status code instead. See the commit message of `8553d7e` for the cart and
  wishlist behaviour changes
- Environment: no changes
- Database: no migrations
- Checks: local: format, lint, build, unit (1267), e2e (287). Integration not run (`TEST_DATABASE_URL` not
  set on this machine). Live: health 200 with the database connected; Swagger UI 200; `GET /home/applandingsettings`
  and `/home/featuredproducts` return the new `Message` and `ErrorList: [""]`; `/admin/coupons` 401 without a token
- Not verified: cart, wishlist and order routes on production (they need a customer and write data);
  Swagger UI not opened in a browser; deployed from a copy without `.git`
- Result: succeeded

## 2026-12-12: coupon system rebuild

- Tag / commit: `deploy-2026-12-12` (`18e015c`, the merge of `feature/coupon-system-rebuild` into `dev`)
- Previous: `deploy-2026-12-10-3` (`4c4eb42`)
- Changes: the old discount system is removed. New coupons: admin API (`/admin/coupons`, 8 routes) and
  storefront API (available coupons, apply, validate, read, remove); coupons are reserved, redeemed and
  released with the order, snapshotted on it, and usage limits are enforced by a database trigger
- Client impact: **breaking for old app builds.** The discount admin routes, the cart's coupon codes and
  the discount fields are gone (`/admin/discounts` now answers 404). The apps must be the coupon builds
  (admin app and storefront `dev` after the merge)
- Environment: no changes
- Database: `pg_dump` backup taken first (custom format, kept locally, outside the repository), then
  migrations `0016` to `0020` applied with the direct connection (21 recorded; the six coupon tables exist).
  `0016` dropped the old `discounts` and `discount_usage_history` tables and the cart's old coupon codes
  column; the two tables were empty before (checked), and the store had no orders. The migrations ran
  a few minutes before the new code went live; the previous code was running meanwhile
- Checks: local before the deploy: format, lint, build, unit (1261), e2e (287), integration (310) on a
  scratch PostgreSQL 17, migrations on an empty database, no schema drift. Live: health 200 with the
  database connected; admin coupons, storefront coupon list, applied coupon and apply routes answer 401 without a
  token; `/admin/discounts` 404; storefront categories 200; Swagger JSON holds 200 paths, 9 of them coupon
  paths; Swagger UI answers 200; no error lines in the production logs of the first minutes
- Not verified: creating or applying a coupon, or placing an order, on production (they would write
  data); Swagger UI was not opened in a browser; deployed from a copy without `.git` (commit author is
  not a Vercel team member)
- Result: succeeded

## 2026-12-10 (third): variant catalog, inventory and checkout

- Tag / commit: `deploy-2026-12-10-2` (`3fb8b83`), then `deploy-2026-12-10-3` (`4c4eb42`)
- Changes: the new catalog (admin and storefront APIs), variants, pricing, inventory and
  reservations; cart, checkout and orders accept variants. `-3` only gives two new request classes
  unique names, so the API reference is right
- Client impact: additive. Cart and order lines of variants have `ProductId` `0` and a `VariantId`
- Environment: no changes. New daily cron: reservation expiry
- Database: `pg_dump` backup taken, then migration `0015` applied (16 migrations recorded;
  `0005` to `0014` had been applied earlier)
- Checks: format, lint, build, unit (1260), e2e (298), integration (249). Live: health 200,
  storefront catalog and guest cart 200, admin routes 401 without a token
- Not verified: creating a product or placing an order on production (they would write data); the
  integration suite has not run against Neon; deployed from a copy without `.git` (commit author
  is not a Vercel team member)
- Result: succeeded

## 2026-12-10: district-based shipping

- Tag / commit: `deploy-2026-12-10` (`fb80957`), branch `feat/postgres-neon`
- Previous: `deploy-2026-12-09-2` (`db4178a`)
- Changes: one charge per shipping method and one method per district; signed shipping quote;
  price history; reading one activity log entry and clearing the log
- Client impact: **breaking**: `POST /checkout/confirm` requires `ShippingQuote`
  ([storefront guide](storefront-mobile-shipping-api.md)); `/admin/shipping/rates` is removed
  ([admin guide](admin-shipping-api.md)). The new app builds were not released with it
- Environment: none changed
- Database: migration `0004_district_shipping` applied with `db:migrate`, then `db:seed:shipping`
  (created Inside Dhaka tk 80 and Outside Dhaka tk 150, mapped 64 districts). Before it production
  had no shipping methods, rates or orders
- Checks: format, lint, unit (1223), e2e (298), integration (145, local PostgreSQL), build, boot with
  `--no-experimental-require-module` passed. Live: health 200 with the database connected, the new
  routes in the live OpenAPI, admin shipping routes 401 without a token, the old rates route 404, the
  quote route 401 for a guest
- Not verified: a signed-in quote and a test order, and the admin routes with a token (no production
  account was used)
- Result: succeeded. Follow-ups: place a test order; release the app builds

## 2026-12-09: Android push notifications

- Tag / commit: `deploy-2026-12-09-2` (`db4178a`), branch `feat/postgres-neon`
- Previous: `deploy-2026-12-09` (`1a62e42`)
- Changes: push notifications over FCM for Android. Order updates push to the customer's devices;
  admins send campaigns (all devices, one device, one customer), keep campaign templates, reword or
  switch off each order push, turn push off entirely, and read the history. 15 new admin routes under
  `/admin/push` and `/admin/settings/push`, permission `ManagePush`. Purge job also deletes push
  history older than 90 days
- Client impact: none breaking. The storefront app must handle `itemType`/`itemId` in the push data
  ([guide](mobile-app-integration.md)); the admin app gets new screens
  ([guide](admin-push-notifications-api.md)). Push stays **off** until an admin turns it on
- Environment: none changed
- Database: migration `0003_push_notifications` applied with `db:migrate` before the deploy (new:
  `push_templates`, `push_event_templates`, `push_notifications`)
- Checks: format, lint, unit (1211), e2e (296), integration (115, local PostgreSQL), build, boot with
  `--no-experimental-require-module` passed. Live: health 200 with the database connected, the four
  checked push routes answer 401 without a token, 9 push paths in the live OpenAPI, no errors or 5xx
  in the production logs for the first ten minutes
- Not verified: an actual push to a phone (no devices registered, and the Firebase key and the
  administrator account were not touched here); the admin-only routes with a token
- Result: succeeded. To start using it: upload the Firebase key, turn on `pushEnabled`, send to one
  registered device first

## 2026-12-09: MongoDB replaced by PostgreSQL on Neon

- Tag / commit: `deploy-2026-12-09` (`1a62e42`), branch `feat/postgres-neon`
- Previous: `deploy-2026-12-08-4` (`28e98c7`)
- Changes: the database moved from MongoDB Atlas to PostgreSQL on Neon (Drizzle ORM, `pg`, SQL
  migrations in `drizzle/`); a daily purge cron replaces the TTL indexes
  (`/api/v1/internal/jobs/purge-expired`, 03:00 UTC); maintenance `system-info` now reports
  `postgresVersion` and `tables`
- Client impact: **breaking**: cart and wishlist line ids (`Items[].Id`, `/shoppingcart/items/{itemId}`,
  `/wishlist/items/{itemId}`, admin `lineId`) are integers, not 24-character strings. The storefront
  app must send and read integers. No data was migrated: carts, accounts and orders of the old
  database do not exist in the new one
- Environment: `DATABASE_URL` added (Neon pooled string); `MONGODB_URI` no longer used
- Database: new Neon project (production branch, Singapore); migrations `0000` to `0002` applied
  with `db:migrate`; `db:seed:directory` (64 districts, 10 areas) and `db:seed:topics` (5 topics)
  run. No demo catalog, no administrator yet
- Checks: format, lint, unit (1151), e2e (296), integration (106, on a local PostgreSQL 16), build,
  and booting `dist/main.js` with `require(esm)` off passed. Live: health 200 with the database
  connected, API docs 200 with the integer cart item route, districts and topics served from Neon
- Not verified: a checkout or any write through the live API; the purge cron has not run yet; the
  integration suite has not run against Neon; deployed from a copy without `.git` (commit author
  is not a Vercel team member)
- Result: succeeded. Follow-ups: register and grant the first administrator, add the real catalog,
  update the storefront app for integer line ids

## 2026-12-08: cart page progress and add to cart from product cards

- Tag / commit: `deploy-2026-12-08-4` (`28e98c7`)
- Previous: `deploy-2026-12-08-3` (`07de18a`)
- Changes: free delivery and minimum order progress on the cart; move a cart line to the wishlist;
  `GET /shoppingcart/products` and `PUT /shoppingcart/products/{productId}` for the quantity control
  on product cards; order minimum and maximum quantities in product lists
- Client impact: additions only. See [cart page](mobile-cart-api.md) and
  [add to cart from the product card](mobile-quick-add-api.md)
- Environment: no changes
- Database: nothing run (no schema or index changes)
- Checks: lint, unit (1162), e2e (296), integration (105), build and loading the modules with
  `require(esm)` off passed. Live: health 200 with the database connected, the new paths in the API
  docs, Swagger UI renders; with a guest test device, the new routes answered as expected for a
  product with attributes, one with buying disabled, a removal, an unknown product and a negative
  quantity; no errors in the logs read
- Not verified: a successful add on production (the one product found without attributes,
  Dust-Free Eraser, has buying disabled); move to wishlist and the new cart fields with a filled cart;
  CI (the branch was not pushed)
- Result: succeeded

## 2026-12-08: order steps, invoices, shipping and directory tools

- Tag / commit: `deploy-2026-12-08-3` (`07de18a`),
  [pull request 1](https://github.com/mdalireza021/rs-stationers-backend/pull/1)
- Previous: `deploy-2026-12-08-2` (`d282edd`)
- Changes: admin order confirm step and a dated status timeline for customers; PDF invoices for
  customers and administrators (new dependency `pdfkit`); one shipping rate for many districts
  (`PUT /admin/shipping/rates/districts`); CSV import and export of districts and areas; the shipping
  estimate is removed and `ShippingMethodId` is optional at checkout
- Client impact: **breaking.** Processing needs a confirmed order and shipping needs a processing
  one. `GET /shoppingcart/estimateshipping` answers 404; the delivery charge is `Data.Shipping` of
  `POST /checkout/summary`. See [order status, admin](admin-order-status-api.md),
  [order status, storefront](mobile-order-status-api.md) and [addresses](mobile-address-api.md)
- Environment: no changes
- Database: nothing run (no new indexes or seeds); the districts CSV was not imported
- Checks: format, lint, unit (1136), e2e (296), integration (100), build, boot with `require(esm)` off
  and CI passed. Live: health 200 with the database connected, 127 API paths including the new ones
  and without the estimate, new protected routes 401 without a token, Swagger UI renders, no errors
  or 5xx in the latest 100 log entries of the new deployment
- Not verified: downloading an invoice, confirming an order and checking out on production (they need
  an account or write data); whether app builds that follow these changes are released
- Result: succeeded

## 2026-12-08: Cloudinary variable

- Tag / commit: `deploy-2026-12-08-2` (`d282edd`)
- Previous: `deploy-2026-12-08` (`d2440ed`)
- Changes: no code changes (only documentation since the previous tag); redeployed to apply a
  corrected `CLOUDINARY_URL`
- Client impact: none
- Environment: `CLOUDINARY_URL` corrected. The first value was rejected by Cloudinary with
  `Invalid Signature` (wrong API secret), so uploads answered 502
- Database: nothing run
- Checks: live health 200 with the database connected, Swagger UI renders; a test picture uploaded
  (201) and its three URLs served at 150, 600 and 800 px
- Not verified: attaching an uploaded picture to a product
- Result: succeeded

## 2026-12-08: new address model

- Tag / commit: `deploy-2026-12-08` (`d2440ed`),
  [pull request 1](https://github.com/mdalireza021/rs-stationers-backend/pull/1)
- Previous: `deploy-2026-12-07` (`3be726a`)
- Changes: addresses have `fullName` and a type; customers can choose a default address; address
  settings (`/admin/settings/address`) decide which fields are shown and required; new
  `GET /directory/addressform` and `GET /district/getareasbydistrictid`; address API guides for both
  apps; preview launch configurations (`09e7596`, development only)
- Client impact: **breaking.** Requests that send `firstName`, `lastName` or `area` get a 400; the
  order CSV export has no `shippingArea` column; `phone` and `streetAddress` may be `null`. See
  [mobile](mobile-address-api.md) and [admin](admin-address-api.md)
- Environment: no changes
- Database: nothing run (no new indexes or seeds); old addresses and orders are read as they are
- Checks: format, lint, unit (1110), e2e (298), integration (92), build, boot with `require(esm)` off
  and CI passed. Live: health 200 with the database connected, 122 API paths including the new ones,
  address form and Dhaka areas 200, address settings 401 without a token, Swagger UI renders, no
  errors or 5xx in the latest 100 log entries of the new deployment
- Not verified: saving an address and placing an order on production (they would write data);
  whether app builds that use the new fields are released
- Result: succeeded

## 2026-12-07: mobile API

- Tag / commit: `deploy-2026-12-07` (`3be726a`),
  [pull request 1](https://github.com/mdalireza021/rs-stationers-backend/pull/1)
- Previous: `828d2a4` (2026-12-06)
- Changes: `POST /appstart`, admin device list, encrypted Firebase service account storage; devices
  follow sign-in, sign-out and account changes; app landing settings return cart and wishlist counts
  and `CountryCode`; storefront API reference and app integration guides
- Client impact: `PUT /admin/settings/app-landing` now requires `countryCode` (`''` is allowed) and
  the `ManageMobileApiConfiguration` permission. `GET /home/applandingsettings` can answer 401 for a
  token its account no longer accepts
- Environment: added `CREDENTIALS_ENCRYPTION_KEY`; removed `NODE_OPTIONS` (hidden value, not
  recoverable; the runbook warns against setting it)
- Database: `db:indexes` run before the deploy, all 22 collections in place (new: `mobile_devices`)
- Checks: format, lint, unit (1101), e2e (291), integration (89), build, boot with `require(esm)` off
  and CI passed. Live: health 200 with the database connected, 119 API paths including the new ones,
  Swagger UI renders, landing settings 200, admin mobile routes 401 without a token, no errors or 5xx
  in the new deployment's logs
- Not verified: `POST /appstart` on production (it would store a fake device); Firebase upload (no
  administrator account yet)
- Result: succeeded

## 2026-12-06: first deployment

Written afterwards from the project docs; what they do not record is unknown.

- Tag / commit: no tag. Code of `828d2a4`, uploaded from the working tree with the Vercel CLI
- Previous: none
- Changes: the storefront and admin API on Vercel (Node 22) with MongoDB Atlas
- Client impact: first release
- Environment: `MONGODB_URI`, `JWT_SECRET`, `CRON_SECRET`, `NODE_ENV`, `SWAGGER_ENABLED`,
  `CORS_ORIGINS`, `APP_NAME`
- Database: demo catalog loaded; other commands run are unknown
- Checks: unknown
- Not verified: unknown
- Result: succeeded. A later upload, without a commit, loaded Swagger UI from a CDN to fix a blank
  `/api/docs` page (date unknown)
