# Architecture

_Purpose: how the app is put together and how a request moves through it. Last verified against
commit `828d2a4`._

## Shape

One NestJS application, split into feature modules under `src/modules/<feature>/`. Each module has
a thin controller, a service holding the business rules, `dto/` (validation and Swagger) and
`schemas/` (types of the Drizzle tables in `src/database/schema/`). There is no separate service layer per client: the website, the Flutter app
and the admin app all call the same routes.

`src/main.ts` creates the app, `src/app.setup.ts` applies the HTTP setup (Helmet, CORS, global
prefix, logger, Swagger). The e2e tests reuse `app.setup.ts`, so tests see production behaviour.
`src/app.module.ts` wires configuration, the database, the global guards, pipe, filter and
interceptor, and every feature module.

## A request, step by step

```mermaid
flowchart LR
  C[Client] --> H[Helmet + CORS + request log]
  H --> D[ClientHeadersGuard<br/>deviceId]
  D --> A[Authentication guard<br/>Token / @Public / optional]
  A --> Z[Authorization guard<br/>@Can.Anyone / @RequirePermission]
  Z --> R[RateLimitGuard<br/>only @RateLimit routes]
  R --> V[ValidationPipe<br/>whitelist, transform]
  V --> K[Controller]
  K --> S[Service]
  S --> M[(PostgreSQL)]
  K --> I[ResponseTransformInterceptor]
  K -.error.-> F[AllExceptionsFilter]
  I --> C
  F --> C
```

1. **Helmet, CORS, logging** (`app.setup.ts`, `common/middleware`). CORS allows the origins in
   `CORS_ORIGINS`. A native mobile app is not subject to CORS.
2. **`ClientHeadersGuard`** (`common/guards`) requires the `deviceId` header. Opt out with
   `@SkipDeviceId()` (health and jobs only).
3. **Authentication** (`@nestjs/authentication`, `modules/auth`). Every route needs a signed-in
   customer unless marked `@Public()` or `@Authenticate({ optional: true })`. The `Token` header is
   a JWT; invalid is 401. Revoked tokens live in `revoked_tokens`.
4. **Authorization** (`@nestjs/authorization`). **A route with no access check is denied.** Customer
   and guest routes carry `@Can.Anyone()`; admin routes carry `@RequirePermission(Permission.X)`
   (`modules/security`). `PermissionPolicy` reads the customer's roles from PostgreSQL on every call
   (never from the token), so role changes apply at once.
5. **`RateLimitGuard`** (`modules/rate-limit`) counts only routes marked `@RateLimit(...)` (sign-in,
   register, password recovery, change password, place order). Counts are in PostgreSQL.
6. **`ValidationPipe`** (global): `whitelist`, `forbidNonWhitelisted`, `transform`. Unknown
   properties are a 400.
7. **Controller to service to PostgreSQL.** Controllers stay thin. Multi-document writes use
   `TransactionRunner` (`database/transaction-runner.ts`), which retries a transaction PostgreSQL aborted (serialization failure or deadlock).
