# Coupon system: testing and verification report

Run on **2026-12-12** on branch `feature/coupon-system-rebuild`, from the working copies of the three
repositories on the developer's machine (macOS, Node 22.19.0, PostgreSQL 17.12, Flutter 3.50). Only
what was actually executed is reported as passed; what was not executed is listed in section 6.

## 1. Environment

| Item                 | Detail                                                                                                                                                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend              | `rs_stationers_backend`, NestJS 12, ESM, Drizzle                                                                                                                                                                                                                     |
| Admin app            | `rs_sta_admin_app` (Flutter)                                                                                                                                                                                                                                         |
| Storefront app       | `rs_stationers` (Flutter)                                                                                                                                                                                                                                            |
| Integration database | A **throwaway local PostgreSQL 17.12 cluster** created for this run (loopback only, fsync off). Each integration file creates and drops its own `rs_int_*` database and refuses to run against any other. **No production, staging or hosted database was touched.** |
| Not used             | The live API, the production database, a physical device or emulator, real orders.                                                                                                                                                                                   |

## 2. Results at a glance

| #   | Check                                       | Command                               | Result                                                                              |
| --- | ------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | Backend formatting                          | `npm run format:check`                | **Pass** (all files match Prettier)                                                 |
| 2   | Backend lint                                | `npm run lint:check`                  | **Pass** (no findings)                                                              |
| 3   | Backend build                               | `npm run build`                       | **Pass**                                                                            |
| 4   | Backend unit tests                          | `npm test`                            | **Pass: 149 files, 1261 tests**                                                     |
| 5   | Backend end-to-end tests                    | `npm run test:e2e`                    | **Pass: 1 file, 287 tests**                                                         |
| 6   | Backend integration tests (real PostgreSQL) | `npm run test:integration`            | **Pass: 34 files, 310 tests**                                                       |
| 7   | Database migrations on an empty database    | `npm run db:migrate` (twice)          | **Pass**: 21 migrations recorded; coupon tables present; second run changed nothing |
| 8   | Schema and migrations in step               | `npx drizzle-kit generate`            | **Pass**: "No schema changes, nothing to migrate"                                   |
| 9   | OpenAPI generation from the built app       | `GET /docs-json` of the running build | **Pass**: 9 coupon paths, 13 operations, 27 schemas, no dangling `$ref`             |
| 10  | Admin app static analysis                   | `flutter analyze`                     | **Pass** (no issues)                                                                |
| 11  | Admin app tests                             | `flutter test`                        | **Pass: 268 tests**                                                                 |
| 12  | Admin app build                             | `flutter build apk --debug`           | **Pass** (debug APK built)                                                          |
| 13  | Storefront app static analysis              | `flutter analyze`                     | **Pass** (no issues)                                                                |
| 14  | Storefront app tests                        | `flutter test`                        | **Pass: 155 tests**                                                                 |
| 15  | Storefront app build                        | `flutter build apk --debug`           | **Pass** (debug APK built)                                                          |

Coupon-only subsets: 72 backend unit tests (6 files) and 59 backend integration tests (5 files); 23
admin app coupon tests; 28 storefront app coupon tests (7 repository, 21 checkout workflow).

Test counts for items 4 to 6 come from the final run after the last change to the suite (the added
`coupon-targeting.int-spec.ts`, 6 tests).

### Migration validation detail

A new database in the scratch cluster was migrated from nothing with the compiled migrator. Result:
`drizzle.__drizzle_migrations` holds **21** rows (`0000` to `0020`) and the six coupon tables exist
(`coupons`, `coupon_products`, `coupon_categories`, `coupon_customers`, `coupon_redemptions`,
`coupon_redemption_items`). A second run left the count at 21. Migration `0018` (the trigger) is
also exercised by every coupon integration test and by the PGlite schema tests in
`src/database/schema/coupon.spec.ts`.

## 3. Part 1 matrix: backend scenarios

"Unit" tests run without a database server (pure logic, or PGlite in memory for the schema). "Int"
tests are over HTTP against PostgreSQL 17. File names are in `src/modules/coupon/` (unit) and
`test/integration/` (int). The test names are quoted as in the files.

