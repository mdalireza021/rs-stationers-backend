# Data model

_Purpose: the MongoDB collections, who owns them and how indexes are managed. Field-level detail is
in the Mongoose schema classes (`src/modules/*/schemas/*.schema.ts`), which are the source of truth.
Last verified against commit `828d2a4`._

## Conventions

- **Public ids are numbers** (`customerId`, `productId`, `orderId`...) from `IdSequenceService`,
  stored next to MongoDB's own `_id`. Clients and URLs only ever use the public id.
  The counters live in the `counters` collection (`src/database/schemas/counter.schema.ts`).
- Most documents have `createdAt` / `updatedAt` (Mongoose `timestamps`). All dates are stored as UTC.
- Money is a number in taka (BDT); the currency is fixed (`src/shared/constants`).
- Addresses saved or ordered before 2026-12-08 have `firstName`, `lastName` and a typed `area`
  instead of `fullName`. There is no migration: read them through `addressText`
  (`src/modules/directory/stored-address.ts`). Saving an address book entry converts it.
- Orders keep their **own copy** of addresses and product lines, so editing a product or address
  later never changes a placed order.
- Carts and wishlists share one collection and are told apart by `shoppingCartType`; the owner is
  `customer:<id>` or `guest:<deviceId>`.

## Collections (24)

| Collection                 | Owner module    | Holds                                                                                                                                         | Notable indexes and expiry                                                                                                                                                                           |
| -------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `counters`                 | `database`      | The next public id per sequence                                                                                                               | `_id` only                                                                                                                                                                                           |
| `customers`                | `customer`      | Accounts, roles, password hash, token version, lockout counters, embedded address book (limit in the address settings) and default address id | unique `customerId`, partial unique `email` and `phone`, `passwordRecoveryTokenHash`                                                                                                                 |
| `revoked_tokens`           | `auth`          | Hashes of signed-out tokens                                                                                                                   | unique `tokenHash`, TTL on `expiresAt`                                                                                                                                                               |
| `categories`               | `catalog`       | Category tree and publish state                                                                                                               | unique `categoryId` and `seName`                                                                                                                                                                     |
| `manufacturers`            | `catalog`       | Brands                                                                                                                                        | unique `manufacturerId` and `seName`                                                                                                                                                                 |
| `products`                 | `catalog`       | Products with pictures, specifications, attributes and combinations (price, stock key)                                                        | unique `productId` and `seName`, text index `product_text` (search), `categoryIds`, `manufacturerIds`, `price`, `showOnHomepage`                                                                     |
| `shopping_cart_items`      | `shopping-cart` | Cart lines and wishlist lines                                                                                                                 | unique per owner + type + product + attributes; `{ shoppingCartType, updatedAt }` for the admin list; TTL on `expiresAt` (guests)                                                                    |
| `cart_states`              | `discount`      | Coupon codes applied to a cart                                                                                                                | unique owner key, TTL on `expiresAt`                                                                                                                                                                 |
| `discounts`                | `discount`      | Discounts (levels, amount or percent, dates, limits, optional coupon code)                                                                    | `discountId`, unique `couponCode`, `{ active, discountType }`                                                                                                                                        |
| `discount_usage_history`   | `discount`      | One row per discount used on an order                                                                                                         | unique `{ discountId, orderId }`, `{ discountId, customerId }`, `orderId`, `{ discountId, createdAt }`                                                                                               |
| `orders`                   | `order`         | Orders, their lines, addresses, totals, state history, notes                                                                                  | unique `orderId`, `customOrderNumber`, unique `{ ownerKey, idempotencyKey }`; `{ customerId, createdAt, orderId }`, `{ createdAt, orderId }`, `{ orderStatus, createdAt, orderId }` for list sorting |
| `districts`                | `directory`     | The 64 districts of Bangladesh                                                                                                                | unique `districtId`, unique name                                                                                                                                                                     |
| `cities`                   | `directory`     | Areas inside a district                                                                                                                       | unique `cityId`, `{ districtId, displayOrder, name }`, unique `{ districtId, name }`                                                                                                                 |
| `shipping_methods`         | `shipping`      | Delivery methods                                                                                                                              | unique `shippingMethodId`                                                                                                                                                                            |
| `shipping_rates`           | `shipping`      | Price per method and place (district, optional city)                                                                                          | unique `shippingRateId`, unique `{ method, district, city }`                                                                                                                                         |
| `settings`                 | `settings`      | One document: store, storefront, address and app-landing settings                                                                             | none needed                                                                                                                                                                                          |
| `topics`                   | `topic`         | Content pages (About us, policies)                                                                                                            | unique `topicId` and `seName`, unique system name ignoring case                                                                                                                                      |
| `home_sliders`             | `home`          | Home-page slides                                                                                                                              | unique `sliderId`, `{ published, displayOrder, sliderId }`                                                                                                                                           |
| `mobile_devices`           | `mobile-api`    | Phones registered by `POST /appstart`: `deviceId`, FCM token, platform, signed-in customer (null for guests)                                  | unique `mobileDeviceId`, `deviceId` and `subscriptionId`, `customerId`, `{ updatedAt, mobileDeviceId }`, `{ deviceType, updatedAt, mobileDeviceId }`                                                 |
| `firebase_service_account` | `mobile-api`    | One document: the Firebase key file, AES-256-GCM encrypted                                                                                    | none needed                                                                                                                                                                                          |
| `message_templates`        | `email`         | Overrides of the built-in email templates                                                                                                     | unique `name`                                                                                                                                                                                        |
| `queued_emails`            | `email`         | The email outbox: body, state, attempts, next attempt                                                                                         | unique `queuedEmailId`, `{ sentAt, nextAttemptAt }`, `createdAt`, `orderId`                                                                                                                          |
| `activity_log`             | `activity-log`  | Who changed what in the admin API (no request bodies)                                                                                         | unique `activityLogId`, `{ customerId, activityLogId }`, TTL on `createdAt` (365 days)                                                                                                               |
| `rate_limits`              | `rate-limit`    | Request counts per route and caller                                                                                                           | TTL on `expiresAt`                                                                                                                                                                                   |

