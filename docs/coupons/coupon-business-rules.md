# Coupon business rules

What a coupon is, who may use it, what it takes off and how the server decides. Every rule here is
implemented (see the code references) and covered by a test (see
[`coupon-testing-report.md`](coupon-testing-report.md)).

Code: `src/modules/coupon/` (`coupon-rules.ts`, `coupon-validation.service.ts`,
`coupon-eligibility.service.ts`, `coupon-calculation.service.ts`, `coupon-redemption.service.ts`,
`coupon-admin.service.ts`) and `src/modules/order/storefront-coupons.service.ts`.

## 1. General principles

- **The server decides.** Prices, discounts, shipping charges and totals are worked out on the
  server from the database every time. A client sends a code (and an address id), never an amount.
- **Signed-in customers only.** A guest cannot apply a coupon.
- **One coupon per order.** Coupons do not stack (`isStackable` is always `false`). Sending two
  different codes is refused as `COUPON_NOT_APPLICABLE`.
- **Currency is BDT**; exact arithmetic in whole poisha (hundredths of a taka), no floating point.
- **A coupon never edits history.** An order keeps the coupon values it was placed with.

## 2. Coupon definition

| Rule                 | Detail                                                                                                                                                                                                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code                 | 3 to 50 letters, digits, `-`, `_`. Matched ignoring case and surrounding spaces. **Unique forever**: an archived or deleted coupon keeps its code and nobody can reuse it. Two administrators creating the same code at once: exactly one succeeds, the other gets `COUPON_CODE_IN_USE`. |
| Discount type        | `PERCENTAGE` (value above 0 and at most 100), `FIXED_AMOUNT` (value above 0, taka), `FREE_SHIPPING` (value 0).                                                                                                                                                                           |
| Maximum discount     | Only for `PERCENTAGE`; above 0; `null` for no cap.                                                                                                                                                                                                                                       |
| Minimum order amount | At least 0. Compared with the cart's merchandise subtotal.                                                                                                                                                                                                                               |
| Dates                | `startsAt` and `expiresAt` optional; `expiresAt` after `startsAt`. A date alone means the whole Dhaka day (start of day for `startsAt`, last millisecond for `expiresAt`).                                                                                                               |
| Usage limits         | `totalUsageLimit` and `perCustomerUsageLimit`, each at least 1 or `null`; the per-customer limit cannot exceed the total.                                                                                                                                                                |
| First order only     | Only customers with no earlier order. A cancelled order does not count as an earlier order.                                                                                                                                                                                              |
| Product scope        | `ALL_PRODUCTS`; `SPECIFIC_PRODUCTS` (at least one product); `SPECIFIC_CATEGORIES` (at least one category; **subcategories are included**; deleted categories do not match). Lists are refused when the scope does not use them.                                                          |
| Customer scope       | `ALL_CUSTOMERS`, or `SPECIFIC_CUSTOMERS` (at least one customer). Anyone else is refused.                                                                                                                                                                                                |
| Status               | `DRAFT`, `ACTIVE`, `INACTIVE`, `ARCHIVED`. Only `ACTIVE` coupons work. `ARCHIVED` is final.                                                                                                                                                                                              |
| Public               | `isPublic` lists the coupon to customers; a non-public coupon works when its code is typed.                                                                                                                                                                                              |

Administrator edit rules:

- A coupon that has **any** redemption keeps its `code` and `discountType` (`COUPON_FIELD_LOCKED`).
- An archived coupon cannot be edited, activated or deactivated (`COUPON_ARCHIVED`).
- An `ACTIVE` coupon cannot be saved or activated with an end date in the past (`COUPON_EXPIRED`).
- Every change moves `updatedAt`. If a coupon is edited between a customer's summary and confirm, the
  order is **not** placed and the customer is told to review it (`COUPON_NOT_APPLICABLE`).

## 3. Eligibility checks, in order

The server stops at the **first** failing rule, which is why the customer sees one clear reason.

