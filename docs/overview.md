# Overview

_Purpose: what the system is, what it covers, and the vocabulary you need to read the code. Last
verified against commit `828d2a4`._

## The product

**Rs Stationers** sells stationery and office supplies in Bangladesh. This repository is the whole
backend: catalog, customers, cart, wishlist, checkout (cash on delivery), orders, discounts,
shipping by district and city, content pages, a home-page slider, email, reports and a complete
admin API.

The design follows **nopCommerce** closely (roles and permissions, order states, discounts,
message templates, activity log, the admin areas). When a rule looks odd, "as nopCommerce does it"
is often the reason, and the code comments say so.

## Clients

| Client                 | Status            | Talks to                                                                   |
| ---------------------- | ----------------- | -------------------------------------------------------------------------- |
| Flutter storefront app | existing contract | storefront routes, the legacy `Data`/`Message`/`ErrorList` envelope        |
| Next.js website        | planned           | storefront routes                                                          |
| **Admin mobile app**   | **next to build** | `/api/v1/admin/*`, the standard envelope: see [api-guide.md](api-guide.md) |

The API is the single source of truth. Clients must not hold business rules (prices, stock,
discounts, shipping and order state all come from the API).

## In scope and out of scope

In: catalog and search, product pages with attributes and combinations, cart, wishlist, coupon
codes, delivery charges by district and area, checkout with cash on delivery, order history and cancel/reorder, customer
account, address book, password recovery, order emails, rate limiting, roles and permissions,
dashboard and reports, CSV exports, picture uploads, content pages, home slider, message
templates, maintenance tools.

Out for now (as the README states): online payment gateways, tax, product reviews and customer
returns. Admins can still mark an order returned.

## Technology

Node.js 22 (ESM), NestJS 12 on Express, TypeScript 6 strict, PostgreSQL via Drizzle ORM and `pg`, class-validator
for DTOs, `@nestjs/swagger`, Helmet, Vitest and Supertest, ESLint and Prettier. Hosted on Vercel
(one Fluid-compute function), database on PostgreSQL (Neon). Full table: [README: Technology
stack](../README.md#technology-stack).

## Vocabulary

| Term                  | Meaning                                                                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Storefront route**  | Any route under `/api/v1` except `admin`, `internal` and `health`. Answers in the legacy envelope `{ Data, Message, ErrorList }` (PascalCase) that the Flutter app expects                          |
| **Admin route**       | `/api/v1/admin/<feature>`. Answers in `{ success, message, data, timestamp }` (camelCase); errors add `statusCode`, `path`, `errors[]`                                                              |
| **`deviceId` header** | A stable id the client makes up for each install (1-128 of letters, digits, `.`, `_`, `:`, `-`). Required on every route except `/health`. Guests are just a `deviceId`                             |
| **`Token` header**    | The customer JWT (HS256, 30 days) from sign-in. Not `Authorization: Bearer`                                                                                                                         |
| **Public id**         | The number clients use (`productId`, `orderId`...), from `IdSequenceService` and the `counters` table. A row's internal key never leaves the server                                                   |
| **`seName`**          | The URL slug of a product, category, brand or topic                                                                                                                                                 |
| **Permission / role** | Roles (`Administrators`, `Registered`) grant permissions (`ManageCatalog`, `ManageOrders`, ...), defined in code: `src/modules/security/permissions.ts`. Read from the database on every admin call |
| **Dhaka time**        | The store's time zone, UTC+06:00, no daylight saving. A date without a time means that whole day in Dhaka. Responses use UTC                                                                        |
| **Idempotency-Key**   | Header on `POST /checkout/confirm`: the same key never places a second order                                                                                                                        |
| **Outbox**            | The `queued_emails` collection: every email is stored first, then sent; a job retries failures                                                                                                      |

## Repository layout (short)

```
src/            application code (modules, common, config, database, scripts)
test/           e2e and integration tests
docs/           these docs
.github/        CI and the scheduled email job
README.md       full reference
AGENTS.md       rules for contributors and AI agents
```

Details: [README: Project structure](../README.md#project-structure) and
[architecture.md](architecture.md).
