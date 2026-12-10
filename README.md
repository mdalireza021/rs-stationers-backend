# Rs Stationers – Backend API

REST API for **Rs Stationers**, an e-commerce platform for stationery and office supplies.

This NestJS service is the **single source of truth** for business logic and data. The upcoming
Next.js website and Flutter mobile app both consume the same REST API; neither should hold core
business rules.

> Status: feature-complete for a first release. Configuration, PostgreSQL connectivity, response/error
> conventions, Swagger, a health check, customer sign-in, password change and recovery, the address
> book, catalog browsing and search, the product details page, the shopping cart, shipping
> charges by district and area, the wishlist, districts and cities, discounts and coupon codes, checkout with cash on
> delivery, order history, order emails, rate limiting, admin roles and permissions, store settings,
> the admin activity log, picture uploads, the dashboard and reports, CSV exports, content pages (topics), the home page slider, message templates, and the catalog, customer,
> shipping, discount, order, directory, current carts, maintenance and email admin API are in place. Online payment gateways, tax, reviews and returns are out of scope
> for now.

**Documentation:** the short orientation docs are in [`docs/`](docs/README.md):
[overview](docs/overview.md), [architecture](docs/architecture.md), [data model](docs/data-model.md),
[API guide](docs/api-guide.md) and [admin API reference](docs/admin-api/README.md) (for the admin mobile app), [deployment and runbook](docs/deployment.md),
[gotchas](docs/gotchas.md), [testing](docs/testing.md) and [status and roadmap](docs/status-and-roadmap.md).
Live API: <https://rs-stationers-api.vercel.app> (Swagger at `/api/docs`).

---

## Technology stack

| Concern        | Choice                                                        |
| -------------- | ------------------------------------------------------------- |
| Runtime        | Node.js 22 LTS (ESM)                                          |
| Framework      | NestJS 12 (Express platform)                                  |
| Language       | TypeScript 6 (strict)                                         |
| Database / ORM | PostgreSQL (local or Neon) via Drizzle ORM + `pg`             |
| Configuration  | `@nestjs/config` + class-validator environment schema         |
| Validation     | class-validator / class-transformer (global `ValidationPipe`) |
| API docs       | `@nestjs/swagger` (OpenAPI 3)                                 |
| Security       | Helmet, configurable CORS                                     |
| Quality        | ESLint 10 + typescript-eslint, Prettier, Vitest, Supertest    |
| Hosting target | Vercel (zero-config NestJS support)                           |

## Prerequisites

- **Node.js 22.x** (`.nvmrc` is provided: `nvm use`). Node 20 has reached end of life.
- **npm 10.9+**. If `npm install` crashes with `Cannot read properties of null (reading 'edgesOut')`
  when adding packages, that is an npm 10 bug; run it with `npx npm@11 install <pkg>`.
- **PostgreSQL** 15+: a local server, or a Neon project (see _PostgreSQL setup_).

## Getting started

```bash
nvm use                 # Node 22
npm install
cp .env.example .env    # then set DATABASE_URL
npm run build && npm run db:migrate   # creates the tables
npm run start:dev
```

You can then open:

- Health: <http://localhost:3000/api/v1/health>
- Swagger UI: <http://localhost:3000/api/docs>
- OpenAPI JSON: <http://localhost:3000/api/docs-json>

The app refuses to start when the environment is invalid or PostgreSQL is unreachable at startup (the health check reports it afterwards).

## Environment variables

All variables are validated at startup by [`src/config/validation.schema.ts`](src/config/validation.schema.ts).
An invalid value stops the app with a message listing every problem.