8. **Response.** `ResponseTransformInterceptor` wraps success in the envelope; `AllExceptionsFilter`
   formats errors. Storefront routes get the legacy envelope, admin routes the standard one (see
   [api-guide.md](api-guide.md#3-envelopes)).

## Module map

"Depends on" is what the module imports (`src/modules/<name>/<name>.module.ts`). Modules marked
`-data` hold only schemas and repositories, to break import cycles.

| Module                                 | Serves                                                                                   | Collections                                                               | Depends on                                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `auth`                                 | Token verification                                                                       | `revoked_tokens`                                                          | none                                                                                            |
| `security`                             | roles, permissions, `PermissionPolicy`                                                   | none                                                                      | `customer`                                                                                      |
| `customer`                             | sign-in, register, profile, addresses, password recovery, admin customers                | `customers`                                                               | `auth`, `directory`, `email`, `mobile-api` (data), `shopping-cart`                              |
| `directory` / `directory-admin`        | districts and cities                                                                     | `districts`, `cities`                                                     | `customer`, `shipping` (admin side)                                                             |
| `catalog`                              | categories, brands, products, search, admin catalog, price and stock resolver            | `products`, `manufacturers`, `categories`                                 | none                                                                                            |
| `product`                              | product detail page, attribute change                                                    | none                                                                      | `catalog`, `settings`, `shopping-cart`                                                          |
| `shopping-cart` / `shopping-cart-data` | cart, admin current carts                                                                | `shopping_cart_items`, `cart_states`                                      | `catalog`, `customer`, `settings`, `shipping`                                                   |
| `wishlist`                             | wishlist and move to cart                                                                | `shopping_cart_items` (wishlist type)                                     | `catalog`, `settings`, `shopping-cart`                                                          |
| `shipping`                             | methods, district mappings, charges, resolver                                            | `shipping_methods`, `district_shipping_methods`, `shipping_price_history` | `directory`, `settings`                                                                         |
| `order`                                | checkout, order history, order state machine, admin orders, exports, PDF invoices        | `orders`                                                                  | `catalog`, `customer`, `directory`, `email`, `payment`, `settings`, `shipping`, `shopping-cart` |
| `coupon`                               | whether a coupon applies, what it takes off, each order's use of it; `/admin/coupons`    | `coupons` and its tables                                                  | `catalog-lines`, `variant-pricing`                                                              |
| `payment`                              | `PaymentMethod` interface, cash on delivery                                              | none                                                                      | none                                                                                            |
| `email`                                | outbox, SMTP sender, send-emails job, message templates                                  | `queued_emails`, `message_templates`                                      | none                                                                                            |
| `settings`                             | store, storefront and app-landing settings                                               | `settings`                                                                | none                                                                                            |
| `home`                                 | landing settings, featured products, sliders                                             | `home_sliders`                                                            | `catalog`, `settings`, `topic`                                                                  |
| `mobile-api` / `mobile-device-data`    | app start, admin devices, Firebase service account                                       | `mobile_devices`, `firebase_service_account`                              | `customer`                                                                                      |
| `push`                                 | FCM sender (HTTP v1 over `fetch`), campaigns, campaign and order-push templates, history | `push_templates`, `push_event_templates`, `push_notifications`            | `mobile-api`, `settings`, `email` (background work), `catalog`                                  |
| `topic`                                | content pages (About us, policies)                                                       | `topics`                                                                  | none                                                                                            |
| `report`                               | dashboard and reports (aggregations)                                                     | reads others                                                              | `customer`                                                                                      |
| `activity-log`                         | records admin changes                                                                    | `activity_log`                                                            | none                                                                                            |
| `rate-limit`                           | `@RateLimit()` guard and storage                                                         | `rate_limits`                                                             | none                                                                                            |
| `pictures`                             | picture upload to Cloudinary                                                             | none                                                                      | none                                                                                            |
| `maintenance`                          | delete guest carts, system info                                                          | none                                                                      | `shopping-cart`                                                                                 |
| `health`                               | `GET /health`                                                                            | none                                                                      | none                                                                                            |

Shared code: `src/common` (envelopes, guards, pipes, paging, CSV, utils), `src/config`
(environment schema, typed `AppConfig`, Swagger), `src/database` (connection, `IdSequenceService`,
`TransactionRunner`), `src/shared/constants`.

## Cross-cutting mechanisms

| Concern       | How it works                                                                                                                                                                         | Where                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Public ids    | `IdSequenceService.next(name)` increments a document in `counters`; ids are numbers                                                                                                  | `src/database/id-sequence.service.ts`                         |
| Envelopes     | Interceptor (success), filter (errors), `@ResponseMessage`, `@SkipResponseWrap`                                                                                                      | `src/common/interceptors`, `src/common/filters`               |
| Permissions   | `Permission` enum, `ROLE_PERMISSIONS` map, `@RequirePermission`                                                                                                                      | `src/modules/security`                                        |
| Activity log  | An interceptor records every successful admin write (not request bodies); `@AuditRead()` records CSV exports; `@SkipActivityLog()` skips no-op POSTs                                 | `src/modules/activity-log`                                    |
| Email         | Every email is saved to the outbox first. It is sent right after the response through `waitUntil`; the `send-emails` job retries what failed, claiming each email so none goes twice | `src/modules/email`, `src/common/guards/cron-secret.guard.ts` |
| Rate limiting | `RateLimitGuard` plus `RateLimitStorage` (fixed windows, one atomic upsert)                                                                                                          | `src/modules/rate-limit`                                      |
| Orders        | Placed in a transaction that takes stock; `Idempotency-Key` makes retries safe                                                                                                       | `src/modules/order`                                           |
| Totals        | One place computes line and order subtotals for cart and checkout                                                                                                                    | `src/modules/pricing`                                         |
| Pictures      | `POST /admin/pictures` sends to Cloudinary (4 MB limit from Vercel's body cap)                                                                                                       | `src/modules/pictures`                                        |
| CSV exports   | `@CsvExportRoute` streams a file for orders, products and customers (4 MB cap)                                                                                                       | `src/common/csv`                                              |
| Dates         | Dhaka-day boundaries via `@DayBoundaryDate('start'\|'end')`                                                                                                                          | `src/common/utils/day-boundary.util.ts`                       |
| Config        | Validated at startup; invalid environment stops the app                                                                                                                              | `src/config/validation.schema.ts`, `configuration.ts`         |

## Serverless rules

The app runs as one Vercel function whose instances are short-lived and parallel. So: no state in
process memory that must outlive a request, one shared `pg` pool created at cold start,
and work after the response only through `waitUntil` with an outbox as backup. The Vercel runtime
also has module-loading limits that shape which libraries may be used; they are in
[gotchas.md](gotchas.md).

## System management (development stack)

`src/modules/system/` lets super administrators back up and restore the **development** Neon database and
redeploy the **development** Vercel app from the admin app. Production is never a target.

- Adapters behind abstract classes: `NeonApi`, `ObjectStorage` (S3 or R2, hand-written SigV4), `BackupWorker`
  (GitHub Actions) and `ApplicationManager` (Vercel deploy hook). Each can be replaced.
- `pg_dump`/`pg_restore` run on a GitHub Actions runner (`.github/workflows/db-*.yml`, `scripts/system-db/`),
  never on Vercel. The worker receives ids only and calls back with a per-job HMAC token.
- Jobs are rows in `system_jobs` (+ `system_backups`, `system_deployments`); partial unique indexes enforce one
  active restore and one active redeploy. A signed manifest per job in the bucket survives a restore that
  replaces the tables.
- Roles: `SuperAdministrators` gets restore, recovery-point deletion and redeploy; `Administrators` do not.
- Moving to a dedicated server: implement `BackupWorker` with a local process or systemd timer and
  `ApplicationManager` with systemd or Docker; the API, DTOs and the app stay the same. Neon-native restore
  is replaced by a restore of a `.dump` into a second database followed by a switch.