| Scenario                           | Tests that prove it                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Percentage discount                | Unit `coupon-calculation`: "takes a percentage of the eligible lines only". Int `coupon-checkout`: "shows and places the discounted totals, with a snapshot that later edits leave alone" (10% of 450.50 = 45.05, total 465.45).                                                                                                                                                                                                                               |
| Fixed amount discount              | Unit `coupon-calculation`: "never takes a fixed amount above the eligible subtotal". Int `coupon-checkout`: "places a fixed amount" (total 500.50).                                                                                                                                                                                                                                                                                                            |
| Free shipping                      | Unit `coupon-calculation`: "frees delivery without touching the items"; `coupon-validation`: "frees delivery, waits for an address, and refuses when already free". Int `coupon-checkout`: "places free delivery". Int `storefront-coupons`: "prices delivery from the default address, or leaves it pending".                                                                                                                                                 |
| Minimum order restriction          | Unit `coupon-validation`: "accepts a coupon at the moment it starts, at exactly its minimum". Int `coupon-targeting`: "refuses an order below the minimum, and accepts it at the minimum"; `storefront-coupons`: "answers a code that does not apply with its COUPON_ code" (`COUPON_MINIMUM_ORDER_NOT_MET`).                                                                                                                                                  |
| Maximum discount restriction       | Unit `coupon-calculation`: "caps a percentage at the maximum discount". Int `coupon-checkout`: "places a capped percentage" (50% capped at 100, total 410.50).                                                                                                                                                                                                                                                                                                 |
| Start date validation              | Unit `coupon-validation`: "accepts a coupon at the moment it starts, at exactly its minimum". Int `coupon-targeting`: "refuses a coupon that has not started, and places nothing" (`COUPON_NOT_STARTED`, no order). Unit `coupon-rules`: start/end ordering.                                                                                                                                                                                                   |
| Expiry validation                  | Int `storefront-coupons`: "answers a code that does not apply…" (`COUPON_EXPIRED`); `admin-coupons`: "refuses to create an active coupon that has ended", "will not activate an ended coupon". Unit `coupon-redemption`: "refuses a coupon switched off or changed since checkout read it".                                                                                                                                                                    |
| Total usage limit                  | Unit `coupon.spec` (schema): "stops at the total limit, counting reserved and redeemed uses"; `coupon-validation`: "says whose uses ran out". Int `coupon-usage`: "never passes the total limit when customers reserve at once".                                                                                                                                                                                                                               |
| Per-customer usage limit           | Unit `coupon.spec`: "stops at the per-customer limit without affecting others". Int `coupon-usage`: "never passes the per-customer limit when one customer reserves at once"; `coupon-checkout`: "gives the use back to the next order once cancelled" (`COUPON_ALREADY_USED`).                                                                                                                                                                                |
| First-order-only restriction       | Unit `coupon-eligibility`: "counts any order but a cancelled one against a first-order coupon"; `coupon-redemption`: "refuses a first-order coupon on a second order"; `coupon-validation`: "refuses guests and, for first-order coupons, returning customers". Int `storefront-coupons`: "hides used-up coupons and first-order coupons from those who ordered"; `coupon-checkout`: "lets one customer place one first-order order from two devices at once". |
| Product-specific coupon            | Unit `coupon-eligibility`: "matches every product, or only those listed"; `coupon-validation`: "discounts only the products and categories it covers". Int `coupon-targeting`: "takes a product coupon off the listed product only", "refuses a product coupon when nothing in the cart is listed" (`COUPON_PRODUCT_NOT_ELIGIBLE`).                                                                                                                            |
| Category-specific coupon           | Unit `coupon-eligibility`: "matches a listed category and those under it, deleted ones aside". Int `coupon-targeting`: "covers the products of a category and of the categories under it".                                                                                                                                                                                                                                                                     |
| Customer-specific coupon           | Unit `coupon-eligibility`: "is for anyone without a customer list, else only those on it". Int `coupon-targeting`: "lets only the chosen customers use a customer coupon"; `coupon-checkout`: "refuses with the reason and places nothing" (`COUPON_CUSTOMER_NOT_ELIGIBLE`); `storefront-coupons`: "does not discount other customers' carts or leak their codes".                                                                                             |
| Duplicate coupon code prevention   | Unit `coupon.spec`: "keeps codes unique after trimming and ignoring case, even once deleted". Int `admin-coupons`: "refuses a taken code, also when two arrive at once" (`COUPON_CODE_IN_USE`, exactly one wins).                                                                                                                                                                                                                                              |
| Duplicate redemption prevention    | Unit `coupon.spec`: "takes one coupon per order and one redemption per idempotency key"; "keeps a redemption on its coupon, customer and order". Int `coupon-usage`: "inserts once for one idempotency key sent at once".                                                                                                                                                                                                                                      |
| Concurrent coupon redemption       | Int `coupon-usage`: both limit tests (parallel reservations on one coupon); `coupon-checkout`: "gives the last use to one of the customers ordering at once" (one succeeds, the rest `COUPON_USAGE_LIMIT_REACHED`); "lets one customer place one one-per-customer order from two devices at once".                                                                                                                                                             |
| Concurrent order creation          | Int `coupon-checkout`: "consumes one use for a confirmation retried and sent twice at once" (same `Idempotency-Key`: one order, one use); the two-devices tests above; Unit `coupon.spec`: "refuses to reserve in a repeatable read transaction".                                                                                                                                                                                                              |
| Reservation expiration             | Int `coupon-checkout`: "marks a lapsed reservation expired in the purge job". Unit `coupon-redemption`: "expires only reservations whose time has passed"; `coupon.spec`: "frees the place of a released or lapsed reservation".                                                                                                                                                                                                                               |
| Reservation release                | Int `coupon-checkout`: "ends cancelled as ["cancel"]: RELEASED", "ends refused and returned as [...]: RELEASED", "gives the use back to the next order once cancelled". Unit `coupon-redemption`: "redeems or releases once; later steps change nothing".                                                                                                                                                                                                      |
| Redemption on payment              | Int `coupon-checkout`: "ends paid on delivery as [...]: REDEEMED" and "ends marked paid as ["markpaid"]: REDEEMED"; each also repeats the last step and gets `409` with no change.                                                                                                                                                                                                                                                                             |
| Payment webhook idempotency        | **Not applicable.** The system has no online payment gateway and no payment webhook route (payment is cash on delivery or marked paid by an administrator). See below.                                                                                                                                                                                                                                                                                         |
| Historical order snapshot behavior | Int `coupon-checkout`: "shows and places the discounted totals, with a snapshot that later edits leave alone" (the coupon is changed to 90% and deactivated after the order; `orders.coupon` and the total are unchanged). Int `admin-coupons`: "locks the code and type of a used coupon and keeps old orders". Unit `coupon.spec`: "protects what is in use and removes only what belongs to a row".                                                         |