| Variable                     | Required         | Default                          | Description                                                                                                                                                                       |
| ---------------------------- | ---------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | **yes**          | –                                | `postgres://` or `postgresql://` connection string (on Vercel: Neon's pooled one)                                                                                                 |
| `DATABASE_URL_UNPOOLED`      | no               | _(DATABASE_URL)_                 | Neon's direct connection string, used by `npm run db:migrate` and drizzle-kit                                                                                                     |
| `JWT_SECRET`                 | **yes**          | –                                | HS256 secret customer `Token` headers are signed with (as-is). At least 32 bytes: a shorter one logs a warning at startup, and production refuses the `.env.example` placeholder  |
| `NODE_ENV`                   | no               | `development`                    | `development`, `production` or `test`. Must be `production` when `VERCEL_ENV=production`                                                                                          |
| `PORT`                       | no               | `3000`                           | HTTP port (Vercel sets this itself)                                                                                                                                               |
| `API_PREFIX`                 | no               | `api/v1`                         | Global route prefix                                                                                                                                                               |
| `API_VERSION`                | no               | `1`                              | Current API version number                                                                                                                                                        |
| `APP_NAME`                   | no               | `Rs Stationers`                  | Used in health output, logs and the connection's `application_name`                                                                                                               |
| `SWAGGER_ENABLED`            | no               | `true`, or `false` in production | `true`/`false`. When `false` the docs routes are not registered. Unset, it is on except with `NODE_ENV=production`                                                                |
| `SWAGGER_PATH`               | no               | `api/docs`                       | Swagger UI path (JSON at `<path>-json`)                                                                                                                                           |
| `CORS_ORIGINS`               | no               | _(none)_                         | Comma-separated allowed browser origins. Empty in production logs a warning at startup: browsers then cannot call the API                                                         |
| `TRUST_PROXY_HOPS`           | no               | `1`                              | Proxies in front of the app that add to `X-Forwarded-For` (0-10), so the client's address (rate limits, activity log) is right. Vercel has one; `0` when clients connect directly |
| `VERCEL_ENV`                 | no               | _(set by Vercel)_                | `production`, `preview` or `development`. With `production`, `NODE_ENV` must be `production`, and the seed refuses to run                                                         |
| `WEBSITE_URL`                | no               | _(none)_                         | Public website URL: product `ShareUrl` and password recovery links. Without it `ShareUrl` is null and password recovery is off                                                    |
| `RATE_LIMIT_ENABLED`         | no               | `true`                           | `false` turns every rate limit off (e.g. for load tests)                                                                                                                          |
| `SMTP_HOST`                  | no               | _(none)_                         | SMTP server. Unset: email is off, nothing is queued, password recovery answers 503                                                                                                |
| `SMTP_PORT`                  | no               | `587`                            | SMTP port                                                                                                                                                                         |
| `SMTP_SECURE`                | no               | `false`                          | `true` for TLS from the start (port 465); otherwise STARTTLS, required when `SMTP_USER` is set                                                                                    |
| `SMTP_USER`                  | no               | _(none)_                         | SMTP user name                                                                                                                                                                    |
| `SMTP_PASSWORD`              | no               | _(none)_                         | SMTP password                                                                                                                                                                     |
| `EMAIL_FROM`                 | with `SMTP_HOST` | –                                | Sender, `no-reply@example.com` or `Rs Stationers <no-reply@example.com>`                                                                                                          |
| `STORE_OWNER_EMAIL`          | no               | _(none)_                         | Gets an email for every new order                                                                                                                                                 |
| `CRON_SECRET`                | no               | _(none)_                         | At least 16 characters. The send-emails job requires `Authorization: Bearer <CRON_SECRET>`; unset, the job refuses every call                                                     |
| `CLOUDINARY_URL`             | no               | _(none)_                         | `cloudinary://<api key>:<api secret>@<cloud name>` (Cloudinary console → API Keys). Unset: picture uploads answer 503                                                             |
| `CLOUDINARY_FOLDER`          | no               | `rs-stationers`                  | Cloudinary folder for uploaded pictures                                                                                                                                           |
| `CREDENTIALS_ENCRYPTION_KEY` | no               | _(none)_                         | 32 bytes in base64 (`openssl rand -base64 32`). Encrypts the Firebase service account. Unset: its upload answers 503                                                              |

`.env` is git-ignored. Never commit real credentials.

## PostgreSQL setup

**Local:**

```bash
brew install postgresql@17 && brew services start postgresql@17
createdb rs_stationers
```

then in `.env`:

```
DATABASE_URL=postgresql://localhost:5432/rs_stationers
```

and create the tables with `npm run build && npm run db:migrate`. Docker works too:
`docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:17`.

**Neon (hosted, used on Vercel):**

1. Create a project at neon.com (Postgres 17, the region closest to your Vercel function).
2. Under **Connect**, copy two connection strings: the **pooled** one (the host contains
   `-pooler`) and the **direct** one.
3. Put the pooled string in Vercel as `DATABASE_URL`, or add the Neon integration to the Vercel
   project, which sets it for you. Keep the direct string only in a git-ignored file such as
   `.env.production.local` (`DATABASE_URL_UNPOOLED`), and use it for `npm run db:migrate`.
4. Create a Neon branch (for example `dev`) to test against, so production data is never touched.

```
DATABASE_URL=postgresql://<user>:<password>@<endpoint>-pooler.<region>.aws.neon.tech/<db>?sslmode=require
```

Connection behaviour ([`src/database/database.module.ts`](src/database/database.module.ts)):

- One application-wide `pg` pool, created when the app boots and injected as `DATABASE`
  (a Drizzle database). `max=5` connections (small pools suit serverless instances behind Neon's
  PgBouncer), a 5-second connection timeout and a 10-second idle timeout.
- The schema is SQL migrations in `drizzle/`, generated from `src/database/schema/`:
  `npm run db:generate` after a schema change, `npm run build && npm run db:migrate` to apply them
  (see [docs/data-model.md](docs/data-model.md#migrations)).
- Credentials are masked in every logged or thrown error.
- Tables: `customers`, `counters`, `revoked_tokens`, `products`, `product_combinations`,
  `manufacturers`, `categories`, `shopping_cart_items` (cart and wishlist lines, told apart by
  `shopping_cart_type`), `districts`, `cities`, `settings`, `shipping_methods`, `district_shipping_methods`, `shipping_price_history`,
  `orders`, `discounts`, `discount_usage_history`, `cart_states` (the coupon codes applied to each
  cart), `queued_emails` (the email outbox), `rate_limits` (request counts), `activity_log` (admin
  changes), `topics` (content pages), `home_sliders` (the home page slides), `message_templates`
  (how the store's emails are worded), `mobile_devices` and `firebase_service_account`.
- PostgreSQL has no time-to-live indexes: a daily Vercel cron (`/api/v1/internal/jobs/purge-expired`,
  03:00 UTC) deletes what has expired ([docs/data-model.md](docs/data-model.md#expiry-the-purge-job)).
- Public numeric ids (`customerId`, `districtId`, ...) come from named sequences in `counters`
  through `IdSequenceService` ([`src/database/id-sequence.service.ts`](src/database/id-sequence.service.ts)).
- Load sample data for development with `npm run build && npm run db:seed`: two brands, categories
  1-4 (Footwear, and Stationery with Notebooks and Erasers), products 1001-1003, shipping methods
  1-2 (Standard: 60 in Dhaka, 120 elsewhere; Express: 150, Dhaka only), and discounts 1-3 (10% off
  notebooks; coupon codes `WELCOME100` and `FREESHIP`), see
  [`src/scripts/seed-products.ts`](src/scripts/seed-products.ts). It is safe to re-run, moves the id
  sequences past the sample ids so admin-created items never collide with them. It refuses:
  - a database that has orders, always (it is a live store);
  - a production database (`NODE_ENV` or `VERCEL_ENV` is `production`) unless run with
    `npm run db:seed -- --force`;
  - a PostgreSQL on another machine (anything but `localhost`, `127.x.x.x`, `::1`, `*.localhost` or a
    Unix socket; every Neon database) unless run with `-- --allow-remote`. A production
    database needs both flags.
- Load the 64 districts of Bangladesh and the main areas of Dhaka with
  `npm run build && npm run db:seed:directory`. It only inserts what is missing, never changes
  existing districts or cities, and is safe to run against production.
- Add the system content pages (About us, shipping information, return policy, privacy notice,
  conditions of use) with `npm run build && npm run db:seed:topics`. It only adds the ones missing,
  matching system names without case, never changes a topic, and is safe to run against production.
  Edit their placeholder text through `/api/v1/admin/topics`.
- Make the first administrator in one step with `npm run build && npm run admin:create -- --email <email> --first <name> --last <name>` (it asks for the password in the terminal). Or register the customer through the API, then run
  `npm run build && npm run admin:grant -- --email <email>` (role `Administrators` by default; pass
  `--role <role>` for another; the customer keeps `Registered` too). It applies to the customer's
  next request, with the Token they have.

## API conventions

All routes are served under the global prefix: `/api/v1/...`.

**Success** (added by `ResponseTransformInterceptor`):

```json
{
  "success": true,
  "message": "Request completed successfully",
  "data": {},
  "timestamp": "2026-12-04T09:00:00.000Z"
}
```

- `@ResponseMessage('...')` sets `message` for a route.
- `@SkipResponseWrap()` returns the handler result untouched. Use it for streams, file downloads, redirects,
  or webhooks that expect a specific body. `StreamableFile` results are never wrapped.
- HTTP status codes are kept as set by the handler (`@HttpCode`, 201 for POST, and so on).

**Error** (from `AllExceptionsFilter`), on admin, job and health routes:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-04T09:00:00.000Z",
  "path": "/api/v1/admin/products",
  "errors": ["name should not be empty"]
}
```

- Storefront routes (everything under `/api/v1` except `admin`, `internal` and `health`) answer
  errors in the mobile `{ Data, Message, ErrorList }` envelope instead, including errors that never
  reach a controller: malformed JSON, a body over the size limit (413) and an unknown route (404).
- `errors` appears only when there are details, such as validation messages.
- Unknown errors become `500`. Their message is shown outside production only, and the stack is logged
  server-side.
- The `path` field never includes the query string.

**Validation:** a global `ValidationPipe` runs with `whitelist`, `forbidNonWhitelisted` and `transform`.
Unknown properties are rejected with 400. Note that `@IsOptional()` also lets `null` through; use
`@ValidateIf((_, v) => v !== undefined)` when a field may be omitted but must not be null.

### Dates

The store keeps Dhaka time (UTC+06:00, no daylight saving time). Date filters and date ranges
(`createdFrom`/`createdTo` on the admin order list and activity log, a discount's
`startDate`/`endDate`) take a date and time with its offset (`2026-12-31T10:00:00+06:00`) or a date
alone (`2026-12-31`). A date alone is that whole day in Dhaka: a "from" or start date begins at
00:00:00.000, a "to" or end date ends at 23:59:59.999, so `createdTo=2026-12-31` includes the
orders of the 31st. A day that does not exist (`2026-02-30`) is a 400. In a DTO, use
`@DayBoundaryDate('start' | 'end')` (`src/common/utils/day-boundary.util.ts`) with `@IsDate()`.
Dates in responses are UTC (`...Z`).

### Health check

`GET /api/v1/health` runs `select 1` against PostgreSQL.

```bash
curl -i http://localhost:3000/api/v1/health
```

`200 OK`

```json
{
  "success": true,
  "message": "Rs Stationers API is running",
  "data": {
    "application": "Rs Stationers",
    "environment": "development",
    "database": "connected"
  },
  "timestamp": "2026-12-04T09:00:00.000Z"
}
```

`503 Service Unavailable` (database not reachable)

```json
{
  "success": false,
  "message": "Rs Stationers API is unhealthy",
  "statusCode": 503,
  "timestamp": "2026-12-04T09:00:00.000Z",
  "path": "/api/v1/health",
  "errors": ["Database is disconnected"]
}
```

### Swagger

Served at `/api/docs` when Swagger is on: by default outside production, and in production only with
`SWAGGER_ENABLED=true`. Two API-key security schemes are registered for the client headers:
`deviceId` and `token`. Use **Authorize** to set them once for every request. Document an endpoint's
headers with `@ApiClientHeaders('optional' | 'required')`.

### Request headers

Clients send these headers on every request:

| Header         | Required                   | Purpose                                                                                                                                                                                     |
| -------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deviceId`     | **yes** (except `/health`) | Stable device id: 1-128 letters, digits, `.`, `_`, `:` or `-`. Missing or invalid is a 400.                                                                                                 |
| `Content-Type` | with a body                | `application/json`                                                                                                                                                                          |
| `User-Agent`   | no                         | `rsstationers.flutter/v1` identifies the Flutter app (`isMobileApp`)                                                                                                                        |
| `Token`        | when signed in             | Customer JWT (HS256 with `JWT_SECRET`; `CustomerId`, `iat`, `exp`, a random `jti` and the account's token version `pv` claims; a Token without `pv` counts as version 0). Invalid is a 401. |

- `ClientHeadersGuard` (global) checks `deviceId`. Opt a route out with `@SkipDeviceId()`, for
  infrastructure routes only. Read the values in a handler with `@Client()`.
- `@nestjs/authentication` (global guard, `src/modules/auth`) verifies `Token`. **Every route requires a
  signed-in customer by default.** Use `@Authenticate({ optional: true })` for routes guests may call
  (a `Token` that is sent must still be valid), or `@Public()` to skip authentication entirely. Read
  the customer with `@CurrentUser()` (`{ customerId, issuedAt }`) or `AuthenticationContext`.
- `@nestjs/authorization` (second global guard) **denies every route that declares no check**. Mark
  customer and guest routes `@Can.Anyone()`, and admin routes `@RequirePermission(Permission.X)`
  (`src/modules/security`). `@Public()` routes need neither. At startup it logs any route it denies.

### Roles, permissions and the admin API

- Customers have `roles` (`Administrators`, `Registered`; customers saved before roles existed count as
  `Registered`). Guests are a `deviceId` without a Token and have no roles.
- Each role grants permissions (`ManageSettings`, `ManageCatalog`, `ManageOrders`, ...), defined in
  code in [`src/modules/security/permissions.ts`](src/modules/security/permissions.ts).
  Administrators have them all.
- `@RequirePermission()` loads the customer's current roles from PostgreSQL on every call, so role
  changes apply at once. No Token is a 401, a Token without the permission is a 403.
- Admin routes live under `/api/v1/admin/<feature>` in an `admin-<feature>.controller.ts` of the
  feature module. They use the standard `{ success, message, data }` envelope (camelCase) and need
  the `deviceId` header and an administrator's `Token`.

| Route                                                                                                                     | Permission                     | Purpose                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/v1/admin/settings`                                                                                              | `ManageSettings`               | Store settings: minimum order subtotal, free shipping threshold, guest checkout, COD fee                                                                                                                                                                                                               |
| `PUT /api/v1/admin/settings`                                                                                              | `ManageSettings`               | Replace every store setting; applies to the next request everywhere                                                                                                                                                                                                                                    |
| `GET\|PUT /api/v1/admin/settings/storefront`                                                                              | `ManageSettings`               | Storefront settings: cart and wishlist on or off, the product page return policy, store closed                                                                                                                                                                                                         |
| `GET\|PUT /api/v1/admin/settings/address`                                                                                 | `ManageSettings`               | Address settings: email, phone and zip code shown and required, country shown, street required, addresses per customer                                                                                                                                                                                 |
| `GET\|PUT /api/v1/admin/settings/app-landing`                                                                             | `ManageMobileApiConfiguration` | What the app shows on launch: home page sections, the slider, app versions and forced updates, store links, logo                                                                                                                                                                                       |
| `GET /api/v1/admin/mobile-devices[/:mobileDeviceId]`                                                                      | `ManageMobileDevices`          | Registered phones; see [Mobile API](#mobile-api)                                                                                                                                                                                                                                                       |
| `GET\|PUT /api/v1/admin/firebase-service-account`                                                                         | `ManageFirebaseServiceAccount` | Firebase key file status and upload; see [Mobile API](#mobile-api)                                                                                                                                                                                                                                     |
| `GET\|POST /api/v1/admin/categories`                                                                                      | `ManageCatalog`                | List every category (published or not) / create one                                                                                                                                                                                                                                                    |
| `GET\|PUT\|DELETE /api/v1/admin/categories/:categoryId`                                                                   | `ManageCatalog`                | Get, replace or delete a category                                                                                                                                                                                                                                                                      |
| `GET\|POST /api/v1/admin/manufacturers`                                                                                   | `ManageCatalog`                | List every brand / create one                                                                                                                                                                                                                                                                          |
| `GET\|PUT\|DELETE /api/v1/admin/manufacturers/:manufacturerId`                                                            | `ManageCatalog`                | Get, replace or delete a brand                                                                                                                                                                                                                                                                         |
| `GET /api/v1/admin/products`                                                                                              | `ManageCatalog`                | Page of products, newest first; `q` (name, SKU, seName), `categoryId`, `manufacturerId`, `published`                                                                                                                                                                                                   |
| `GET /api/v1/admin/products/export`                                                                                       | `ManageCatalog`                | The products that pass the list's filters as a CSV file (see _CSV exports_)                                                                                                                                                                                                                            |
| `POST /api/v1/admin/products`                                                                                             | `ManageCatalog`                | Create a product with its pictures, specifications, attributes and combinations                                                                                                                                                                                                                        |
| `GET\|PUT\|DELETE /api/v1/admin/products/:productId`                                                                      | `ManageCatalog`                | Get, replace or delete a product                                                                                                                                                                                                                                                                       |
| `PUT /api/v1/admin/products/:productId/published`                                                                         | `ManageCatalog`                | Publish or hide a product (`{ "published": false }`)                                                                                                                                                                                                                                                   |
| `PUT /api/v1/admin/products/:productId/stock`                                                                             | `ManageCatalog`                | Set the stock of a product, or of one combination (`attributes`)                                                                                                                                                                                                                                       |
| `GET /api/v1/admin/customers`                                                                                             | `ManageCustomers`              | Page of customers, newest first; `q` (part of the email, name or phone, or a customer id; with an `@` after its first character, the start of the email, e.g. `jane@`, which the email index answers), `role`, `active`, `deleted` (`true` lists only deleted customers, which are otherwise left out) |
| `GET /api/v1/admin/customers/export`                                                                                      | `ManageCustomers`              | The customers that pass the list's filters as a CSV file, never passwords or addresses (see _CSV exports_)                                                                                                                                                                                             |
| `POST /api/v1/admin/customers`                                                                                            | `ManageCustomers`              | Create a customer: the profile (camelCase, the app's profile rules), optional `password`, `roles` (default `["Registered"]`) and `active`                                                                                                                                                              |
| `GET /api/v1/admin/customers/:customerId`                                                                                 | `ManageCustomers`              | Profile, roles, sign-in state and address book (never the password), also of a deleted customer                                                                                                                                                                                                        |
| `PUT /api/v1/admin/customers/:customerId`                                                                                 | `ManageCustomers`              | Replace the profile; a new email drops a pending recovery link and tells the old address                                                                                                                                                                                                               |
| `DELETE /api/v1/admin/customers/:customerId`                                                                              | `ManageCustomers`              | Delete a customer (soft: the record stays for its orders)                                                                                                                                                                                                                                              |
| `PUT /api/v1/admin/customers/:customerId/password`                                                                        | `ManageCustomers`              | Set the password (`{ "password": "..." }`), signing the customer out everywhere                                                                                                                                                                                                                        |
| `POST /api/v1/admin/customers/:customerId/password-recovery`                                                              | `ManageCustomers`              | Email the customer a password recovery link; answers `{ "sentTo": "<email>" }`                                                                                                                                                                                                                         |
| `GET\|POST /api/v1/admin/customers/:customerId/addresses`                                                                 | `ManageCustomers`              | The address book, or add an address (camelCase, the app's address rules)                                                                                                                                                                                                                               |
| `GET\|PUT\|DELETE /api/v1/admin/customers/:customerId/addresses/:addressId`                                               | `ManageCustomers`              | One address of the address book                                                                                                                                                                                                                                                                        |
| `PUT /api/v1/admin/customers/:customerId/roles`                                                                           | `ManageCustomers`              | Replace the roles (`{ "roles": ["Registered", "Administrators"] }`); `Registered` must stay                                                                                                                                                                                                            |
| `PUT /api/v1/admin/customers/:customerId/active`                                                                          | `ManageCustomers`              | Deactivate (`{ "active": false }`) or reactivate a customer                                                                                                                                                                                                                                            |
| `POST /api/v1/admin/customers/:customerId/unlock`                                                                         | `ManageCustomers`              | Lift the sign-in lockout after too many wrong passwords                                                                                                                                                                                                                                                |
| `GET\|POST /api/v1/admin/shipping/methods`                                                                                | `ManageShipping`               | List shipping methods in display order (`includeArchived`) / create one with its charge                                                                                                                                                                                                                |
| `GET\|PUT\|DELETE /api/v1/admin/shipping/methods/:shippingMethodId`                                                       | `ManageShipping`               | Get, edit or archive a method (archive is a 409 while it has districts)                                                                                                                                                                                                                                |
| `PATCH .../methods/:shippingMethodId/status`, `PUT .../charge`, `GET .../price-history`                                   | `ManageShipping`               | Activate or deactivate; change the charge; past charges                                                                                                                                                                                                                                                |
| `PUT .../methods/:shippingMethodId/districts`, `GET /api/v1/admin/shipping/districts`, `DELETE .../districts/:districtId` | `ManageShipping`               | Assign or move districts; every district with its method; unmap                                                                                                                                                                                                                                        |
| `GET /api/v1/admin/orders`                                                                                                | `ManageOrders`                 | Page of orders, newest first; `orderStatus`, `paymentStatus`, `shippingStatus`, `customerId`, `createdFrom`, `createdTo` (a date alone is that whole day, see _Dates_), `q` (order number, email or phone)                                                                                             |
| `GET /api/v1/admin/orders/export`                                                                                         | `ManageOrders`                 | The orders that pass the list's filters as a CSV file, a line each with its items, totals and delivery address (see _CSV exports_)                                                                                                                                                                     |
| `GET /api/v1/admin/orders/:orderId`                                                                                       | `ManageOrders`                 | The whole order with every note                                                                                                                                                                                                                                                                        |
| `POST /api/v1/admin/orders/:orderId/{confirm,process,ship,deliver,markpaid,cancel,return}`                                | `ManageOrders`                 | Move the order on (see _Checkout and orders_); returns the order                                                                                                                                                                                                                                       |
| `POST /api/v1/admin/orders/:orderId/notes`                                                                                | `ManageOrders`                 | Add a note (`{ "note": "...", "displayToCustomer": true }`, at most 2,000 characters); an order keeps at most 100 notes (409 after that)                                                                                                                                                               |
| `PUT /api/v1/admin/orders/:orderId/items`                                                                                 | `ManageOrders`                 | Edit the items of an unshipped, unpaid order (see _Editing orders_)                                                                                                                                                                                                                                    |
| `PUT /api/v1/admin/orders/:orderId/addresses`                                                                             | `ManageOrders`                 | Replace its delivery or billing address, or both                                                                                                                                                                                                                                                       |
| `GET\|POST /api/v1/admin/discounts`                                                                                       | `ManageDiscounts`              | Page of discounts, newest first, with `timesUsed`; `discountType`, `active`, `q` (name or coupon code) / create one                                                                                                                                                                                    |
| `GET\|PUT\|DELETE /api/v1/admin/discounts/:discountId`                                                                    | `ManageDiscounts`              | Get, replace or delete a discount (see _Discounts and coupon codes_)                                                                                                                                                                                                                                   |
| `GET /api/v1/admin/discounts/:discountId/usage`                                                                           | `ManageDiscounts`              | Page of the orders that used the discount, newest first, with what it took off each                                                                                                                                                                                                                    |
| `GET /api/v1/admin/emails`                                                                                                | `ManageMessageQueue`           | Page of the email outbox, newest first, without bodies; `status` (`Queued`, `Sent`, `Failed`), `orderId`, `q` (recipient or subject)                                                                                                                                                                   |
| `GET /api/v1/admin/emails/:queuedEmailId`                                                                                 | `ManageMessageQueue`           | One email with its HTML and text                                                                                                                                                                                                                                                                       |
| `POST /api/v1/admin/emails/:queuedEmailId/requeue`                                                                        | `ManageMessageQueue`           | Send it again: queues a copy, due now; the original keeps its history                                                                                                                                                                                                                                  |
| `GET /api/v1/admin/activity-log`                                                                                          | `ManageActivityLog`            | Page of admin changes, newest first; `customerId`, `permission`, `createdFrom`, `createdTo` (see _Dates_), `q` (summary or route)                                                                                                                                                                      |
| `GET /api/v1/admin/activity-log/:activityLogId`                                                                           | `ManageActivityLog`            | One entry with the administrator (`admin` is null if the account is gone); 404 if missing                                                                                                                                                                                                              |
| `DELETE /api/v1/admin/activity-log`                                                                                       | `ManageActivityLog`            | Deletes every entry, returns `deletedCount`; the clearing is then logged as the only entry                                                                                                                                                                                                             |
| `POST /api/v1/admin/pictures`                                                                                             | `ManageCatalog`                | Upload a picture (multipart `file`) to Cloudinary; returns its URLs                                                                                                                                                                                                                                    |
| `GET\|POST /api/v1/admin/directory/districts`                                                                             | `ManageDirectory`              | Page of districts, published or not, with their number of cities; `q`, `published` / create one                                                                                                                                                                                                        |
| `GET\|PUT\|DELETE /api/v1/admin/directory/districts/:districtId`                                                          | `ManageDirectory`              | Get (with every city), replace or delete a district                                                                                                                                                                                                                                                    |
| `GET\|POST /api/v1/admin/directory/districts/:districtId/cities`                                                          | `ManageDirectory`              | Every city of a district, published or not / create one                                                                                                                                                                                                                                                |
| `GET\|PUT\|DELETE /api/v1/admin/directory/cities/:cityId`                                                                 | `ManageDirectory`              | Get, replace or delete a city (it stays in its district)                                                                                                                                                                                                                                               |
| `POST /api/v1/admin/directory/import`                                                                                     | `ManageDirectory`              | Add the districts and areas of a CSV file; `dryRun=true` only checks it                                                                                                                                                                                                                                |
| `GET /api/v1/admin/directory/export`                                                                                      | `ManageDirectory`              | Every district and area as that CSV file                                                                                                                                                                                                                                                               |
| `GET /api/v1/admin/shopping-carts`                                                                                        | `ManageCurrentCarts`           | Current carts or wishlists, one entry per customer or guest, most recently changed first, priced now; `shoppingCartType` (required), `ownerType`, `customerId`, `productId`, `updatedFrom`, `updatedTo`                                                                                                |
| `GET /api/v1/admin/customers/:customerId/cart`                                                                            | `ManageCustomers`              | A customer's shopping cart, priced now                                                                                                                                                                                                                                                                 |
| `GET /api/v1/admin/customers/:customerId/wishlist`                                                                        | `ManageCustomers`              | A customer's wishlist, priced now                                                                                                                                                                                                                                                                      |
| `POST /api/v1/admin/maintenance/delete-guest-carts`                                                                       | `ManageMaintenance`            | Delete guests' cart or wishlist lines not changed for `olderThanDays` (1 to 30), with their coupon codes                                                                                                                                                                                               |
| `GET /api/v1/admin/maintenance/system-info`                                                                               | `ManageMaintenance`            | Versions, uptime, server time in UTC and Dhaka, PostgreSQL version and table sizes, which features are set up                                                                                                                                                                                          |
| `GET /api/v1/admin/reports/dashboard`                                                                                     | `ViewReports`                  | Today's orders, pending, unpaid and unshipped orders, accounts created today, low-stock count, the 5 latest orders                                                                                                                                                                                     |
| `GET /api/v1/admin/reports/orders/by-status`                                                                              | `ViewReports`                  | Count and total of each order status today, this week, this month, this year and ever, and of sales (every status but Cancelled)                                                                                                                                                                       |
| `GET /api/v1/admin/reports/orders/over-time`                                                                              | `ViewReports`                  | Orders and their total per `period` (`day`, `week`, `month`, `year`), empty periods too; `createdFrom`, `createdTo`, `orderStatus`, `paymentStatus`, `shippingStatus`                                                                                                                                  |
| `GET /api/v1/admin/reports/orders/incomplete`                                                                             | `ViewReports`                  | Unpaid, not yet shipped and pending orders with their totals                                                                                                                                                                                                                                           |
| `GET /api/v1/admin/reports/customers/over-time`                                                                           | `ViewReports`                  | Accounts created per `period`; `createdFrom`, `createdTo`                                                                                                                                                                                                                                              |
| `GET /api/v1/admin/reports/bestsellers`                                                                                   | `ViewReports`                  | Page of products by quantity sold or amount (`orderBy=quantity\|amount`); the order filters                                                                                                                                                                                                            |
| `GET /api/v1/admin/reports/products/low-stock`                                                                            | `ViewReports`                  | Page of products and combinations with at most `threshold` (default 5) in stock, fewest first                                                                                                                                                                                                          |
| `GET /api/v1/admin/reports/products/never-purchased`                                                                      | `ViewReports`                  | Page of products on no order in the range; `createdFrom`, `createdTo`                                                                                                                                                                                                                                  |
| `GET /api/v1/admin/reports/sales-by-district`                                                                             | `ViewReports`                  | Orders and their total per delivery district; the order filters                                                                                                                                                                                                                                        |
| `GET /api/v1/admin/reports/top-customers`                                                                                 | `ViewReports`                  | Page of customers by order total or number of orders (`orderBy=total\|count`); the order filters                                                                                                                                                                                                       |
| `GET\|POST /api/v1/admin/topics`                                                                                          | `ManageContent`                | Page of topics without bodies (`q` on system name or title, `published`) / create one (see _Topics_)                                                                                                                                                                                                   |
| `GET\|PUT\|DELETE /api/v1/admin/topics/:topicId`                                                                          | `ManageContent`                | Get, replace or delete a topic; system topics cannot be deleted and keep their system name                                                                                                                                                                                                             |
| `GET\|POST /api/v1/admin/home-sliders`                                                                                    | `ManageContent`                | Every slide of the home page slider, in display order / create one (see _Home page slider_)                                                                                                                                                                                                            |
| `GET\|PUT\|DELETE /api/v1/admin/home-sliders/:sliderId`                                                                   | `ManageContent`                | Get, replace or delete a slide                                                                                                                                                                                                                                                                         |
| `GET /api/v1/admin/message-templates`                                                                                     | `ManageMessageTemplates`       | Every email the store sends, and whether a saved, active template words it (see _Message templates_)                                                                                                                                                                                                   |
| `GET\|PUT\|DELETE /api/v1/admin/message-templates/:name`                                                                  | `ManageMessageTemplates`       | Get an email's saved template, starter and tokens / save its template / revert to the coded email. `:name` is e.g. `OrderPlaced.CustomerNotification`                                                                                                                                                  |
| `POST /api/v1/admin/message-templates/:name/preview`                                                                      | `ManageMessageTemplates`       | The email a template would make, with example values; saves nothing and is not logged                                                                                                                                                                                                                  |

Settings are read from the one `settings` document on every request that needs them (no in-memory
cache), with defaults for any setting never saved. They come in four groups, as nopCommerce's
settings pages: store (`/admin/settings`), storefront, address and app landing. Each `PUT` replaces only its
own group's settings, so groups never overwrite each other.

- `GET /home/applandingsettings` sends the storefront and app landing settings to the app (as
  `StoreClosed`, `WishlistEnabled`, `AndroidVersion`, `AndriodForceUpdate`, `CountryCode` and so on),
  with the number of items in the caller's cart and wishlist (the customer's with a `Token`, otherwise
  the guest's of the `deviceId`). The currency,
  the language and `AllowCustomersToDeleteAccount` (always false: there is no route to delete an
  account) stay in code.
- With `shoppingCartEnabled` off, nothing can be added to the cart or bought and product pages
  disable the buy button; with `wishlistEnabled` off, nothing can be added to the wishlist.
- With `storeClosed` on, `POST /checkout/summary` and `/checkout/confirm` answer 503 `The store is
closed`. Browsing, the cart and the wishlist still work.
- `returnPolicy` is the short line on every product page; null hides it.

Customer admin rules:

- A deactivated customer cannot sign in (403, but only once the password is right, so it reveals
  nothing to others) and every Token they hold is rejected at once. To keep someone out for good,
  deactivate them; `unlock` only lifts the 15-minute lockout after 5 wrong passwords.
- Administrators cannot take away their own `ManageCustomers` permission or deactivate themselves.
  Nor can two of them take it from each other at once: a change that may take `ManageCustomers`
  away (new roles without it, or deactivating) runs in a transaction that first writes the shared
  `admin-roster` row in `counters`, then needs another active customer with
  `ManageCustomers`. Two such changes at once queue on that row, so the second sees the first and
  is refused with 409.
- Creating and editing follow the rules of the app's profile form (`validateCustomerProfile`), with
  camelCase field names in the errors (`email is required`): the email is required and unique, the
  phone unique and 7 to 15 digits, and a field the store requires must be filled in. Two creates
  with one email at once: the unique index lets one through and the other gets 409. A customer
  created without a password cannot sign in until they set one with a recovery link.
- Your own email and password change from your account (with your password), not here.
- Deleting is soft, as in nopCommerce: in the same roster transaction (so the last other
  administrator cannot be deleted, nor yourself), one write moves the email and phone to
  `deletedEmail` / `deletedPhone` (a new account may use them), drops the password, any recovery
  link and the address book, deactivates the account and raises its token version. The cart,
  wishlist and coupon codes go afterwards, best effort. Orders keep their copy of the customer's
  details. A deleted customer answers 409 to every change, and leaves the list unless it asks for
  `deleted=true`.
- `password-recovery` sends the storefront's link (valid an hour) and shares the storefront's limit
  of one link per customer every 2 minutes (429 with `Retry-After`). It needs email and
  `WEBSITE_URL` (503 otherwise), and an active customer with an email (409 otherwise).
- The address book has the same rules as the customer's own, from the address settings (409 when
  full). It uses `fullName`, `addressType`, `isDefaultAddress`, `districtId` and `cityId`.

Catalog admin rules:

- `PUT` replaces the whole item: anything left out of the body takes its default. `seName` defaults to
  the name made URL-safe.
- Products, categories and brands share one URL space (`https://<store>/<seName>`), so a seName is
  unique across all three, deleted items included (they keep theirs, as in nopCommerce). A seName
  made from the name that another item uses gets `-2`, `-3` and so on (a category `notebooks` and a
  product named Notebooks: `notebooks-2`); an item keeps its own numbered seName when saved again. A
  `seName` sent in the body is kept as it is, and is a 409 naming the item that uses it (`A
manufacturer uses the seName bata`). Two administrators saving the same new seName at the same
  moment for items of different kinds can both get it.
- A product `PUT` keeps what it leaves out of `seName`, `published` and stock (the product's, and each
  combination's, matched by its values). It saves only if the product is unchanged since it was
  read, and otherwise reads it again, so stock that orders take meanwhile is never written back. If
  the product keeps changing, it answers 409 and changes nothing: send it again.
- Every product write is checked as a whole and refused with every problem listed in `errors`: ids of
  pictures, attributes and values unique; combinations and pictures referring to what the product has;
  one value per single-choice attribute in a combination; minimum quantity not above the maximum;
  no choice of values costing 0 or less (an overridden price of 0, or adjustments that take the price
  there); categories and brands that exist.
- A category cannot be placed under itself or one of its subcategories.
- Deletes are soft (`deleted: true`), since carts and orders refer to the items. A deleted category's
  subcategories move up to its parent, and a deleted category or brand is taken off every product.

### Directory

`GET /api/v1/directory/districts` and `GET /api/v1/directory/districts/:districtId/cities` list the
published districts and cities (`{ Id, Name }`) in the `Data` / `Message` / `ErrorList` envelope.
They need the `deviceId` header and no `Token`. The customer profile's `AvailableDistrict` lists every
published district, and `AvailableCitys` the cities of the customer's district.

Address forms use two more routes, also open to guests: `GET /api/v1/directory/addressform` (a blank
address model with the countries, the districts and the field flags) and
`GET /api/v1/district/getareasbydistrictid?districtId=14` (`AvailableAreas`; the app calls cities
areas).

Administrators manage them under `/api/v1/admin/directory` (`ManageDirectory`), as nopCommerce's
countries and states:

- Names are unique among districts, and among the cities of a district, ignoring case (a unique
  index with a case-insensitive collation). A taken name is a 409.
- Unpublishing hides a place from customers, new addresses and checkout; saved
  addresses keep its id.
- Only an unpublished place can be deleted, and only while no shipping method, customer profile or
  address book address uses it, and a district only once it has no cities. Otherwise the 409 says
  what uses it. Requiring unpublished first means nothing new can choose the place while it is
  being deleted, and the delete itself only matches an unpublished place. Orders keep the names
  they were placed with.
- `npm run db:seed:directory` skips starter places whose name an administrator already gave another
  place, and says how many.
- `POST /api/v1/admin/directory/import` adds the missing places of a `District,Area` CSV file in one
  transaction; `GET /api/v1/admin/directory/export` downloads the same file
  ([admin directory import](docs/admin-directory-import-api.md)). Once a district has a published
  area, checkout there needs one.

### Current carts and maintenance

`GET /api/v1/admin/shopping-carts` is nopCommerce's "current shopping carts and wishlists": one
entry per customer or guest, most recently changed first, with the 50 lines changed last. It runs
one grouped query that uses the `(shopping_cart_type, updated_at)` index.

- Lines are priced at today's prices before discounts (coupons and customer discounts depend on
  the shopper and are worked out at checkout); a line that cannot be bought now has a null price
  and warnings saying why, and counts 0 in the list's `subTotal`.
- A guest's `deviceId` opens their cart, so lists show only `deviceIdHint` (`gues…3456`).
- `GET /admin/customers/:customerId/cart` and `/wishlist` show one customer's list
  (`ManageCustomers`).

`/api/v1/admin/maintenance` (`ManageMaintenance`):

- `delete-guest-carts` deletes guests' lines not changed for `olderThanDays`, and with carts their
  applied coupon codes. Guest lists expire on their own 30 days after their last change (a TTL
  index on `expiresAt`, pushed back on every change); this frees the space sooner. Customers' lists
  are never touched.
- `system-info` shows versions, the instance's uptime and memory, the server time in UTC and in
  Dhaka, PostgreSQL's version and its table sizes (row estimates), and which optional
  features are set up (`true`/`false`). It never shows an address, a secret or a credential; a unit
  test checks the answer for them.

### Topics

Content pages, as nopCommerce's topics: About us, the privacy notice, shipping information and so on.

- A topic has a `systemName` (unique, ignoring case; how apps and code find it, e.g. `AboutUs`), a
  `title`, an HTML `body`, a `seName`, `published`, `includeInFooter`, `includeInTopMenu`,
  `displayOrder` and meta title, description and keywords.
- The site shows a topic at `/page/<seName>`, its own prefix, so a topic's seName only has to be
  unique among topics, not among products, categories and brands. Without one, a new topic gets one
  from its title (`help-faq`, then `help-faq-2`, ...; two topics saved at once with the same title
  still get their own); an edited topic keeps its own, so its URL stays.
- Bodies are sanitized when saved with `sanitize-html`
  ([`src/common/utils/html-sanitizer.ts`](src/common/utils/html-sanitizer.ts)): formatting, headings,
  lists, tables, links (`http`, `https`, `mailto`, `tel`) and `https` pictures stay; scripts,
  styles, event handlers, frames and forms go. Links that open a new tab get
  `rel="noopener noreferrer"`. Clients can show the body as it is.
- System topics, which `npm run db:seed:topics` adds, cannot be deleted (unpublish them instead) and
  keep their system name.
- The storefront routes are public (the `deviceId` header, no Token) and use the mobile envelope;
  unpublished topics are 404:

| Route                               | Purpose                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/v1/topics`                | The published topics in the footer or the top menu, in display order, without bodies                                     |
| `GET /api/v1/topics/sename/:seName` | A topic's page, for the site's `/page/<seName>`                                                                          |
| `GET /api/v1/topics/:systemName`    | A topic's page by system name, in any case (`AboutUs`, `PrivacyInfo`, `ConditionsOfUse`, `ShippingInfo`, `ReturnPolicy`) |

### Message templates

Every email the store sends has a coded wording (order confirmation, shipped, delivered, cancelled,
returned, the store's new-order notice, password recovery and the changed-email notice). A message
template, as nopCommerce's, replaces it: a `subject` and an HTML `body` with `%Token%` values such as
`%Order.OrderNumber%`.

- `GET /admin/message-templates/:name` gives the saved template (null when none), the **starter** (the
  coded email written with tokens, to start from) and the tokens the email may show, with examples.
  `%Store.Name%` and `%Store.URL%` work everywhere; `%Order.*%` in order emails; `%Customer.*%` in
  the password recovery and changed-email emails.
- Saving sanitizes the body (formatting, tables, inline styles, links and https pictures stay; scripts,
  style sheets, event handlers, frames and forms go) and puts it inside the store's layout and
  signature. The plain-text part is made from it. Values customers typed are escaped; the items
  table (`%Order.Products%`) is HTML this API writes, so it works in the body only.
- Saving answers 400 with every problem when a token is not one of the email's, a body-only token
  (`%Order.Products%`, `%Customer.PasswordRecoveryURL%`) is in the subject, the recovery body lacks
  `%Customer.PasswordRecoveryURL%`, or nothing is left of the body.
- `isActive: false` keeps the template but sends the coded email. So does reverting
  (`DELETE`), a template that cannot be read or filled in when the email goes out (logged, never
  blocking the order), and one whose subject or body comes out empty.
- Templates apply to emails queued from then on, not to ones already in the outbox. The recovery
  email's body is still never stored; the subject, which is, cannot hold the link.
- The coded email adds a sentence in some cases that the starters leave out (the
  shipped email's reminder to have the total ready for an unpaid order).

### Home page slider

The slides of the home page slider, as nopCommerce's slider widget. Whether the slider shows, whether
it plays by itself and its seconds per slide are app landing settings (`showHomepageSlider`,
`sliderAutoPlay`, `sliderAutoPlayTimeout`).

- A slide has an https `pictureUrl` (e.g. from `POST /admin/pictures`), an optional
  `mobilePictureUrl` and `title`, a link, `displayOrder`, `published`, and optional `startDate` and
  `endDate` (date-times; shown from the start until the end).
- `linkType` is `None`, `Product`, `Category`, `Manufacturer`, `Topic` (with `entityId`) or `Url`
  (with an http or https `url`). Saving checks the item exists, published or not (400 otherwise).
- `GET /api/v1/home/sliders` (the mobile envelope, guests too) answers `{ IsEnabled, AutoPlay,
AutoPlayTimeout, Sliders }`: at most 20 published slides showing now, in display order, none while
  the slider is off. A slide whose product, category (or a parent), brand or topic customers cannot
  see is left out until it is visible again. Each slide has the item's `SeName` for the site; a
  topic's page is `/page/<SeName>`.
- The response shape is this API's own (nopCommerce has no slider API); check it against the Flutter
  app before the app relies on it.

### Mobile API

`POST /api/v1/appstart` (mobile envelope, guests too) registers the phone: body
`{ "deviceType": 5, "subscriptionId": "<FCM token>" }` (5 Android, 10 iOS, 20 others). The phone is
the `deviceId` header. The app calls it on every start and when the token changes.

- A token and a `deviceId` are each saved once: calling again updates the record.
- With a `Token` the record is the customer's, without one a guest's. An expired `Token` is a 401:
  drop it and call again.
- Sign-in and registration link the device; logout unlinks it. A password change unlinks the
  customer's other devices; a password reset, deactivation or deletion unlinks all of them.
- At most 60 requests a minute per customer, or IP address for guests.

Administrators read the devices at `/api/v1/admin/mobile-devices` (search by the start of the email or
token, filter by `deviceType`), edit what `GET /home/applandingsettings` sends at
`/api/v1/admin/settings/app-landing`, and upload the Firebase key file (Firebase Console → Project
settings → Service accounts → Generate new private key) with `PUT /api/v1/admin/firebase-service-account`.
The file is stored encrypted and is never returned. Nothing sends push notifications yet; server code
that will reads the key with `FirebaseServiceAccountService.credentials()`.

### Dashboard and reports

`/api/v1/admin/reports` (`ViewReports`) holds nopCommerce's dashboard and reports: order totals,
incomplete orders, bestsellers, low stock, products never purchased, and customers by orders.

- Days, weeks, months and years are Dhaka's (UTC+6, no daylight saving time): an order placed at
  23:30 UTC counts on the next day. Weeks start on Saturday.
- Sales leave cancelled orders out. Pass `orderStatus` to report on one status, Cancelled included.
- Over-time reports list every period of the range, empty ones too, at most 366. Without
  `createdFrom` they cover the latest 30 days, 12 weeks, 12 months or 5 years up to `createdTo`
  (default now).
- Low stock has one row per product without combinations and per combination, unpublished products
  included and deleted ones left out. Products never purchased count cancelled orders as not
  purchased. Registrations count accounts deleted since.
- Reports read the orders, customers and products collections with aggregations; each query stops
  after 10 seconds, which answers 503 (narrow the date range or the filters).

### Customer account and address book

Mobile app routes in the `Data` / `Message` / `ErrorList` envelope. They need the `deviceId` header
and a signed-in customer's `Token`.

| Route                                                    | Purpose                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET\|POST /api/v1/customer/info`                        | The customer's profile / save it (`Password` too when `Email` changes)                      |
| `POST /api/v1/customer/changepassword`                   | `{ "Data": { "OldPassword", "NewPassword", "ConfirmNewPassword" } }`; returns a new `Token` |
| `GET\|POST /api/v1/customer/addresses`                   | The address book, oldest first / add an address (returns it with its `Id`)                  |
| `GET\|PUT\|DELETE /api/v1/customer/addresses/:addressId` | Get, replace or delete an address                                                           |

- Registering and saving the profile need `Email`, `FirstName`, `LastName` and `Phone`, as the
  form's `*Required` settings say; the street address, postcode and area are optional.
- Changing `Email` needs the current `Password` in the same body (400 without it or when it is
  wrong). A wrong one counts as a failed sign-in. The change cancels a pending password recovery
  link and lifts a sign-in lockout, and the old address gets a `Customer.EmailChangedNotification`
  (with no link, and without the new address). Tokens keep working: the customer is not signed out.
- Changing the password raises the account's token version and rejects every Token issued before
  it (`pv`, and `passwordChangedAt` for Tokens without `pv`), so other devices are signed out; the
  Token used for the change is revoked too. Keep the new `Token` from the response.
- A wrong password at sign-in, at a password change or at an email change is counted before it is
  checked, in one write, so requests sent at once cannot get past the limit. The 5th wrong one locks
  sign-in, password changes and email changes for 15 minutes: they answer 429 with a `Retry-After`
  header (seconds). The right password clears the count.
- Addresses are embedded in the customer. `FullName` and `DistrictId` are required, and `AreaId` too
  when the district has areas; the district and area must be published, and the area must belong to
  the district. The address settings decide about `Email`, `Phone`, `StreetAddress`, `ZipPostalCode`
  and how many addresses are kept (10 by default). `AddressType` is 1 Home, 2 Office or 3 Other.
- Responses are address models: the values, `*Enabled` / `*Required` flags and the
  `AvailableCountries`, `AvailableDistricts` and `AvailableAreas` lists. The only country is
  Bangladesh (`19`). A model can be posted back as it is.
- One address is the default: the one last sent with `IsDefaultAddress: true`, else the oldest.
- Address ids are numbered per customer and never reused, so an id kept by the app never points at
  another address. Orders will keep their own copy of the address, so editing or deleting one does
  not change orders already placed.

### Password recovery

For customers who forgot their password, as nopCommerce's. The routes need the `deviceId` header and
no `Token`, and answer in the `Data` / `Message` / `ErrorList` envelope.

| Route                                            | Purpose                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `POST /api/v1/customer/passwordrecovery`         | `{ "Data": { "Email" } }`: emails a link to set a new password                        |
| `POST /api/v1/customer/passwordrecovery/check`   | `{ "Data": { "Token" } }`: whether the link still works, and for which `Email`        |
| `POST /api/v1/customer/passwordrecovery/confirm` | `{ "Data": { "Token", "NewPassword", "ConfirmNewPassword" } }`: sets the new password |

- The email links to `<WEBSITE_URL>/passwordrecovery/confirm?token=<token>`. The website's page sends
  the token to `check`, then to `confirm`. Both need email (`SMTP_HOST`) and `WEBSITE_URL`; without
  them `passwordrecovery` answers 503.
- The answer is the same whether or not the email belongs to an account, and inactive accounts get
  no email. An account gets at most one email every 2 minutes.
- The token is 32 random bytes; only its SHA-256 is stored. It works once, for 60 minutes. A newer
  link replaces it, and changing the password or the account's email cancels it.
- Setting the new password signs out every Token issued before it and lifts a sign-in lockout. The
  customer then signs in with the new password.
- The link is sent straight away (right after the response), not queued for the send-emails job.
  Its email is never stored: the outbox keeps a record with a placeholder body (`redacted: true`) that
  shows it was sent or failed. Such a record cannot be requeued (409); the customer asks again.

### Catalog

Mobile app routes in the `Data` / `Message` / `ErrorList` envelope. Guests and signed-in customers
can call them (`deviceId` required, `Token` optional). Only published, not deleted categories, brands
and products appear.

| Route                                                       | Purpose                                                                                        |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /api/v1/catalog/categories`                            | The category tree for the menu, in display order                                               |
| `GET /api/v1/catalog/category/:categoryId/products`         | Category page: breadcrumb, subcategories, products of the category and all its subcategories   |
| `GET /api/v1/catalog/manufacturers`                         | The brands, in display order                                                                   |
| `GET /api/v1/catalog/manufacturer/:manufacturerId/products` | Brand page with its products                                                                   |
| `GET /api/v1/catalog/search?q=`                             | Products matching the words in `q` (2-200 characters), best match first                        |
| `GET /api/v1/home/featuredproducts`                         | Products marked to show on the home page (at most 20)                                          |
| `GET /api/v1/home/sliders`                                  | The home page slider: on or off, autoplay, and the slides showing now (see _Home page slider_) |

- Product lists take `PageNumber` (from 1), `PageSize` (1-100, default 20) and `OrderBy`, with
  nopCommerce's values: `0` position (relevance for a search), `5`/`6` name A-Z/Z-A, `10`/`11` price
  low-high/high-low, `15` newest.
- Filters: `PriceMin` and `PriceMax` (base price), `ManufacturerIds=1,2` (any of these brands) and
  `Spec=Material:Canvas` (repeatable: values of one specification widen the list, different
  specifications narrow it). `Filters` in the response lists every choice over the whole list,
  whatever filters are applied.
- Each product shows its lowest price: the cheapest combination, or the cheapest value of each
  required attribute. `PriceFrom` is true, and `FormattedPrice` reads `From tk ...`, when other
  choices cost more.
- An unpublished category hides its subcategories. Search uses the PostgreSQL full-text index (a `tsvector` column) on name
  (weighted highest), SKU, tags and short description; migrations create it.

### Product details and cart

Mobile app routes in the `Data` / `Message` / `ErrorList` envelope. Guests and signed-in customers
can call them (`deviceId` required, `Token` optional).

| Route                                             | Purpose                                                                                                                                   |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/product/:productId`                  | The product page, priced for the pre-selected attribute values                                                                            |
| `POST /api/v1/product/:productId/attributechange` | Price, old price, discount, SKU, stock and picture for the selected values (may be partial)                                               |
| `POST /api/v1/shoppingcart/items`                 | Adds the product with its selected values to the cart                                                                                     |
| `GET /api/v1/shoppingcart`                        | The cart: lines priced at today's prices less discounts, subtotal, subtotal discount, applied coupon codes, warnings, `IsCheckoutAllowed` |
| `PUT /api/v1/shoppingcart/items/:itemId`          | Sets a line's quantity (`{ "Data": { "Quantity": 3 } }`) and returns the cart                                                             |
| `DELETE /api/v1/shoppingcart/items/:itemId`       | Removes a line and returns the cart                                                                                                       |
| `DELETE /api/v1/shoppingcart`                     | Empties the cart                                                                                                                          |
| `POST /api/v1/shoppingcart/applycoupon`           | Applies a coupon code (`{ "Data": { "CouponCode": "WELCOME100" } }`) and returns the cart                                                 |
| `DELETE /api/v1/shoppingcart/coupon/:couponCode`  | Removes an applied coupon code and returns the cart                                                                                       |

- Attributes are sent as `{ "AttributeId": 1, "ValueIds": [12] }`; only `Checkboxes` attributes take
  several values.
- Price = base price + the selected values' adjustments, unless the matching attribute combination
  overrides it. A product with combinations keeps its stock per combination; a complete selection with
  no combination is not available.
- A signed-in customer's cart is keyed by `customerId`; a guest's by `deviceId`. Adding the same product
  and values again raises the line's quantity, within the product's min/max and the variant's stock.
  A guest's cart expires 30 days after its last change.
- The product's minimum and maximum count every line of the product together, whatever its values,
  and lines that take from the same stock count against it together: every line of a product without
  combinations, and lines of one combination that differ only in values outside it (e.g. a gift wrap
  option). Adding says how many the cart already holds (`Only 5 left in stock (3 already in your
cart)`); a line's warning, how many its other lines hold (`(3 more in your cart with other
options)`). Checkout checks the same.
- `itemId` is the line's `Items[].Id` (24 hex characters). A line in another cart is a 404.
- Cart lines store only the product and the selected values: prices, stock and limits are read from
  the product on every request. A line that can no longer be bought (product unpublished, options
  changed, too little stock, quantity outside min/max) stays in the cart with `Warnings` until it is
  changed or removed, as nopCommerce's cart item warnings. `IsCheckoutAllowed` is false while any line
  has warnings, or while the subtotal is below the `orderMinimumSubtotal` store setting.
- Signing in or registering with a `deviceId` moves that device's guest cart and wishlist into the
  customer's (nopCommerce's `MigrateShoppingCart`): the same product and values add up into one line,
  never above the product's maximum, and lines of products no longer sold are dropped. Each guest line
  is taken and merged in one transaction, so two sign-ins at once move it once. Sign-in never fails
  because of them: anything not moved stays with the guest for the next sign-in.

### Wishlist

Same envelope, headers and owner as the cart: a signed-in customer's wishlist follows the account, a
guest's belongs to the `deviceId` (and expires 30 days after its last change, like a guest cart).

| Route                                            | Purpose                                                                                                                                                   |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/wishlist`                           | The wishlist: lines at today's prices, `InStock` and `Warnings` per line, item counts of the wishlist and the cart                                        |
| `POST /api/v1/wishlist/items`                    | Adds a product with its selected values (same body as adding to the cart)                                                                                 |
| `DELETE /api/v1/wishlist/items/:itemId`          | Removes a line and returns the wishlist                                                                                                                   |
| `POST /api/v1/wishlist/items/:itemId/movetocart` | Adds the line to the cart with every cart check and removes it from the wishlist, in one transaction; a request racing another for the same line gets 404 |

- Wishlist lines are stored with the cart lines (`shoppingCartType: Wishlist`), as nopCommerce does. A
  product can be in the cart and the wishlist at once.
- Adding checks the selection (every required attribute, a variant that is sold) and the product's
  minimum and maximum quantity, but not the stock: a wishlist keeps products that are out of stock.
  Moving a line to the cart checks the stock too; if the cart refuses, the line stays in the wishlist
  and `ErrorList` says why.
- The product page's `IsInWishlist` is true when the caller's wishlist has the product with any
  values.

### Discounts and coupon codes

Discounts (`discounts`) follow nopCommerce's. Each has a type, which says what it reduces:

| Type                                                                | Reduces                                                                                                                                       |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `AssignedToSkus`, `AssignedToCategories`, `AssignedToManufacturers` | The unit price of the products it targets (`productIds`, `categoryIds`, `manufacturerIds`; a category's own products, not its subcategories') |
| `AssignedToOrderSubTotal`                                           | The subtotal                                                                                                                                  |
| `AssignedToShipping`                                                | The shipping charge                                                                                                                           |
| `AssignedToOrderTotal`                                              | The order total                                                                                                                               |

- **Amount:** a percentage (`usePercentage`, `discountPercentage`, at most `maximumDiscountAmount`)
  or a fixed `discountAmount`, never more than what it reduces.
- **Who and when:** `active`, `startDate` and `endDate` (a date alone starts at midnight or ends at
  the day's last moment, in Dhaka time; see _Dates_); `customerRoles` (signed-in customers with
  one of the roles; empty for everyone); `minimumSubTotal` (the subtotal after product discounts,
  and for shipping and order total discounts after subtotal discounts too; not for product
  discounts).
- **Coupon codes:** a discount with `requiresCouponCode` applies only to carts its `couponCode` was
  applied to (`POST /api/v1/shoppingcart/applycoupon`). Codes are 1 to 50 letters, digits, `-` or `_`,
  unique and not case-sensitive; a cart has at most 5. Applying refuses a code that does not exist
  or that the shopper cannot use now, but not a cart below the minimum subtotal: the cart's
  `AppliedCoupons` then says how much more to add. A code that does not exist, is inactive, has not
  started or has expired gets the same `<CODE>: The coupon code is not valid`, so trying codes does
  not reveal one before its sale starts; a code the shopper could use if signed in, with another
  account, or before it was used up, says so. A guest's codes expire with their cart and move to
  the account on sign-in, like the cart. Placing an order forgets the codes it used.
- **Limits:** `Unlimited`, `NTimesOnly` (`limitationTimes` orders in all) or `NTimesPerCustomer`
  (`limitationTimes` orders per signed-in customer; guests cannot use it). Uses are counted when the
  order is placed, in its transaction: an order that would go over the limit is a 409 and nothing is
  ordered. Cancelling or returning an order gives its uses back, once: each usage row records
  whether it took a use (`counted`), so a limit added or removed after the order does not make the
  count drift.
- **Best discount:** at each level (each product's unit price, then the subtotal, shipping and the
  total) the shopper gets the single best discount, or the sum of the `isCumulative` ones if that is
  more.
- Product pages, the cart, the wishlist and checkout price with every discount the shopper gets.
  Category, brand, search and featured product lists show only the discounts anyone gets (no coupon
  code or role), with the price before discounts as the old price; their price filters and sorting
  use the price before discounts.
- Orders keep each discount's name, coupon code and amount (`Discounts`), so they read the same after
  the discount changes or is deleted. `discount_usage_history` lists the orders that used each
  discount.
- Discounts are read from PostgreSQL on every request (no in-memory cache), so an administrator's change
  applies at once. Admin rules: a percentage needs `discountPercentage` above 0 and a fixed discount
  `discountAmount` above 0; `maximumDiscountAmount` only with a percentage; `startDate` not after
  `endDate`; `couponCode` exactly when `requiresCouponCode`; a product discount needs its own target
  list naming products, categories or brands that exist, and no other; known roles only. A coupon
  code another discount has is a 409.
- Deleting a product, category or brand takes it off every discount's target list. A discount saved
  before that, which still names a deleted one, saves without it; naming a deleted one anew is a 400.

### Shipping

Each shipping method (`shipping_methods`) has one fixed charge, and each district belongs to at most
one method (`district_shipping_methods`). The delivery address's district decides both; nobody
chooses a method. API details: [admin](docs/admin-shipping-api.md),
[storefront](docs/storefront-mobile-shipping-api.md).

- A district with no method, or with an inactive one, cannot check out.
- A charge change keeps the old charge in `shipping_price_history` and raises `priceVersion`.
- A method is archived, never deleted, and only once it has no districts.
- Shipping is free when every product in the cart ships free (`isFreeShipping`), or when the subtotal
  after discounts reaches the `freeShippingOverAmount` store setting (off while null). Shipping
  discounts come off the charge.
- Checkout gives a signed quote, valid 15 minutes, that confirm requires. A changed charge or method
  is a 409, and the order is checked again inside its transaction.
- Orders keep their own method name, charge, price version and address.

### Checkout and orders

Checkout is stateless, as suits serverless and the app: the client sends the whole form each time,
and nothing is kept between the summary and the order.

| Route                                                | Purpose                                                                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/checkout/shipping-quote`               | The delivery charge of an address, with a quote                                                                                       |
| `POST /api/v1/checkout/summary`                      | Price the caller's cart for the form: lines, addresses, shipping, payment fee, discounts and total. Changes nothing                   |
| `POST /api/v1/checkout/confirm`                      | Place the order (same body, plus the `Idempotency-Key` header); returns the order                                                     |
| `GET /api/v1/order/history?PageNumber=1&PageSize=10` | The customer's orders, newest first                                                                                                   |
| `GET /api/v1/order/:orderId`                         | One of the customer's orders, with the notes the store wrote for them                                                                 |
| `GET /api/v1/order/:orderId/invoice`                 | The order's PDF invoice (a file, no envelope); 400 for a cancelled order. Administrators: `GET /api/v1/admin/orders/:orderId/invoice` |
| `POST /api/v1/order/:orderId/cancel`                 | Cancel an order while it is still Pending (`IsCancellable`; always false for a guest's order, which has no account to cancel it from) |
| `POST /api/v1/order/:orderId/reorder`                | Add the order's products to the cart again, at today's prices                                                                         |

The body of both checkout routes:

```json
{
  "Data": {
    "ShippingAddressId": 1,
    "ShippingQuote": "<from the summary; confirm only>",
    "PaymentMethod": "Payments.CashOnDelivery",
    "CustomerNote": "Please call before delivery",
    "ExpectedTotal": 3440
  }
}
```

- They use the cart envelope and headers. Checkout needs a customer `Token` unless the
  `anonymousCheckoutAllowed` store setting is on; guests then send a whole `ShippingAddress` (the
  fields of an address book entry). Order routes always need a `Token`.
- `ShippingAddressId` or `ShippingAddress` is required; `BillingAddressId` / `BillingAddress`
  default to the delivery address. The district of the
  delivery address decides the shipping method; `ShippingQuote` is required to confirm.
- The cart is checked as a whole: every line must be buyable as it is (no cart `Warnings`), and the
  subtotal must reach the `orderMinimumSubtotal` setting. Otherwise it is a 400 naming each problem.
- **Payment:** cash on delivery only (`Payments.CashOnDelivery`), adding the `codAdditionalFee`
  setting to the total. Payment methods implement `PaymentMethod`
  ([`src/modules/payment/payment-method.ts`](src/modules/payment/payment-method.ts)), so a gateway
  can be added beside it.
- **Idempotency-Key:** generate one (a UUID) when the customer taps "Place order", and send the same
  key and body on every retry of that order. A key already used by the same cart owner returns the
  order it placed instead of placing another, so a lost response or a double tap never orders twice,
  even while the first request is still running. The order keeps a SHA-256 of the body (keys
  sorted, nulls left out, text trimmed): the key with another body is a 422, so generate a new key
  when the customer changes the form. Orders placed before this was kept match any body. 8 to 100
  letters, digits, `-`, `_`, `:` or `.`.
- **ExpectedTotal** (optional): the `OrderTotal` the customer saw. When the total is different now
  (a price, discount or shipping charge changed), confirm places nothing and answers 409 with the new
  summary in `Data`; show it and confirm again with its total.
- `CustomerNote` is at most 1,000 characters.
- Totals: `SubTotal` (the lines after product discounts) − `SubTotalDiscount` + `Shipping` (after
  shipping discounts) + `PaymentMethodAdditionalFee` − `Discount` (order total discounts) =
  `OrderTotal`. `Discounts` lists each discount and what it took off.
- Placing an order is one PostgreSQL transaction: each line's stock is taken (a 409 names a product that
  sold out meanwhile), the checked-out cart lines are removed (a 409 if the cart changed during
  checkout), the discount uses are counted (a 409 names a discount used up meanwhile), the coupon
  codes are forgotten, and the order is saved with every price, name, SKU, value, discount and
  address as they were. Order numbers look like `RS-000123`.

Orders follow nopCommerce's three statuses. An administrator moves them on:

| Action     | From                                    | Result                                                                                                         |
| ---------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `confirm`  | Pending                                 | Confirmed, `confirmedAt` set; the customer can no longer cancel                                                |
| `process`  | Confirmed                               | Processing, `processingAt` set                                                                                 |
| `ship`     | Processing, not yet shipped             | Shipped                                                                                                        |
| `deliver`  | Shipped                                 | Delivered; cash on delivery is Paid too                                                                        |
| `markpaid` | Payment pending                         | Paid (e.g. paid in advance)                                                                                    |
| `cancel`   | Not shipped and not paid                | Cancelled, payment Voided, stock and discount uses put back                                                    |
| `return`   | Shipped, not delivered, payment pending | The customer refused the parcel: Cancelled, payment Voided, `returnedAt` set, stock and discount uses put back |

A delivered and paid order is Complete. Complete and cancelled orders do not change. Every change is
noted in the order's history; customers see only notes written with `displayToCustomer`. Changes are
conditional on the order being as it was read, so two administrators cannot apply conflicting
changes (409).

Customers see one `Status`: `OrderPlaced`, `Confirmed`, `Processing`, `Delivering`, `Delivered` or
`Cancelled`, with a dated `StatusHistory` on the order details
([`order-timeline.ts`](src/modules/order/order-timeline.ts)). Orders that moved on before the confirm
step existed have no `confirmedAt` or `processingAt`.

#### Editing orders

As nopCommerce's order edit, an administrator can change an order's items and addresses while it is
Pending, Confirmed or Processing, not shipped and not paid (`editable` on the admin order).

```json
{
  "updatedAt": "2026-12-04T12:00:00.000Z",
  "items": [
    {
      "productId": 1001,
      "attributes": [
        { "attributeId": 1, "valueIds": [11] },
        { "attributeId": 2, "valueIds": [21] }
      ],
      "quantity": 3
    },
    { "productId": 1003, "quantity": 2, "unitPrice": 12 }
  ],
  "recalculateShipping": false,
  "note": "The customer asked for more by phone"
}
```

- `updatedAt` is the order's, as read. Every change to an order moves it on, so an edit of an order
  someone changed since is refused (409) and changes nothing.
- `items` lists every line the order keeps or gets. A line with the product and attribute values of
  an item keeps that item at the new quantity, with its unit price and discount per unit; items left
  out are removed. Other lines are new: priced now with the customer's product discounts (coupon
  codes, and discounts limited to a number of uses, do not apply, since an edit records no use).
  `unitPrice` sets a line's price after discounts instead; the line then has no discount.
- The subtotal and order discounts the order was placed with are kept, never more than what they
  come off; the payment fee is kept. Shipping stays as it is unless `recalculateShipping` (the
  method of the address's district, priced now) or `orderShipping` (an amount) says
  otherwise.
- One PostgreSQL transaction takes the extra stock (409 naming a product without enough), puts back
  what lines lost, and saves the order. A cancel afterwards puts back the edited quantities.
- `PUT .../addresses` takes `shippingAddress`, `billingAddress` or both, with the address book's
  rules, and the same `updatedAt`, shipping and note fields.
- A note says what changed, followed by the administrator's `note` (shown to the customer with
  `displayNoteToCustomer`). The customer is not emailed. The order's `discounts` and the discount
  usage history keep their placed values.

### Email

Emails go out through an outbox, as nopCommerce's queued emails. With `SMTP_HOST` unset, email is off
and nothing is queued.

| Template                                 | Sent when                                              | To                                                   |
| ---------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------- |
| `OrderPlaced.CustomerNotification`       | An order is placed                                     | The customer                                         |
| `OrderPlaced.StoreOwnerNotification`     | An order is placed                                     | `STORE_OWNER_EMAIL`, if set                          |
| `ShipmentSent.CustomerNotification`      | An admin ships the order (with the cash to have ready) | The customer                                         |
| `ShipmentDelivered.CustomerNotification` | An admin marks it delivered                            | The customer                                         |
| `OrderCancelled.CustomerNotification`    | The customer or an admin cancels it                    | The customer                                         |
| `OrderReturned.CustomerNotification`     | An admin records the parcel as returned                | The customer (nothing is owed)                       |
| `Customer.PasswordRecovery`              | Password recovery is asked for                         | The customer (never stored, see _Password recovery_) |
| `Customer.EmailChangedNotification`      | The customer changes the account email                 | The old address                                      |

- Order emails are saved in the same transaction as the order change, so an email is never sent for
  an order that was not placed, and never lost for one that was. They go to the customer's account
  email, else the billing or shipping address email.
- Right after the response, the request that queued emails sends the ones that are due (the same
  run as the job's). On Vercel, `waitUntil` from `@vercel/functions` keeps the function running
  until it finishes, within the function's time limit; a failure is only logged, and the job tries
  again later. Requeueing an email in the admin sends it the same way.
- The `send-emails` job sends the emails that are due: at most 25 a run, for about 20 seconds
  (`more: true` means call again). A failed email is tried again after 5, then 10 minutes; after 3
  failed attempts it is `Failed` and stays in the admin list until requeued. A run claims each email
  for 2 minutes, so overlapping runs never send one twice. The claim counts the attempt, so one a
  crash cut short counts too, and names it (`claimId`): a run whose claim ran out still records a
  send, but not a failure, which would undo what the run now holding the email records. Sent emails
  are removed after 30 days.
- A password recovery email is sent once, straight away, and never by the job: its outbox record is
  saved holding that one attempt, so it reads `Failed` until the send is recorded (a moment), and
  stays `Failed` if the function stopped before then.
- `GET` or `POST /api/v1/internal/jobs/send-emails` with `Authorization: Bearer <CRON_SECRET>` runs
  the job (no `deviceId` or `Token`). It retries failures and sends what a stopped function left.
  See _Deploying to Vercel_ for scheduling it.
- Emails have an HTML and a plain-text part; everything customers typed is escaped in the HTML.

For local testing, run a fake SMTP server such as Mailpit (`brew install mailpit && mailpit`), set
`SMTP_HOST=localhost`, `SMTP_PORT=1025` and `EMAIL_FROM`, and call the job:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/v1/internal/jobs/send-emails
```

### Rate limiting

Routes open to guessing or abuse are rate limited by an in-repo guard (`RateLimitGuard`, not `@nestjs/throttler`, which Vercel's Node runtime cannot load). Counts are kept in the
`rate_limits` collection, never in memory, so every serverless instance counts against the same
limit; records expire by themselves.

| Route                                             | Limit                                                                                                             |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `POST /customer/login`                            | 20 a minute per IP address (and 5 wrong passwords lock the account for 15 minutes, also a 429 with `Retry-After`) |
| `POST /customer/register`                         | 10 in 10 minutes per IP address                                                                                   |
| `POST /customer/passwordrecovery`                 | 5 in 15 minutes per IP address                                                                                    |
| `POST /customer/passwordrecovery/{check,confirm}` | 10 in 15 minutes per IP address, each                                                                             |
| `POST /customer/changepassword`                   | 10 in 15 minutes per customer                                                                                     |
| `POST /shoppingcart/applycoupon`                  | 10 a minute per customer, or per IP address for guests                                                            |
| `POST /checkout/confirm`                          | 10 a minute per customer                                                                                          |

Past the limit, the route answers 429 with a `Retry-After` header (seconds) until the window ends.
Each route counts separately. Behind Vercel's proxy the client's address comes from
`X-Forwarded-For`, trusting `TRUST_PROXY_HOPS` proxies (1 by default). `RATE_LIMIT_ENABLED=false`
turns the limits off.

### Activity log

Every successful change made through a route that needs an admin permission (`POST`, `PUT`, `PATCH`,
`DELETE`) is recorded in `activity_log`, as nopCommerce's activity log: the administrator's customer
id, the permission, what the route does (its Swagger summary, e.g. "Mark an order shipped"), the
route and its parameters, the IP address and the time. Request bodies are not kept. Reads and
refused or failed changes are not recorded, except reads marked `@AuditRead()` (the CSV exports),
which are recorded with their query string (at most 20 plain keys, each value cut to 200
characters). `@SkipActivityLog()` leaves out a `POST` that changes nothing, such as a preview. Both
decorators are in `src/modules/activity-log/activity-log.decorators.ts`. Entries are removed after a
year. List them with `GET /api/v1/admin/activity-log`, open one with `GET /api/v1/admin/activity-log/:activityLogId`
(it adds the administrator's name and email), and delete them all with `DELETE /api/v1/admin/activity-log`. The
clearing itself is logged after the delete, so the log always shows who emptied it.

### CSV exports

`GET /api/v1/admin/orders/export`, `/products/export` and `/customers/export` take the filters of
their list, without paging (`pageNumber` or `pageSize` is a 400), and answer a file such as
`orders-2026-12-05.csv` (the store's date in Dhaka), as nopCommerce's "Export to Excel (CSV)":

- RFC 4180: comma separated, CRLF line ends, quotes around cells with a comma, quote or line break.
  The file starts with a UTF-8 BOM so Excel reads Bangla and `×` right. Dates are ISO 8601 in UTC;
  lists of ids are separated by `;`.
- Text that a spreadsheet would run as a formula (starting with `=`, `+`, `-`, `@`, a tab or a
  carriage return) gets a leading `'`. Numbers, and text that is only a number such as a phone
  `+8801...`, are written as they are.
- The file is built in memory and sent whole, so it is limited to 10,000 rows and 4 MB (Vercel's
  response limit is 4.5 MB). More gives 413 "narrow the filters".
- Each export is recorded in the activity log with its filters. The customer export has no
  passwords, tokens or addresses.

`src/common/csv/` has the writer (`toCsv`, `csvCell`), `csvExport` (limits, file name, headers) and
`@CsvExportRoute()` (no envelope, `text/csv` in Swagger). The columns of each export are in
`order-export.ts`, `product-export.ts` and `customer-export.ts`.

### Pictures

`POST /api/v1/admin/pictures` (multipart field `file`, `ManageCatalog`) stores a picture in Cloudinary
(`CLOUDINARY_URL`, folder `CLOUDINARY_FOLDER`) and returns:

- `imageUrl`: at most 600 × 600, `thumbImageUrl`: at most 150 × 150, `fullSizeImageUrl`: as uploaded.
  The sizes are Cloudinary transformations, made on first use, in the best format for each browser.
- `publicId`, `width`, `height`, `contentType` and `size`.

Put the URLs on a product picture, or a category's or brand's `pictureUrl`, with the catalog admin.
Pictures are JPEG, PNG, WebP or GIF (read from the file's bytes, not its name), at most 4 MB, since
Vercel accepts request bodies up to 4.5 MB. Uploading needs no other storage: nothing is written to
the function's disk.

## Project structure

```
src/
├── main.ts                     # Entry point (local + Vercel): create app, configure, listen
├── app.module.ts               # Root module: config, database, feature modules, global pipe/filter/interceptor
├── app.setup.ts                # HTTP setup shared by main.ts and e2e tests (helmet, CORS, prefix, logger, Swagger)
├── common/
│   ├── csv/                    # CSV writer and admin exports (toCsv, csvExport, @CsvExportRoute)
│   ├── decorators/             # @ResponseMessage, @SkipResponseWrap, @SkipDeviceId, @Client, @ApiClientHeaders
│   ├── guards/                 # ClientHeadersGuard (deviceId header), CronSecretGuard (scheduled jobs)
│   ├── dto/                    # Swagger DTOs for the response envelopes
│   ├── filters/                # AllExceptionsFilter (error envelope)
│   ├── interceptors/           # ResponseTransformInterceptor (success envelope)
│   ├── interfaces/             # ApiSuccessResponse / ApiErrorResponse
│   ├── middleware/             # Request logging
│   ├── pipes/                  # ParsePositiveIntPipe, ParseObjectIdPipe (route params)
│   ├── paging.ts               # Page requests, page size limits, total pages
│   └── utils/                  # Credential redaction, slugs, regex escaping, day boundaries
├── config/
│   ├── configuration.ts        # Typed AppConfig built from the validated env
│   ├── validation.schema.ts    # Environment schema + validateEnvironment()
│   └── swagger.setup.ts        # OpenAPI document and UI
├── database/
│   ├── database.module.ts      # the pg pool and the Drizzle database (DATABASE)
│   ├── database.constants.ts   # Pool/timeout/retry settings, ready-state map
│   ├── id-sequence.*.ts        # IdSequenceModule/Service: public numeric ids from the counters collection
│   └── transaction-runner.ts   # TransactionRunner: multi-document writes in one transaction
├── modules/
│   ├── activity-log/           # /api/v1/admin/activity-log; activity_log collection; interceptor recording admin changes
│   ├── auth/                   # Customer Token verification (@nestjs/authentication + @nestjs/jwt)
│   ├── catalog/                # /api/v1/catalog/*, /api/v1/admin/{categories,manufacturers,products}; products, manufacturers, categories collections; price/stock resolver
│   ├── customer/               # /api/v1/customer/{login,register,info,changepassword,passwordrecovery,logout,addresses} (mobile app, legacy envelope), /api/v1/admin/customers; customers collection
│   ├── directory/              # /api/v1/directory/{districts[/:districtId/cities],addressform}, /api/v1/district/getareasbydistrictid; districts + cities collections
│   ├── discount/               # /api/v1/admin/discounts; discounts, discount_usage_history and cart_states collections; discount engine (best discount per level) and coupon codes
│   ├── email/                  # Email outbox (queued_emails), SMTP sender, the send-emails job, /api/v1/admin/emails; message templates (templates/, message_templates), /api/v1/admin/message-templates
│   ├── health/                 # GET /api/v1/health
│   ├── home/                   # GET /api/v1/home/{applandingsettings,featuredproducts,sliders} (mobile app, legacy envelope); /api/v1/admin/home-sliders
│   ├── order/                  # /api/v1/checkout/{summary,confirm}, /api/v1/order/*, /api/v1/admin/orders; orders collection; order state machine
│   ├── payment/                # PaymentMethod interface and cash on delivery
│   ├── pictures/               # POST /api/v1/admin/pictures; Cloudinary uploads
│   ├── product/                # GET /api/v1/product/:productId, POST .../attributechange
│   ├── security/               # Roles, permissions, PermissionPolicy and @RequirePermission()
│   ├── settings/               # /api/v1/admin/settings{,/storefront,/address,/app-landing}; settings collection
│   ├── mobile-api/             # /api/v1/appstart, admin devices and Firebase service account
│   ├── shipping/               # /api/v1/admin/shipping; methods, district mappings, price history, ShippingResolverService
│   ├── pricing/                # Order totals (line and order subtotals) shared by cart and checkout
│   ├── rate-limit/             # @RateLimit() policies, RateLimitGuard and its PostgreSQL storage (rate_limits)
│   ├── shopping-cart/          # /api/v1/shoppingcart[/items[/:itemId]], /api/v1/shoppingcart/{applycoupon,coupon/:couponCode}, /api/v1/admin/shopping-carts, /api/v1/admin/customers/:id/{cart,wishlist}; shopping_cart_items collection (carts and wishlists)
│   ├── maintenance/            # /api/v1/admin/maintenance/{delete-guest-carts,system-info}
│   ├── report/                 # /api/v1/admin/reports/*: the dashboard and reports (aggregations over orders, customers and products)
│   ├── topic/                  # /api/v1/topics/*, /api/v1/admin/topics: content pages; topics collection; default system topics
│   └── wishlist/               # /api/v1/wishlist[/items[/:itemId[/movetocart]]]
└── shared/
    └── constants/              # App-wide constants (messages, Swagger tags, the store currency)
test/
├── app.e2e-spec.ts             # HTTP-level tests with a in-process PostgreSQL (PGlite)
├── fixtures/                   # Products, discounts and orders as stored, shared by the tests; fakes/ holds e2e fakes
└── integration/                # *.int-spec.ts: the real app against a real PostgreSQL server
```

### Adding a feature module

1. Create `src/modules/<feature>/` with `<feature>.module.ts`, `<feature>.controller.ts`,
   `<feature>.service.ts`, `dto/`, and `schemas/` (the types of the tables in `src/database/schema/`).
2. Add the table to `src/database/schema/`, run `npm run db:generate` and commit the new migration;
   repositories inject the database with `@Inject(DATABASE)`.
3. Keep controllers thin (HTTP in, DTO validation, call a service). Business rules and queries live
   in the service, or in a repository class when queries grow.
4. Import the module in `AppModule`, and add a Swagger tag in `shared/constants/app.constants.ts` and
   `config/swagger.setup.ts`.
5. Relative imports must end in `.js` (the project is ESM).

## Scripts

| Script                      | Purpose                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `npm run start`             | Compile and run once                                                                                        |
| `npm run start:dev`         | Watch mode                                                                                                  |
| `npm run start:debug`       | Watch mode with the Node inspector                                                                          |
| `npm run build`             | Compile to `dist/`                                                                                          |
| `npm run start:prod`        | Run the compiled app (`node dist/main`)                                                                     |
| `npm run lint`              | ESLint with auto-fix (`lint:check` without fixing)                                                          |
| `npm run format`            | Prettier write (`format:check` to verify only)                                                              |
| `npm run test`              | Unit tests (Vitest, `src/**/*.spec.ts`)                                                                     |
| `npm run test:e2e`          | HTTP e2e tests (`test/*.e2e-spec.ts`); no database needed                                                   |
| `npm run test:integration`  | Integration tests (`test/integration/*.int-spec.ts`) against a real PostgreSQL server (`TEST_DATABASE_URL`) |
| `npm run test:cov`          | Unit tests with coverage                                                                                    |
| `npm run db:generate`       | Write a SQL migration from changes to `src/database/schema/`                                                |
| `npm run db:migrate`        | Apply the migrations that have not run yet (after `build`)                                                  |
| `npm run db:seed`           | Load sample brands, categories, products and shipping methods (after `build`)                               |
| `npm run db:seed:shipping`  | Create Inside Dhaka and Outside Dhaka and map unmapped districts (after `build`)                            |
| `npm run db:seed:directory` | Insert missing districts and cities (after `build`)                                                         |
| `npm run db:seed:topics`    | Add the missing system topics (after `build`)                                                               |
| `npm run admin:grant`       | Give a customer a role: `-- --email <email> [--role <role>]` (after `build`)                                |

## Deploying to Vercel

Vercel runs the whole app as a single Vercel Function on Fluid compute. It detects `src/main.ts`
(which must call `NestFactory`), and no custom serverless adapter is needed: `main.ts` keeps calling
`app.listen(PORT)`. `vercel.json` sets `"framework": "nestjs"` (otherwise the Vitest config files make
Vercel pick Vite) and schedules the send-emails job.

Vercel's Node runtime cannot `require()` ES modules, so a CommonJS dependency that needs an ES-only
package crashes the function even though Node 22 and the tests are fine; `main.ts` also must not use
`bufferLogs: true` or a top-level `await`. The rules, the pinned `sanitize-html` and the reason
`@nestjs/throttler` is not used are in [docs/gotchas.md](docs/gotchas.md); the live setup, the
redeploy steps (including the git-less copy when Vercel blocks the commit author) and the runbook are
in [docs/deployment.md](docs/deployment.md).

1. Push the repository to GitHub, GitLab or Bitbucket, and import it in Vercel. You can also run
   `vercel deploy` with Vercel CLI 48.4+.
2. In _Project Settings → Environment Variables_, set at least:
   - `DATABASE_URL` (Neon's pooled connection string)
   - `JWT_SECRET` (random, at least 32 bytes: `openssl rand -base64 32`; production refuses the
     `.env.example` placeholder)
   - `NODE_ENV=production` (with `VERCEL_ENV=production`, which Vercel sets, the app refuses to start
     otherwise)
   - `CORS_ORIGINS` (your Next.js domains; empty logs a warning)
   - `SWAGGER_ENABLED=true` only if the API docs should be public (off in production by default)
   - `WEBSITE_URL` (the Next.js site, for share and password recovery links)
   - For email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, and
     optionally `STORE_OWNER_EMAIL`; and `CRON_SECRET` (random, e.g. `openssl rand -hex 32`)
   - For picture uploads: `CLOUDINARY_URL`
3. Create the Neon database first (see _PostgreSQL setup_); it needs no network allow-list.
4. The Node.js version comes from `"engines": { "node": "22.x" }` in `package.json`.
5. Create the tables. Run the migrations once per release that changes the schema, **before**
   deploying the code that needs them, with the direct connection string (git-ignored file):
   `npm run build && node --env-file=.env.production.local dist/scripts/migrate.js`. It applies the
   migrations that have not run yet and is safe to re-run. On a new database also run the seeds you
   need (`db:seed:directory`, `db:seed:topics`) and grant the first administrator (`admin:grant`).
6. After deploying, check `https://<your-app>.vercel.app/api/v1/health`.
7. Schedule the send-emails job (next section).

### Sending emails on a schedule

Emails normally go out right after the request that queues them. The job sends the rest: failed
emails that are due again, and any a stopped function left.

- **GitHub Actions:** [`.github/workflows/send-emails.yml`](.github/workflows/send-emails.yml) calls
  the job every 5 minutes. In the repository settings, set the secret `CRON_SECRET` (the server's
  value) and the variable `API_BASE_URL` (e.g. `https://<your-app>.vercel.app`); until both are set
  it skips. GitHub may start scheduled runs late, and pauses them in a public repository after 60
  days without commits. Run it by hand from the Actions tab.
- **Vercel Cron:** `vercel.json` also runs the job once a day (02:00 UTC), which every Vercel plan
  allows; Vercel sends `Authorization: Bearer <CRON_SECRET>` itself. On the Pro plan you can change
  its schedule to `*/5 * * * *` instead of using GitHub Actions.
- **Elsewhere:** any scheduler, e.g. cron-job.org or Upstash QStash, with the header
  `Authorization: Bearer <CRON_SECRET>`:

  ```bash
  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://<your-app>.vercel.app/api/v1/internal/jobs/send-emails
  ```

Runs may overlap or repeat (Vercel does not promise exactly one run); the job claims each email, so
none is sent twice.

How it behaves on serverless:

- **Connection reuse:** the Nest app and its `pg` pool are created once per function instance at
  cold start, then reused by every warm invocation. There is no per-request connection.
- **No in-memory state:** instances are short-lived and can run in parallel. Anything that must
  persist (carts, sessions, rate-limit counts, queued emails) is in PostgreSQL, never in process memory.
- **Work after the response:** the activity log entry is saved before the response goes out. Only
  sending emails runs after it, through `waitUntil` (`BackgroundWork` in `src/modules/email`), and
  every email it sends is in the outbox first, so the job picks up what a stopped function left.
- **Cold starts** include the database handshake (and, on Neon's free plan, waking the compute from
  idle). If the database is unreachable, that request fails and the next one tries again.
- Function limits apply, such as bundle size, maximum duration and the 4.5 MB request and response
  body (hence the 4 MB picture limit and the 4 MB limit on CSV exports).
- **Transactions:** orders are placed in PostgreSQL transactions. A transaction that conflicts with
  another (two checkouts of the last items: a serialization failure or a deadlock) runs again after a short random wait, at most 20 runs and none starting after 10 seconds,
  so a request ends within the function's time. Past that it answers 503 "The store is busy right
  now" with `Retry-After: 1`. (Ten checkouts of one product at once take up to about seven runs,
  within a second.)

Local Vercel emulation: `vercel dev` (CLI 48.4+).

## Testing

```bash
npm run lint:check && npm run format:check
npm test
npm run test:e2e
npm run test:integration
npm run build
```

The e2e suite boots the real `AppModule` with the same HTTP setup as production. Only the database is
replaced by an in-process PostgreSQL (PGlite), so it runs anywhere. It covers the health check (200 and 503),
404, validation and malformed-JSON errors (in the storefront envelope on storefront paths), 500
handling, Helmet headers, CORS, and Swagger.
Repositories are in-memory fakes with the same behaviour. Email is on in the suite, with an
in-memory outbox and a sender that records instead of using SMTP; Cloudinary and the rate-limit
storage are replaced by in-memory fakes too.

The integration suite (`test/integration/`) runs the real `AppModule` against a real PostgreSQL, for
what fakes cannot show: transactions, unique indexes, and requests that race (checkouts
for the last items, a repeated `Idempotency-Key` with the same or another body, a limited coupon, a guest cart merged by two sign-ins, a wishlist line moved twice, overlapping email runs, wrong
passwords sent at once, two administrators demoting each other, an email run whose claim ran out).
It also checks with `EXPLAIN` that customer email and phone lookups use
their partial indexes and that order lists sort from an index. Only the SMTP sender is replaced,
and work after the response runs at once and is awaited by the test.

- It needs a PostgreSQL server it may create databases on: `TEST_DATABASE_URL` (default
  `postgresql://localhost:5432/postgres`). Each test file gets a database of its own (`rs_int_…`)
  with the migrations applied; global setup drops every `rs_int_*` database before and after the
  run. It never uses the `DATABASE_URL` in your `.env`, and refuses to run against anything but
  those throwaway databases. CI runs a `postgres:17` service container.
- A test marked `it.fails` shows a known bug from the Phase 1–9 review: it passes while the bug is
  there. The fix turns it into `it`.