| #   | Check                                                                                                                                                                                                                                                                                   | Failure code (HTTP)                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1   | A coupon with that code exists and is not a draft, archived or deleted. Unknown, draft, archived and deleted codes answer the same, so codes cannot be probed.                                                                                                                          | `COUPON_NOT_FOUND` (404)             |
| 2   | Status is `ACTIVE`.                                                                                                                                                                                                                                                                     | `COUPON_INACTIVE` (422)              |
| 3   | `startsAt` has come (a coupon is usable at the exact moment it starts).                                                                                                                                                                                                                 | `COUPON_NOT_STARTED` (422)           |
| 4   | `expiresAt` has not passed.                                                                                                                                                                                                                                                             | `COUPON_EXPIRED` (422)               |
| 5   | Currency matches the store's.                                                                                                                                                                                                                                                           | `COUPON_NOT_APPLICABLE` (422)        |
| 6   | The customer is signed in, is on the coupon's customer list if it has one, and (first-order coupons) has no earlier order.                                                                                                                                                              | `COUPON_CUSTOMER_NOT_ELIGIBLE` (422) |
| 7   | This customer's own uses are below the per-customer limit (said first: it is the more useful answer). A limit of 1 answers `COUPON_ALREADY_USED`; a larger limit answers `COUPON_CUSTOMER_USAGE_LIMIT_REACHED`. Only reserved and redeemed uses count; released and lapsed ones do not. | 409                                  |
| 8   | The coupon's total limit has uses left.                                                                                                                                                                                                                                                 | `COUPON_USAGE_LIMIT_REACHED` (409)   |
| 9   | The cart can be priced: it is not empty, every line is buyable at today's price and holds no item that takes no coupons.                                                                                                                                                                | `COUPON_NOT_APPLICABLE` (422)        |
| 10  | The cart's merchandise subtotal reaches `minimumOrderAmount` (exactly the minimum is accepted).                                                                                                                                                                                         | `COUPON_MINIMUM_ORDER_NOT_MET` (422) |
| 11  | At least one cart line is covered by the product or category scope.                                                                                                                                                                                                                     | `COUPON_PRODUCT_NOT_ELIGIBLE` (422)  |
| 12  | The coupon would take something off (with an address known).                                                                                                                                                                                                                            | `COUPON_NOT_APPLICABLE` (422)        |

Checks 7 and 8 read the current count and **do not lock anything**: a preview never reserves a use.
The hard limit is enforced again, atomically, when the order is placed (section 6).

## 4. Discount calculation

All figures are in poisha internally and shown in taka. "Eligible subtotal" is the sum of the cart
lines the coupon covers; "shipping charge" is the delivery charge the order would pay without the
coupon.

| Type            | Discount off the items                                                                                                                       | Discount off delivery                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `PERCENTAGE`    | `eligible × value / 100`, halves rounded **up** to the poisha; then capped by `maximumDiscountAmount`; never more than the eligible subtotal | none                                              |
| `FIXED_AMOUNT`  | `value`, never more than the eligible subtotal                                                                                               | none                                              |
| `FREE_SHIPPING` | none                                                                                                                                         | the whole shipping charge, if any line is covered |

Payable amount = merchandise subtotal − item discount + shipping charge after discount (+ payment
fee, which is 0 for cash on delivery). The store charges no tax. Nothing can go below zero.

### Worked examples

Cart: 2 × tk 100.00 (pen) and 1 × tk 250.50 (book); subtotal **450.50**; delivery **60.00**.

1. **Percentage, 10%.** `450.50 × 10% = 45.05`. Payable `450.50 − 45.05 + 60.00 = 465.45`.
2. **Percentage, 50% capped at tk 100.** `450.50 × 50% = 225.25`, capped to **100.00**. Payable
   `450.50 − 100.00 + 60.00 = 410.50`.
3. **Fixed amount, tk 10.** Discount **10.00**. Payable `450.50 − 10.00 + 60.00 = 500.50`.
4. **Fixed amount larger than the cart, tk 1000.** Capped to the eligible subtotal **450.50**.
   Payable `0.00 + 60.00 = 60.00`.