### Payment webhook idempotency: why it is not tested

The backend has no payment-provider integration and exposes no payment webhook endpoint. Searching
the source finds none, and `docs/data-model.md` and the order flow define payment as cash on delivery
(status `Pending` until delivery) or marked paid by an administrator. A test of a webhook would test
something that does not exist, so none was written and none is claimed. The equivalent guarantees
that **do** exist are tested: idempotent order confirmation by `Idempotency-Key`, and one-way
redemption transitions that make repeated "paid" and "cancelled" steps harmless (rows above).

### Gap closed during this task

The existing suite already covered most rows. Two rows had only unit-level evidence, so the new
integration spec `test/integration/coupon-targeting.int-spec.ts` (6 tests, committed as
`test(coupons): cover product, category, customer, start and minimum targeting through checkout`)
proves them through the real HTTP checkout on PostgreSQL: product, category (with subcategory),
customer targeting, not-started refusal with nothing placed, and the minimum boundary.

## 4. Part 2 matrix: admin mobile app

All run with `flutter test` against a fake API client (`test/features/coupons_test.dart`, 23 tests).

| Requirement                   | Test                                                                                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coupon listing                | "shows the coupons with status, discount and usage"; "an empty list says so"                                                                       |
| Search and filters            | "searching asks the server with the text"; "sends the documented requests" (search text, `status`, `validity` and paging sent as the API defines)  |
| Coupon creation               | "a valid form creates the coupon once"; "a new coupon is sent whole, with money as strings"; "a free delivery coupon sends no discount value"      |
| Coupon editing                | "editing sends only what changed"; "editing sends nothing when nothing changed"; "opening a restricted coupon to everyone says so"                 |
| Activation / deactivation     | "deactivating asks first and only then changes it"; "a draft is activated after confirming"                                                        |
| Archiving                     | "archiving asks first and cannot be skipped"; "an archived coupon offers no actions"; "an archived coupon cannot be edited"                        |
| Usage statistics              | "shows every figure from the server"                                                                                                               |
| Redemption history            | "shows the configuration, eligibility and history"                                                                                                 |
| Form validation               | "an empty form shows what is missing and sends nothing"                                                                                            |
| API integration               | "a coupon is read as the API sends it, money kept as text"; "sends the documented requests"                                                        |
| Error handling                | "a failed load shows the error and retries"; "a server refusal stays on the form with the message"; "a 422 is a form problem listing every reason" |
| No double submit              | "a valid form creates the coupon once"                                                                                                             |
| Locked fields of used coupons | "a coupon is used once any reservation exists"                                                                                                     |