`report` reads `orders`, `customers` and `products` and owns nothing.

## Indexes in production

Mongoose builds indexes by itself only outside production (`autoIndex` is off in production).
The unique emails, seNames, the text index and every TTL depend on them, so **after any deploy that
changes a schema** run:

```bash
npm run build && npm run db:indexes     # needs MONGODB_URI in the environment
```

It is safe to re-run, creates missing indexes, drops only the ones a newer index replaced, applies
data upgrades (for example the wishlist and shipping releases, see
[README: Deploying to Vercel](../README.md#deploying-to-vercel)), prints a per-collection summary and
exits 1 if any collection failed. The list of indexed models is `src/scripts/indexed-models.ts`;
add a new model there. A new collection with indexes is not safe to ship without this step.

`settings` and `firebase_service_account` have no explicit indexes, so the run reports 22 collections.

## Transactions

Order placement and a few cart moves write several documents at once through
`TransactionRunner`, which needs a **replica set**. Atlas always is one; for local MongoDB start
`mongod` with `--replSet`. The integration tests start their own single-node replica set.

## Seed and sample data

| Command                                     | Adds                                                                                                                  | Safe in production                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `npm run db:seed:directory`                 | 64 districts, the main Dhaka areas                                                                                    | yes, inserts only what is missing                                                  |
| `npm run db:seed:topics`                    | the 5 system topics                                                                                                   | yes, inserts only what is missing                                                  |
| `npm run db:seed -- --force --allow-remote` | demo brands, categories, products 1001-1003, shipping methods and rates, discounts (coupons `WELCOME100`, `FREESHIP`) | only on an empty store; it overwrites those ids. It refuses a database with orders |

The live database currently holds this demo catalog. Replace it with the real catalog through the
admin API (see [status-and-roadmap.md](status-and-roadmap.md)).
