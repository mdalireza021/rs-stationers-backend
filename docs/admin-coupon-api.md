# Admin coupon API

For the admin app. Every route is under `/api/v1/admin/coupons`, takes the usual `deviceId` and
`Token` headers, needs the **`ManageCoupons`** permission (administrators have it) and answers with
the standard envelope. Request and response fields are in the
[generated reference](admin-api/README.md).

| Route                  | Does                                                    |
| ---------------------- | ------------------------------------------------------- |
| `POST /`               | Create a coupon (`201`)                                 |
| `GET /`                | List, search and filter                                 |
| `GET /:id`             | One coupon with its products, categories and customers  |
| `PATCH /:id`           | Change what is sent                                     |
| `PATCH /:id/status`    | `{ "status": "ACTIVE" }` or `"INACTIVE"`                |
| `DELETE /:id`          | Archive                                                 |
| `GET /:id/redemptions` | Each order that used it, newest first; filter `status`  |
| `GET /:id/statistics`  | Counts by status, uses left, customers, discount totals |

`:id` is the coupon's UUID. `productIds`, `categoryIds` and `customerIds` are the public numbers of
**new-catalog** products and categories, and of customers.

## Fields

- `code`: 3 to 50 letters, digits, `-` or `_`; matched ignoring case; never reused.
- `discountType`: `PERCENTAGE` (`discountValue` above 0, at most 100; optional
  `maximumDiscountAmount`), `FIXED_AMOUNT` (taka, above 0) or `FREE_SHIPPING` (no value).
- Money is a string such as `"150"` or `"99.50"`.
- `startsAt`, `expiresAt`: an ISO time, or a date, which means the whole day in Dhaka. `null` means
  no limit.
- `totalUsageLimit`, `perCustomerUsageLimit`: whole numbers or `null`; per customer not above total.
- `applicabilityScope`: `ALL_PRODUCTS`, `SPECIFIC_PRODUCTS` (with `productIds`) or
  `SPECIFIC_CATEGORIES` (with `categoryIds`; subcategories count).
- `customerEligibility`: `ALL_CUSTOMERS` or `SPECIFIC_CUSTOMERS` (with `customerIds`).
- `firstOrderOnly`; `isStackable` only `false`.
- `isPublic` (default `false`): list the coupon in the storefront apps. A coupon that is not public
  still works when its code is typed.
- `status` on create: `DRAFT` (default), `ACTIVE` or `INACTIVE`. Only `ACTIVE` coupons work.

## Listing

`pageNumber`, `pageSize`, `search` (code or name), `status`, `discountType`, `applicabilityScope`,
`validity` (`UPCOMING`, `CURRENT`, `EXPIRED`), `sortBy` (`createdAt` by default, `code`, `name`,
`startsAt`, `expiresAt`, `usageCount`) and `sortOrder` (`desc` by default). Archived coupons are
listed only with `status=ARCHIVED`.

## Changing and archiving

- Send only what changes. A list replaces the whole list. Changing the scope drops the old list.
- To open a restricted coupon to everyone, send `"customerEligibility": "ALL_CUSTOMERS"`; an empty
  `customerIds` alone is refused.
- Once a coupon has been used, even by a cancelled order, `code` and `discountType` stay.
- Edits never change placed orders.
- Archiving cannot be undone. Orders and history stay, and an order holding the coupon still spends
  or frees its use.

## Errors

| `code`                | Status | Meaning                                              |
| --------------------- | ------ | ---------------------------------------------------- |
| (none)                | 400    | A field is malformed; see `errors`                   |
| `COUPON_NOT_FOUND`    | 404    | No such coupon                                       |
| `COUPON_CODE_IN_USE`  | 409    | Another coupon, perhaps archived, has the code       |
| `COUPON_ARCHIVED`     | 409    | An archived coupon cannot be changed                 |
| `COUPON_FIELD_LOCKED` | 409    | The code or type of a used coupon                    |
| `COUPON_INVALID`      | 422    | The settings contradict; `errors` lists every reason |
| `COUPON_EXPIRED`      | 422    | Activating a coupon that has ended                   |
