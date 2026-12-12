# Data model

_Purpose: the PostgreSQL tables, who owns them and how the schema is managed. Field-level detail is
in the Drizzle table definitions (`src/database/schema/*.ts`), which are the source of truth; the
`schemas/` folders of the modules hold the TypeScript types derived from them._

## Conventions

- **Public ids are numbers** (`customerId`, `productId`, `orderId`...) from `IdSequenceService`,
  stored as the primary key. Clients and URLs only ever use them. The counters live in the
  `counters` table (`src/database/schema/counters.ts`). Cart and wishlist lines use a plain
  `serial` id.
- Most tables have `created_at` / `updated_at` (`timestamptz`, so all times are UTC instants).
- Money is a `numeric(12,2)` read as a number in taka (BDT); the currency is fixed
  (`src/shared/constants`).
- Small lists (`categoryIds`, `manufacturerIds`, `tags`, `roles`) are `integer[]` / `text[]`
  columns with GIN indexes where they are searched by membership. Things that belong to one row and
  are always read with it (product pictures, specifications and attributes, order lines, notes,
  addresses, a customer's address book) are `jsonb` columns. Product **combinations** are their own
  table, `product_combinations`, because stock is reserved per combination.
- Orders keep their **own copy** of addresses and product lines, so editing a product or address
  later never changes a placed order.
- Carts and wishlists share one table and are told apart by `shopping_cart_type`; the owner is
  `customer:<id>` or `guest:<deviceId>`.
- Names that must be unique ignoring case (district, city and topic names, emails) use `lower()`
  unique indexes. Unique-violation errors (SQLSTATE 23505) are recognised by constraint name
  (`src/database/duplicate-key.ts`).
- Product search is a `tsvector` column kept up to date by a trigger (migration
  `0001_product_search_trigger.sql`), with a GIN index; the text config is `simple`.

## Tables (25)

| Table                       | Owner module    | Holds                                                                                                                                       | Notable indexes and expiry                                                                                                       |
| --------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `counters`                  | `database`      | The next public id per sequence                                                                                                             | primary key                                                                                                                      |
| `customers`                 | `customer`      | Accounts, roles, password hash, token version, lockout counters, address book (`jsonb`; limit in the address settings), default address id  | unique `customer_id`; partial unique `email`, `phone`, `password_recovery_token_hash`                                            |
| `revoked_tokens`            | `auth`          | Hashes of signed-out tokens                                                                                                                 | primary key `token_hash`; purged after `expires_at`                                                                              |
| `categories`                | `catalog`       | Category tree and publish state                                                                                                             | unique `category_id` and `se_name`                                                                                               |
| `manufacturers`             | `catalog`       | Brands                                                                                                                                      | unique `manufacturer_id` and `se_name`                                                                                           |
| `products`                  | `catalog`       | Products with pictures, specifications and attributes (`jsonb`), the search vector, `category_ids` and `manufacturer_ids`                   | unique `product_id` and `se_name`; GIN on `search_vector`, `category_ids`, `manufacturer_ids`                                    |
| `product_combinations`      | `catalog`       | One row per attribute combination of a product (key, SKU, price change, stock)                                                              | unique `(product_id, attributes_key)`                                                                                            |
| `shopping_cart_items`       | `shopping-cart` | Cart lines and wishlist lines                                                                                                               | unique per owner + type + product + attributes; `(shopping_cart_type, updated_at)` for the admin list; purged after `expires_at` |
| `cart_states`               | `shopping-cart` | Per-owner cart state; nothing writes it now                                                                                                 | unique owner key; purged after `expires_at`                                                                                      |
| `orders`                    | `order`         | Orders, their lines, addresses, totals, state history, notes (`jsonb`)                                                                      | unique `order_id`, `custom_order_number`, `(owner_key, idempotency_key)`; `(created_at, order_id)` indexes for list sorting      |
| `districts`                 | `directory`     | The 64 districts of Bangladesh                                                                                                              | unique `district_id`, unique name ignoring case                                                                                  |
| `cities`                    | `directory`     | Areas inside a district                                                                                                                     | unique `city_id`, unique `(district_id, lower(name))`                                                                            |
| `shipping_methods`          | `shipping`      | Delivery methods and their one charge                                                                                                       | primary key; unique name (case ignored) among not archived; `charge >= 0`                                                        |
| `district_shipping_methods` | `shipping`      | The method of each district                                                                                                                 | primary key `district_id`; foreign keys, delete restricted                                                                       |
| `shipping_price_history`    | `shipping`      | Every charge a method has had                                                                                                               | primary key `(method, price_version)`                                                                                            |
| `shipping_rates`            | `shipping`      | Old rates by place, unused, kept for rollback                                                                                               | unique `(method, district, city)` with nulls equal                                                                               |
| `settings`                  | `settings`      | One row: store, storefront, address and app-landing settings (`jsonb`)                                                                      | primary key                                                                                                                      |
| `topics`                    | `topic`         | Content pages (About us, policies)                                                                                                          | unique `topic_id`, `se_name`, system name ignoring case                                                                          |
| `home_sliders`              | `home`          | Home-page slides                                                                                                                            | primary key, `(published, display_order, slider_id)`                                                                             |
| `mobile_devices`            | `mobile-api`    | Phones registered by `POST /appstart`: device id, FCM token, platform, signed-in customer (null for guests)                                 | unique `device_id` and `subscription_id`, `customer_id`, `(updated_at, id)`                                                      |
| `push_templates`            | `push`          | Saved campaign messages: title, body, picture, what tapping opens                                                                           | primary key                                                                                                                      |
| `push_event_templates`      | `push`          | An administrator's wording of an order push, per event; no row means the built-in default                                                   | primary key                                                                                                                      |
| `push_notifications`        | `push`          | Every push sent (campaign or order event): counts, status, first error, cursor of a batched campaign. No whole tokens. Purged after 90 days | unique idempotency key; created; status                                                                                          |
| `firebase_service_account`  | `mobile-api`    | One row: the Firebase key file, AES-256-GCM encrypted                                                                                       | primary key                                                                                                                      |
| `message_templates`         | `email`         | Overrides of the built-in email templates                                                                                                   | primary key `name`                                                                                                               |
| `queued_emails`             | `email`         | The email outbox: body, state, attempts, next attempt                                                                                       | `(sent_at, next_attempt_at)`, `created_at`, `order_id`                                                                           |
| `activity_log`              | `activity-log`  | Who changed what in the admin API (no request bodies); an admin can clear it                                                                | `(customer_id, activity_log_id)`; purged after 365 days                                                                          |
| `rate_limits`               | `rate-limit`    | Request counts per route and caller                                                                                                         | purged after `expires_at`                                                                                                        |

`report` reads `orders`, `customers` and `products` and owns nothing. Indexes that sort `DESC` are
declared `NULLS FIRST` to match PostgreSQL's default ([gotchas.md](gotchas.md)).

## The `catalog` schema (new product management)

Defined in `src/database/schema/product-catalog.ts` (migrations `0005` to `0014`, and `0015` for cart lines;
relations in `product-catalog.relations.ts`). It replaces the
`public` catalog tables (`categories`, `manufacturers`, `products`, `product_combinations`) module by
module; until then those stay in use. Old data was removed once ([catalog-reset.md](catalog-reset.md)).

**Cart and orders use both catalogs.** A `shopping_cart_items` row has either `product_id` (old) or
`product_variant_id` (new), never both (`shopping_cart_items_product_check`). An order line in
`orders.items` is a copy of what was bought; a variant line has `variantId` and `productId` `0`.
A placed order holds its variant stock in one reservation, `order:<orderId>`: `CONFIRMED` when
placed, `CONSUMED` when shipped (`FULFILL`), `RELEASED` when cancelled (`RELEASE`) or returned
(`RETURN`). All of it changes in the order's own transaction (`OrderStockService`).

- Primary keys are UUIDs. Categories, brands, products, variants, attributes and options also have a
  unique numeric `code`, the public id for carts, orders and the apps.
- Every purchasable item is a variant with its own SKU (unique ignoring case, never reused), price
  (`variant_prices`) and stock (`inventory_levels`). Money is `numeric(12,2)` read as a string.
- A product's variant axes are in `product_variant_axes`, and each variant's options in
  `variant_attribute_values`. `combination_key` is those pairs sorted by attribute id, unique per
  product among variants that are not deleted. Variants also carry an optional barcode (unique among
  live ones), weight, dimensions and `ACTIVE`/`INACTIVE`
  ([admin-catalog-variants-api.md](admin-catalog-variants-api.md)).
- Deferred triggers check at commit: a `SIMPLE` product has no axes and at most one variant; a
  `VARIABLE` product's variants have exactly one option per axis; a product with variants has a
  default; an `ACTIVE` product has an active variant, and each active one has a price. A draft's
  variants need none, and a draft may have no variant. The triggers lock the product row, so a
  transaction that changes variants can wait for another one on the same product.
- A variant's price (`variant_prices`) has `regular_price`, an optional `sale_price` (never above it)
  with an optional sale window, an optional private `cost_price`, and a `currency` (`BDT`). The
  selling price is computed, never stored
  ([admin-catalog-pricing-api.md](admin-catalog-pricing-api.md)). Public code reads prices through
  `PricingService`, which does not select the cost.
- Stock is per variant and location (`inventory_locations`; one default, `MAIN`, is used).
  `available_qty` is generated as on hand − reserved − safety stock, and is negative when backordered.
  No row means no stock. Every change writes a row to `inventory_movements`, which a trigger keeps
  append-only. Holds are `stock_reservations` with `stock_reservation_items`; a variant with reserved
  units cannot be deleted ([admin-catalog-inventory-api.md](admin-catalog-inventory-api.md)).
- Products are `SIMPLE` or `VARIABLE`, and `DRAFT`, `ACTIVE` (needs `published_at`, the first
  publication) or `ARCHIVED`. Categories and brands are `ACTIVE` or `INACTIVE`.
- Products, categories and brands are soft deleted (`deleted_at`); their slugs stay reserved. Media
  and category links are deleted outright.
- A category cannot sit below itself. A product has any number of categories and at most one primary
  one, and at most one primary picture of its own and one per variant.
- An attribute's type (`TEXT`, `NUMBER`, `BOOLEAN`, `SELECT`, `MULTI_SELECT`) and scope
  (`PRODUCT_SPECIFICATION` or `VARIANT_OPTION`) are fixed. Composite foreign keys keep variant options
  out of specifications and the reverse; each value is in the column of its type
  ([admin-catalog-attributes-api.md](admin-catalog-attributes-api.md)).

| Table                                                                  | Holds                                                 |
| ---------------------------------------------------------------------- | ----------------------------------------------------- |
| `categories`, `brands`                                                 | Category tree and brands, with slugs and SEO fields   |
| `products`, `product_categories`, `product_slug_history`               | Product, its categories (one primary), former slugs   |
| `attribute_definitions`, `attribute_options`, `category_attributes`    | Typed attribute definitions and which a category uses |
| `product_attribute_values`                                             | Specifications                                        |
| `product_variant_axes`, `product_variants`, `variant_attribute_values` | Variant axes, variants, their options                 |
| `variant_prices`                                                       | Prices                                                |
| `inventory_locations`, `inventory_levels`, `inventory_movements`       | Warehouses, stock and its history                     |
| `stock_reservations`, `stock_reservation_items`                        | Stock held for checkouts and orders                   |
| `product_media`                                                        | Gallery; a `variant_id` marks a variant's picture     |

Brands, categories, products and product pictures are written by `src/modules/product-management`
([admin-catalog-api.md](admin-catalog-api.md)). Deletes are soft, so slugs and SKUs stay reserved;
product pictures are removed outright.

## Widget zones

Defined in `src/database/schema/widget-zone.ts` (migration `0021`). Administrators manage them under
`/admin/widget-zones` ([WIDGET_ZONE_ADMIN_API_DOCUMENTATION.md](WIDGET_ZONE_ADMIN_API_DOCUMENTATION.md));
customers read the live ones under `/storefront/widget-zones`.

| Table                  | Holds                                                                                                  | Notable indexes and rules                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `widget_zones`         | Zone id (public number), name, system name, description, `is_active`, `display_order`, optional window | unique `lower(name)` and `system_name`; system name pattern check; `ends_at > starts_at`          |
| `widget_zone_products` | A catalog product in a zone with its `position`                                                        | primary key `(zone_id, product_id)`; `(zone_id, position, product_id)`; both foreign keys cascade |

`position` has no unique constraint: the service rewrites it as 0..n-1 inside a transaction that locks
the zone row, so concurrent edits of one zone are serialized. Products that are soft-deleted keep their
row but are left out of every read and removed by the next write.

## Coupons

Defined in `src/database/schema/coupon.ts` (migrations `0017`, `0018` and `0020`; relations in
`coupon.relations.ts`). Checkout applies them and admins manage them under `/admin/coupons`
([admin app](admin-coupon-api.md)). Money is `numeric(12,2)`.

| Table                     | Holds                                                                                 | Notable keys                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `coupons`                 | Code, discount, minimum order, limits, dates, scope, `is_public` (listed in the apps) | unique `normalized_code`, also for archived and deleted coupons                            |
| `coupon_products`         | Products of a `SPECIFIC_PRODUCTS` coupon (new catalog)                                | primary key `(coupon_id, product_id)`                                                      |
| `coupon_categories`       | Categories of a `SPECIFIC_CATEGORIES` coupon                                          | primary key `(coupon_id, category_id)`                                                     |
| `coupon_customers`        | The only customers who may use it; no rows means all                                  | primary key `(coupon_id, customer_id)`                                                     |
| `coupon_redemptions`      | One coupon on one order, with the amounts taken off                                   | unique `(coupon_id, order_id)`, `(customer_id, idempotency_key)`; one active row per order |
| `coupon_redemption_items` | What came off each order line                                                         | unique `(redemption_id, line_number)`                                                      |

- **Limits** are enforced by a trigger on `coupon_redemptions`: it locks the coupon's row, then
  counts the uses that are `REDEEMED`, or `RESERVED` and not past `expires_at`. There is no counter.
  It raises `check_violation` with constraint `coupon_total_usage_limit` or
  `coupon_customer_usage_limit`. It needs `read committed` (the default) or `serializable`.
- **Life of a redemption:** it starts `RESERVED` and moves once, to `REDEEMED`, `RELEASED` or
  `EXPIRED`. A lapsed reservation cannot be redeemed.
- **Retries:** the limit is checked before the unique keys, so look up a redemption by its
  idempotency key before inserting.
- Customers must be signed in, and one coupon applies to an order. Eligibility rows go with their
  coupon; products, categories, customers, orders and redeemed coupons cannot be deleted from
  under them.

### Applying a coupon (`src/modules/coupon`)

`CouponValidationService.preview` says whether a code applies to a cart and what it takes off. It
only reads: no lock, no reservation. Prices come from the database; the cart sends none.

- **No tax:** the store has none, so there is no before or after tax. The item discount comes off
  the merchandise subtotal, a delivery discount off the delivery charge left after free delivery,
  and the cash-on-delivery fee is never discounted. Percentages apply to the current selling price,
  sale prices included.
- **Minimum order** is measured on the whole merchandise subtotal; the discount on the eligible
  lines only. A listed category covers its subcategories.
- **Rounding:** exact poisha arithmetic, halves up. A discount is split over eligible lines by
  largest remainder, so the lines add up to it.
- **Refused** with `COUPON_NOT_APPLICABLE`: a second code, a cart with old-catalog items or an
  unavailable one, and a coupon that would take nothing off. Stock is checkout's check, not this one.

| Code                                  | Status | When                                                   |
| ------------------------------------- | ------ | ------------------------------------------------------ |
| `COUPON_NOT_FOUND`                    | 404    | Unknown, draft or deleted code                         |
| `COUPON_INACTIVE`                     | 422    | Switched off or archived                               |
| `COUPON_NOT_STARTED`                  | 422    | Before `starts_at`                                     |
| `COUPON_EXPIRED`                      | 422    | From `expires_at` on                                   |
| `COUPON_USAGE_LIMIT_REACHED`          | 409    | Every use is taken                                     |
| `COUPON_ALREADY_USED`                 | 409    | A once-per-customer coupon the customer has used       |
| `COUPON_CUSTOMER_USAGE_LIMIT_REACHED` | 409    | The customer has used it as often as allowed           |
| `COUPON_MINIMUM_ORDER_NOT_MET`        | 422    | Subtotal below the minimum                             |
| `COUPON_CUSTOMER_NOT_ELIGIBLE`        | 422    | Guest, not on the list, or not a first order           |
| `COUPON_PRODUCT_NOT_ELIGIBLE`         | 422    | No line is covered                                     |
| `COUPON_NOT_APPLICABLE`               | 422    | The cases above that are about the cart or the request |

### Checkout and the order's life

The code a customer applied is kept in `cart_states.coupon_code` (migration `0020`), one row per
signed-in cart owner. Checkout reads it when the form sends no `CouponCode`, and recounts it every
time; placing an order with a coupon clears it in the same transaction. The storefront routes are in
the [storefront guide](storefront-api/developer-guide.md#55-coupons).

Checkout takes an optional `CouponCode`; `summary` and `confirm` price it the same way. The item
discount is the order's `order_sub_total_discount`, a delivery discount lowers `order_shipping`, and
`order_total` is what is payable. The store's free-delivery threshold is judged before the coupon.
`orders.coupon` (migration `0019`) copies the coupon: id, code, name, type, value, both discounts and
the covered lines, so later edits to a coupon change no order.

| What happens to the order                                      | Its redemption |
| -------------------------------------------------------------- | -------------- |
| Placed (in the same transaction as the order)                  | `RESERVED`     |
| Becomes paid: cash collected on delivery, or "mark paid"       | `REDEEMED`     |
| Cancelled by the customer or store, or refused and returned    | `RELEASED`     |
| A reservation with an `expires_at` that passed (the purge job) | `EXPIRED`      |

- Cash on delivery is the only payment method; there is no gateway and so no webhook or failed
  payment. A gateway that marks orders paid or cancels them gets the same transitions. Only a method
  that holds an order for payment would set `expires_at`; today no reservation has one.
- Redeeming and releasing touch only a `RESERVED` row, so repeats do nothing.
- Placing locks the coupon (and, for first-order coupons, the customer), refuses one that changed
  since checkout read it (its `updated_at`: whatever edits a coupon or its targets must bump it), and
  lets the trigger enforce the limits. A refusal rolls back the whole order. A retried confirmation
  returns the first order and takes one use.
- An administrator's order edit keeps the placed discount, capped at the new subtotal, as for any
  discount; it is not recalculated, and the snapshot and redemption keep what was placed. Changing
  the delivery charge in an edit replaces a coupon's free delivery.

## Migrations

The schema is SQL in `drizzle/`, generated by drizzle-kit from `src/database/schema/`:

```bash
npm run db:generate                  # after changing src/database/schema: writes drizzle/NNNN_*.sql
npm run build && npm run db:migrate  # applies the migrations that have not run yet
```

`db:migrate` is safe to re-run and uses `DATABASE_URL_UNPOOLED` (Neon's direct connection) when it
is set, else `DATABASE_URL`. Commit the generated file and the `drizzle/meta` changes together with
the schema change, and run it against each database (local, Neon branch, production) **before**
deploying code that needs it. Never edit a migration that has been applied anywhere; add a new one.

## Expiry (the purge job)

PostgreSQL has no time-to-live indexes. A Vercel cron (`vercel.json`) calls
`/api/v1/internal/jobs/purge-expired` daily at 03:00 UTC (`CRON_SECRET`, as the email job does).
`ExpiredDataPurger` deletes expired rate-limit windows, revoked tokens, guest cart lines and cart
states, activity-log rows older than 365 days, and sent emails older than 30 days. It marks lapsed
coupon reservations `EXPIRED`. Readers never
depend on it: an expired rate-limit window restarts when read, and an expired revoked token is an
invalid token anyway. One visible effect: a guest cart line may live up to about a day longer than
its 30 days, until the next purge.

## Transactions

Order placement and a few cart moves write several rows at once through `TransactionRunner`
(`src/database/transaction-runner.ts`), which retries a transaction PostgreSQL aborted for a
serialization failure (40001) or a deadlock (40P01). Repository methods take an optional
`executor` (the database or the transaction); inside a transaction, pass the transaction to every
call (see [gotchas.md](gotchas.md)). Stock, cart and login-lockout counters change in one
guarded `UPDATE ... RETURNING` statement, so racing requests cannot oversell.

## Seed and sample data

| Command                                     | Adds                                                                        | Safe in production                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `npm run db:seed:directory`                 | 64 districts, the main Dhaka areas                                          | yes, inserts only what is missing                                                  |
| `npm run db:seed:topics`                    | the 5 system topics                                                         | yes, inserts only what is missing                                                  |
| `npm run db:seed -- --force --allow-remote` | demo brands, categories, products 1001-1003, shipping methods and districts | only on an empty store; it overwrites those ids. It refuses a database with orders |

The live catalog was emptied on 2026-12-10 ([catalog-reset.md](catalog-reset.md)); do not seed it again.
