# Rs Stationers backend: documentation

The map of the project. Start here, then follow the links. The [root README](../README.md) is the
detailed reference (every API area, environment variable and rule); these docs are the short
orientation layer on top of it and point into it instead of repeating it.

_Last verified against commit `828d2a4` (2026-12-06)._

## What this is

A REST API for **Rs Stationers**, a stationery and office-supplies shop in Bangladesh. One NestJS 12
service (TypeScript, ESM) on PostgreSQL holds all business logic. The Next.js website, the Flutter
storefront app and the planned admin mobile app are clients only.

Live: <https://rs-stationers-api.vercel.app> (API base `/api/v1`, Swagger UI `/api/docs`, health
`/api/v1/health`).

## Read in this order

| #    | Doc                                                                                          | Read it to learn                                                                                                                                                                               |
| ---- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [overview.md](overview.md)                                                                   | What the system is, scope, clients, tech stack, vocabulary                                                                                                                                     |
| 2    | [architecture.md](architecture.md)                                                           | How a request flows, the module map, the cross-cutting mechanisms                                                                                                                              |
| 3    | [data-model.md](data-model.md)                                                               | The PostgreSQL tables, their indexes and who owns them                                                                                                                                         |
| 4    | [api-guide.md](api-guide.md)                                                                 | How to call the API (headers, sign-in, envelopes) and the admin route map: **start here for the admin mobile app**                                                                             |
| 4a   | [mobile-app-integration.md](mobile-app-integration.md)                                       | Storefront app: push device registration (`POST /appstart`), to hand to the mobile team                                                                                                        |
| 4b   | [admin-app-integration.md](admin-app-integration.md)                                         | Admin app: Mobile API screens, to hand to the mobile team                                                                                                                                      |
| 4b+  | [admin-push-notifications-api.md](admin-push-notifications-api.md)                           | Admin app: push settings, order notification wording, campaign templates, sending and history                                                                                                  |
| 4b++ | [admin-activity-log-api.md](admin-activity-log-api.md)                                       | Admin app: activity log list, entry details and the clear-all button                                                                                                                           |
| 4b3  | [admin-coupon-api.md](admin-coupon-api.md)                                                   | Admin app: creating, changing, switching and archiving coupons, their history and statistics, and the error codes                                                                              |
| 4b5  | [WIDGET_ZONE_ADMIN_API_DOCUMENTATION.md](WIDGET_ZONE_ADMIN_API_DOCUMENTATION.md)             | Admin app: widget zones (hand-picked, ordered product lists), their products, ordering, errors and the customer read endpoints                                                                 |
| 4b6  | [WIDGET_ZONE_IMPLEMENTATION_TRACKER.md](WIDGET_ZONE_IMPLEMENTATION_TRACKER.md)               | Widget zone feature: task list, status and test results                                                                                                                                        |
| 4b4  | [coupons/README.md](coupons/README.md)                                                       | Coupon handover pack: admin and storefront API guides, business rules, redemption lifecycle, schema, testing report, OpenAPI and Postman                                                       |
| 4c   | [admin-api/README.md](admin-api/README.md)                                                   | Every admin endpoint: method, path, permission, request body, response JSON (generated)                                                                                                        |
| 4d   | [admin-api/system-management-api-reference.md](admin-api/system-management-api-reference.md) | Admin system management (dev only): database backups, recovery points, restore, redeploy; guides `system-database-backup.md`, `system-database-restore.md`, `system-application-management.md` |
| 4d   | [storefront-api/developer-guide.md](storefront-api/developer-guide.md)                       | How to build the storefront app: setup, guest vs signed-in, screens and calls, checkout and idempotency. **Start here for the storefront mobile app**                                          |
| 4e   | [storefront-api/README.md](storefront-api/README.md)                                         | Every storefront endpoint: method, path, request body, response JSON (generated)                                                                                                               |
| 4f   | [mobile-address-api.md](mobile-address-api.md)                                               | The address model, address book and checkout addresses for the storefront app, with the move from the old fields                                                                               |
| 4g   | [admin-address-api.md](admin-address-api.md)                                                 | What the admin app changes for the new address model and settings                                                                                                                              |
| 4h   | [mobile-order-status-api.md](mobile-order-status-api.md)                                     | The customer order status, its dated timeline and the payment method, for the storefront app                                                                                                   |
| 4i   | [admin-order-status-api.md](admin-order-status-api.md)                                       | The confirm step and the order actions at each status, for the admin app                                                                                                                       |
| 4j   | [admin-directory-import-api.md](admin-directory-import-api.md)                               | Bulk upload of districts and areas for the admin app                                                                                                                                           |
| 4k   | [mobile-invoice-api.md](mobile-invoice-api.md)                                               | Downloading the PDF invoice from order details, for the storefront app                                                                                                                         |
| 4l   | [admin-invoice-api.md](admin-invoice-api.md)                                                 | Downloading or printing an order's PDF invoice, for the admin app                                                                                                                              |
| 4m   | [admin-shipping-api.md](admin-shipping-api.md)                                               | District-based shipping for the admin app: methods, charges, districts, screens                                                                                                                |
| 4m2  | [storefront-mobile-shipping-api.md](storefront-mobile-shipping-api.md)                       | District-based shipping for the storefront app: districts, addresses, quote, checkout                                                                                                          |
| 4n   | [mobile-cart-api.md](mobile-cart-api.md)                                                     | Cart page: free delivery and minimum order progress, total before delivery, move to wishlist, for the storefront app                                                                           |
| 4p   | [mobile-quick-add-api.md](mobile-quick-add-api.md)                                           | Add to cart and change quantity from a product card, for the storefront app                                                                                                                    |
| 4o   | [admin-store-settings-api.md](admin-store-settings-api.md)                                   | Editing store settings and the return policy, for the admin app                                                                                                                                |
| 4p+  | [admin-catalog-api.md](admin-catalog-api.md)                                                 | Admin app: brands, categories, products, pictures and low stock. **Start here for the new catalog**                                                                                            |
| 4p++ | [storefront-catalog-api.md](storefront-catalog-api.md)                                       | Storefront app: browsing the new catalog, search, filters, product pages                                                                                                                       |
| 4q   | [admin-catalog-attributes-api.md](admin-catalog-attributes-api.md)                           | Admin app: product attributes, category assignment and specifications                                                                                                                          |
| 4r   | [admin-catalog-variants-api.md](admin-catalog-variants-api.md)                               | Admin app: variant axes, the variant generator, variants and their images                                                                                                                      |
| 4s   | [admin-catalog-pricing-api.md](admin-catalog-pricing-api.md)                                 | Admin app: regular, sale and cost price of each variant                                                                                                                                        |
| 4t   | [admin-catalog-inventory-api.md](admin-catalog-inventory-api.md)                             | Admin app: stock, adjustments, history and reservations                                                                                                                                        |
| 4u   | [checkout-integration-report.md](checkout-integration-report.md)                             | How cart, checkout and orders use the new catalog, test results and what is not done                                                                                                           |
| 4v   | [admin-app-guide.md](admin-app-guide.md), [storefront-app-guide.md](storefront-app-guide.md) | The new catalog, one guide per app team                                                                                                                                                        |
| 5    | [deployment.md](deployment.md)                                                               | The live Vercel and Neon setup, and the runbook (redeploy, seed, make an admin)                                                                                                                |
| 5a   | [deployment-log.md](deployment-log.md)                                                       | What each production deployment shipped and how it was checked                                                                                                                                 |
| 5b   | [catalog-reset.md](catalog-reset.md)                                                         | The one-time removal of the old catalog data, with backup and recovery                                                                                                                         |
| 6    | [gotchas.md](gotchas.md)                                                                     | Traps and decisions, above all the Vercel and ES-module rules. **Read before changing dependencies or `main.ts`**                                                                              |
| 7    | [testing.md](testing.md)                                                                     | The test suites, CI and how to add tests                                                                                                                                                       |
| 8    | [status-and-roadmap.md](status-and-roadmap.md)                                               | What is done, known gaps, what comes next                                                                                                                                                      |

## Where things are

| You want                                                | Go to                                                                                                     |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Ground rules for contributors and AI agents             | [`AGENTS.md`](../AGENTS.md) (`CLAUDE.md` imports it)                                                      |
| Every environment variable                              | [README: Environment variables](../README.md#environment-variables) and `src/config/validation.schema.ts` |
| Behaviour of one API area (cart, checkout, shipping...) | the matching section of the [README](../README.md#api-conventions)                                        |
| Source layout                                           | [README: Project structure](../README.md#project-structure)                                               |
| NestJS how-tos                                          | `.claude/skills/nestjs*` (also in `.agents/skills`)                                                       |
| CI                                                      | `.github/workflows/ci.yml` (checks) and `send-emails.yml` (scheduled job)                                 |

## Keeping these docs true

- Change the doc in the same change as the code. A doc that is wrong is worse than none.
- Put facts in one place and link to it. Do not copy tables from the README.
- Never write secrets or account identifiers here: no passwords, connection strings, tokens, cluster
  hosts or project ids. Name environment variables, never their values.
- When you re-verify a doc, update its "last verified" commit.
