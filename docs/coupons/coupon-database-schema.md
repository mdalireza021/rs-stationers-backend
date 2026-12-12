# Coupon database schema

PostgreSQL tables behind the coupon system. Source of truth: `src/database/schema/coupon.ts`
(Drizzle) and the migrations `0017_coupons.sql`, `0018_coupon_rules.sql`, `0019_order_coupon.sql`
and `0020_storefront_coupons.sql` in `drizzle/`. Migration `0016_remove_discounts.sql` removed the
old discount tables and the cart's `coupon_codes` column; nothing of the old system remains.

Conventions: money is `numeric(12,2)` and is read and written as text; timestamps are
`timestamptz`; coupon, redemption and redemption-item ids are UUIDs; product, category and
customer references use the **new catalog** and customer tables.

## Entity relationships

```text
customers ──< coupon_customers >── coupons ──< coupon_products >── catalog.products
                                      │  └────< coupon_categories >── catalog.categories
                                      │
                                      └──< coupon_redemptions >── orders (one active redemption per order)
                                                │   └── customers
                                                └──< coupon_redemption_items >── products, variants

orders.coupon (jsonb)   the coupon exactly as the order was placed
cart_states.coupon_code the code the customer applied, kept with the cart
```

## `coupons`

| Column                     | Type          | Null | Default        | Notes                                                                                        |
| -------------------------- | ------------- | ---- | -------------- | -------------------------------------------------------------------------------------------- |
| `id`                       | uuid          | no   | random         | Primary key.                                                                                 |
| `code`                     | text          | no   |                | As the administrator wrote it.                                                               |
| `normalized_code`          | text          | no   |                | Trimmed, upper case. **Unique.** What customer input is matched against.                     |
| `name`                     | text          | no   |                | Not blank.                                                                                   |
| `description`              | text          | yes  |                |                                                                                              |
| `discount_type`            | text          | no   |                | `PERCENTAGE`, `FIXED_AMOUNT`, `FREE_SHIPPING`.                                               |
| `discount_value`           | numeric(12,2) | no   | `0`            | Percent or taka; `0` for free shipping.                                                      |
| `currency`                 | text          | no   | `BDT`          | Three capital letters.                                                                       |
| `minimum_order_amount`     | numeric(12,2) | no   | `0`            | At least 0.                                                                                  |
| `maximum_discount_amount`  | numeric(12,2) | yes  |                | Percentage coupons only; above 0.                                                            |
| `total_usage_limit`        | integer       | yes  |                | Above 0; null is unlimited.                                                                  |
| `per_customer_usage_limit` | integer       | yes  |                | Above 0 and not above the total limit.                                                       |
| `starts_at`, `expires_at`  | timestamptz   | yes  |                | `expires_at` after `starts_at`.                                                              |
| `first_order_only`         | boolean       | no   | `false`        |                                                                                              |
| `applicability_scope`      | text          | no   | `ALL_PRODUCTS` | `ALL_PRODUCTS`, `SPECIFIC_PRODUCTS`, `SPECIFIC_CATEGORIES`.                                  |
| `status`                   | text          | no   | `DRAFT`        | `DRAFT`, `ACTIVE`, `INACTIVE`, `ARCHIVED`.                                                   |
| `is_stackable`             | boolean       | no   | `false`        | A check forces `false`: coupons do not stack.                                                |
| `is_public`                | boolean       | no   | `false`        | Listed in the storefront apps (migration `0020`).                                            |
| `created_by`, `updated_by` | integer       | yes  |                | FK to `customers.customer_id`, `ON DELETE RESTRICT`.                                         |
| `deleted_at`               | timestamptz   | yes  |                | Soft delete; the code stays reserved.                                                        |
| `created_at`, `updated_at` | timestamptz   | no   | now            | `updated_at` moves on every change; checkout uses it to detect a coupon edited mid-checkout. |

Constraints and indexes:

| Name                                          | Rule                                                                                     |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `coupons_normalized_code_uq`                  | Unique `normalized_code`: **codes are never reused**, also after archive or soft delete. |
| `coupons_normalized_code_check`               | `normalized_code = upper(btrim(code))` and matches `^[A-Z0-9_-]{3,50}$`.                 |
| `coupons_name_check`                          | `btrim(name) <> ''`.                                                                     |
| `coupons_discount_type_check`                 | Type is one of the three values.                                                         |
| `coupons_discount_value_check`                | Percentage: above 0 and at most 100. Fixed: above 0. Free shipping: exactly 0.           |
| `coupons_maximum_discount_check`              | Cap is null, or above 0 **and** the type is `PERCENTAGE`.                                |
| `coupons_minimum_order_check`                 | `minimum_order_amount >= 0`.                                                             |
| `coupons_total_limit_check`                   | `total_usage_limit > 0`.                                                                 |
| `coupons_customer_limit_check`                | Per-customer limit above 0 and not above the total limit.                                |
| `coupons_dates_check`                         | `expires_at > starts_at`.                                                                |
| `coupons_currency_check`                      | `^[A-Z]{3}$`.                                                                            |
| `coupons_scope_check`, `coupons_status_check` | Enum values.                                                                             |
| `coupons_stacking_check`                      | `not is_stackable`.                                                                      |
| `coupons_status_created_idx`                  | `(status, created_at)` where `deleted_at is null`: the admin list.                       |

## Target tables

All three use `ON DELETE CASCADE` from the coupon and `ON DELETE RESTRICT` to the target, so a
product, category or customer that a coupon names cannot be deleted from under it.

| Table               | Columns                              | Primary key                | Meaning                                                                                              |
| ------------------- | ------------------------------------ | -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `coupon_products`   | `coupon_id`, `product_id` (uuid)     | `(coupon_id, product_id)`  | Products of a `SPECIFIC_PRODUCTS` coupon. Index on `product_id`.                                     |
| `coupon_categories` | `coupon_id`, `category_id` (uuid)    | `(coupon_id, category_id)` | Categories of a `SPECIFIC_CATEGORIES` coupon; subcategories count. Index on `category_id`.           |
| `coupon_customers`  | `coupon_id`, `customer_id` (integer) | `(coupon_id, customer_id)` | The only customers who may use the coupon. **No rows means every customer.** Index on `customer_id`. |

## `coupon_redemptions`

One coupon on one order.

| Column                     | Type          | Null | Default    | Notes                                                                   |
| -------------------------- | ------------- | ---- | ---------- | ----------------------------------------------------------------------- |
| `id`                       | uuid          | no   | random     | Primary key.                                                            |
| `coupon_id`                | uuid          | no   |            | FK `coupons.id`, `RESTRICT`.                                            |
| `customer_id`              | integer       | no   |            | FK `customers.customer_id`, `RESTRICT`.                                 |
| `order_id`                 | integer       | no   |            | FK `orders.order_id`, `RESTRICT`.                                       |
| `idempotency_key`          | text          | no   |            | The checkout `Idempotency-Key` that created it.                         |
| `status`                   | text          | no   | `RESERVED` | `RESERVED`, `REDEEMED`, `RELEASED`, `EXPIRED`.                          |
| `coupon_code_snapshot`     | text          | no   |            | The code when the order was placed.                                     |
| `discount_type_snapshot`   | text          | no   |            | The type when the order was placed.                                     |
| `discount_amount`          | numeric(12,2) | no   | `0`        | Off the items; not negative.                                            |
| `shipping_discount_amount` | numeric(12,2) | no   | `0`        | Off delivery; not negative.                                             |
| `currency`                 | text          | no   | `BDT`      |                                                                         |
| `reserved_at`              | timestamptz   | no   | now        |                                                                         |
| `redeemed_at`              | timestamptz   | yes  |            | Set **exactly** when `status = 'REDEEMED'` (check constraint).          |
| `expires_at`               | timestamptz   | yes  |            | A deadline for an unfinished reservation. Null while an order holds it. |
| `created_at`, `updated_at` | timestamptz   | no   | now        |                                                                         |

Constraints and indexes:

| Name                                                                                                     | Rule                                                                                         |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `coupon_redemptions_coupon_order_uq`                                                                     | Unique `(coupon_id, order_id)`: **no duplicate redemption of a coupon on an order.**         |
| `coupon_redemptions_idempotency_uq`                                                                      | Unique `(customer_id, idempotency_key)`: a retried checkout cannot take a second use.        |
| `coupon_redemptions_active_order_uq`                                                                     | Unique `order_id` where status in (`RESERVED`, `REDEEMED`): **one active coupon per order.** |
| `coupon_redemptions_status_check`, `_type_check`, `_amounts_check`, `_currency_check`, `_redeemed_check` | Enums, non-negative amounts, currency, and `redeemed_at` ⇔ `REDEEMED`.                       |
| `coupon_redemptions_coupon_idx`                                                                          | `(coupon_id, status)`: statistics and history.                                               |
| `coupon_redemptions_coupon_customer_idx`                                                                 | `(coupon_id, customer_id, status)`: per-customer limits.                                     |
| `coupon_redemptions_order_idx`                                                                           | `(order_id)`.                                                                                |
| `coupon_redemptions_expiry_idx`                                                                          | `(expires_at)` where `status = 'RESERVED'`: the purge job.                                   |