## 5. Part 3 matrix: storefront mobile app

`test/features/coupons_repository_test.dart` (7 tests) and `test/features/coupon_checkout_test.dart`
(21 tests), against a fake API.

| Requirement                    | Test                                                                                                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Available coupon listing       | "lists the available coupons"; "the available coupons show their terms and can be used"; "an empty list of coupons says so"; "a failed list of coupons can be retried"                                                                                  |
| Coupon application             | "applying shows the coupon, the server amounts and new totals" (request body is only the code and address id); the sheet's "Use CODE"                                                                                                                   |
| Coupon removal                 | "removing asks the server and brings back the code box"; "removing is fine when the cart cannot be priced"                                                                                                                                              |
| Invalid coupon handling        | One test per code: `COUPON_NOT_FOUND`, `_EXPIRED`, `_NOT_STARTED`, `_MINIMUM_ORDER_NOT_MET`, `_USAGE_LIMIT_REACHED`, `_CUSTOMER_NOT_ELIGIBLE`, `_PRODUCT_NOT_ELIGIBLE`; "a refusal throws a failure that carries the code"; "an empty code is not sent" |
| Discount breakdown             | "a breakdown is read as the server sends it"; "applying shows…" (cart subtotal, eligible subtotal, discount, shipping charge, payable; no tax row at 0); "a shipping discount is shown when the server gives one"                                       |
| Cart change revalidation       | "the coupon is checked again when the cart changes" (re-read on a quantity change, not on an identical re-read)                                                                                                                                         |
| Shipping change revalidation   | The same test: another delivery address is a separate server check with that `ShippingAddressId`; "asks again and removes with the address as a query"                                                                                                  |
| Checkout total synchronization | Applying and removing re-read the checkout summary; "checkout explains a refused coupon and blocks the order"; "a coupon that stopped working is flagged until removed"                                                                                 |
| API error handling             | "a lost connection is explained and can be retried"; all coupon code messages above                                                                                                                                                                     |
| Duplicate request prevention   | "tapping Apply twice sends one request"                                                                                                                                                                                                                 |
| Guest                          | "a guest is asked to sign in and nothing is requested"                                                                                                                                                                                                  |

## 6. What was not run or not verified

Be aware of these limits when reading the results above.

- **No device or emulator run.** Neither mobile app was launched. UI behavior is verified by widget
  tests with a fake API, and builds by `flutter build apk --debug`. No visual or touch-level check,
  and no iOS build, was done.
- **No live API run.** The apps were not run against the real server, and no real order was placed.
  The backend was exercised over HTTP in integration and e2e tests, and a built instance was started
  against the scratch database only to export its OpenAPI document.
- **Not deployed.** The coupon routes are not on the production deployment yet, so the production
  base URL in the handover documents does not serve them until the post-merge deployment.
- **Production database.** Migrations were validated on a fresh scratch database. They were **not**
  applied to, or tested against, the production database.
- **Payment webhook idempotency:** not applicable, see section 3.
- **Reservation expiration by time** is verified at the table and job level. The current checkout
  creates reservations **without** a deadline, so a real order's coupon use ends by payment or
  cancellation, never by timing out.
- **Release builds, store builds, load and performance tests, accessibility and security
  penetration tests** were not part of this run.
- **Pre-existing uncommitted changes** in the admin app (`pubspec.lock`) are not part of this work and
  were left alone.

## 7. How to repeat the run

```bash
# Backend (needs a local PostgreSQL; the tests create and drop their own rs_int_* databases)
export TEST_DATABASE_URL=postgresql://localhost:5432/postgres
npm run format:check && npm run lint:check
npm test && npm run test:e2e && npm run test:integration && npm run build

# Migration validation on an empty database
DATABASE_URL=postgresql://localhost:5432/scratch npm run db:migrate
npx drizzle-kit generate   # expect: No schema changes

# Regenerate the OpenAPI and Postman files from a running build (SWAGGER_PATH=docs)
node scripts/generate-coupon-artifacts.mjs http://127.0.0.1:3000/docs-json

# Mobile apps
flutter analyze && flutter test && flutter build apk --debug   # in each app
```