5. **Free shipping.** Item discount 0, delivery discount 60.00, delivery charge after discount 0.00.
   Payable **450.50**.
6. **Product-specific, 10% on the pens only.** Eligible subtotal 200.00 → discount **20.00**; the
   book gets nothing. Payable `450.50 − 20.00 + 60.00 = 490.50`.
7. **Minimum order.** Coupon minimum tk 300 and a cart of tk 250: refused with
   `COUPON_MINIMUM_ORDER_NOT_MET` ("Add tk 50.00 more to reach the tk 300.00 minimum"). A cart of
   exactly tk 300.00 is accepted.
8. **Rounding.** 15% of tk 33.33: `33.33 × 15 / 100 = 4.9995` → **5.00** (poisha rounded up on
   halves, down below).

### Spreading the discount over lines

The item discount is shared across the **eligible** lines in proportion to their subtotals. Leftover
poisha go to the largest remainders (earlier lines first), so the line amounts **always add up to
the discount exactly** and no line goes below zero. Example: tk 0.01 discount over two equal lines
gives the first line tk 0.01 and the second tk 0.00.

Example (rule 1): pens `200.00 × 45.05 / 450.50 = 20.00`, book `250.50 × 45.05 / 450.50 = 25.05`.
These line amounts are stored on the order and in the redemption.

## 5. Where the coupon is checked

| Moment                          | Effect                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Validate / apply / read applied | Preview only. Apply also saves the code with the cart. Nothing is reserved.                                                                                                                |
| Checkout summary                | Checks the coupon again (the saved code, or the `CouponCode` sent). A failure refuses the summary with the coupon's code.                                                                  |
| Checkout confirm                | Checks it again, then reserves the use in the same transaction as the order (section 6).                                                                                                   |
| Cart or address change          | The client asks `GET /storefront/checkout/coupon`; the server re-prices with current data. A coupon that no longer works stays applied but earns nothing and is reported in `CouponError`. |

## 6. Reservation, snapshot and idempotency at checkout

When an order is placed with a coupon, **in one database transaction** the server:

1. Saves the order with the coupon **snapshot** (`orders.coupon`) and the discounted totals.
2. Verifies the coupon is still `ACTIVE`, not expired and **not edited since checkout read it**.
3. For a first-order coupon, verifies this is the customer's only order.
4. Inserts a `RESERVED` redemption. The database trigger takes the coupon's row lock, counts the
   active uses and refuses the insert if a limit is reached.
5. Stores the per-line discounts.

If any step fails, nothing is placed: no order, no stock taken, no use taken.

- **Concurrent redemption.** Redemptions of one coupon queue on the coupon's row. With one use left
  and many customers ordering at once, exactly one order succeeds and the rest get
  `COUPON_USAGE_LIMIT_REACHED`.
- **Per-customer concurrency.** One customer sending many orders at once cannot pass their own limit.
- **Duplicate prevention.** The database allows one redemption per `(coupon, order)`, one active
  coupon per order and one redemption per `(customer, Idempotency-Key)`.
- **Retry safety.** `POST /checkout/confirm` with the same `Idempotency-Key` and body, sent twice in
  a row or at the same moment, places **one** order and takes **one** use.
- **Historical snapshot.** Editing, deactivating, archiving or deleting a coupon later changes
  nothing on an existing order or redemption: the order keeps its code, type, value, discount and
  per-line amounts.

## 7. Customer messages

The `Message` and `ErrorList` texts are written for the customer (see
[`storefront-mobile-api.md`](storefront-mobile-api.md), section 10). Examples: "The order is below
this coupon’s minimum — Add tk 50.00 more to reach the tk 300.00 minimum"; "This coupon is not
available to you — This coupon is for other customers".

## 8. Out of scope (not implemented)

Stacking several coupons on one order, buy-X-get-Y, automatic discounts without a code, coupons for
guests, and coupon-specific tax rules (the store charges no tax) do not exist and are not planned
by this system.