### Trigger `coupon_redemptions_rules` (migration `0018`)

A `BEFORE INSERT OR UPDATE` row trigger runs `coupon_redemption_rules()`. **Usage limits live here,
not in counter columns**, so there is no counter that can drift.

On insert:

1. A redemption must start as `RESERVED`.
2. Refused in a `REPEATABLE READ` transaction (the count would not see concurrent commits). The
   default `READ COMMITTED` is required.
3. The coupon row is locked (`FOR NO KEY UPDATE`), so redemptions of one coupon queue behind each
   other and each counts the earlier ones.
4. It counts the active uses: `REDEEMED` plus `RESERVED` whose `expires_at` is null or in the future.
   A lapsed reservation does not count.
5. If `used >= total_usage_limit` it raises a `check_violation` named `coupon_total_usage_limit`;
   if the customer's count reaches `per_customer_usage_limit`, `coupon_customer_usage_limit`. The
   application turns these into `COUPON_USAGE_LIMIT_REACHED` and
   `COUPON_CUSTOMER_USAGE_LIMIT_REACHED`.

On update:

- A redemption cannot move to another coupon, customer or order.
- Status moves **forward only**: only a `RESERVED` row may change status. `REDEEMED`, `RELEASED` and
  `EXPIRED` are final.
- A reservation with a deadline that has passed cannot be redeemed or have its deadline extended.

## `coupon_redemption_items`

What a redemption took off each order line.

| Column            | Type          | Notes                                                         |
| ----------------- | ------------- | ------------------------------------------------------------- |
| `id`              | uuid          | Primary key.                                                  |
| `redemption_id`   | uuid          | FK `coupon_redemptions.id`, `CASCADE`.                        |
| `line_number`     | integer       | The line's index in the order's `items`; at least 0.          |
| `product_id`      | uuid          | FK, `RESTRICT`.                                               |
| `variant_id`      | uuid          | FK, `RESTRICT`.                                               |
| `quantity`        | integer       | Above 0.                                                      |
| `line_subtotal`   | numeric(12,2) | The line before the discount; not negative.                   |
| `discount_amount` | numeric(12,2) | The line's share; not negative and not above `line_subtotal`. |
| `created_at`      | timestamptz   |                                                               |

Unique `(redemption_id, line_number)`; indexes on `product_id` and `variant_id`. Only eligible lines
get a row; a free-shipping redemption has none.

## Columns added elsewhere

| Table / column            | Migration | Type  | Meaning                                                                                                                                                                                                                                                                                 |
| ------------------------- | --------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orders.coupon`           | `0019`    | jsonb | The **order's own snapshot** of the coupon: `couponId`, `code`, `name`, `discountType`, `discountValue`, `discountAmount`, `shippingDiscountAmount` and `items[]` (`lineNumber`, `productId`, `variantId`, `quantity`, `lineSubtotal`, `discountAmount`). Null when no coupon was used. |
| `cart_states.coupon_code` | `0020`    | text  | The code a customer applied, kept with the cart until removed or spent. Not a reservation.                                                                                                                                                                                              |

`orders.coupon` and `coupon_redemptions` together mean a placed order never changes when the coupon
is edited, archived or deleted afterwards.

## Migration order

| #    | File                          | Does                                                                                                                      |
| ---- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 0016 | `0016_remove_discounts.sql`   | Drops the old discount tables, the cart's `coupon_codes` and the `discountId` counter.                                    |
| 0017 | `0017_coupons.sql`            | Creates `coupons`, the three target tables, `coupon_redemptions`, `coupon_redemption_items` and their checks and indexes. |
| 0018 | `0018_coupon_rules.sql`       | The usage-limit and status-transition trigger.                                                                            |
| 0019 | `0019_order_coupon.sql`       | `orders.coupon`.                                                                                                          |
| 0020 | `0020_storefront_coupons.sql` | `cart_states.coupon_code` and `coupons.is_public`.                                                                        |

Migrations run with `npm run db:migrate` (compiled script `dist/scripts/migrate.js`). The schema and
the migrations are kept in step: `drizzle-kit generate` reports "No schema changes".
