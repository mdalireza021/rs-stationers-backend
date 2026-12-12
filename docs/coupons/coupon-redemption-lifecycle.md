# Coupon redemption lifecycle

A **redemption** is one coupon on one order. It is the record that a use was taken, and it is what the
usage limits count. This document follows a redemption from checkout to its end.

Code: `src/modules/coupon/coupon-redemption.service.ts`, `src/modules/order/order-processing.service.ts`,
the trigger in `drizzle/0018_coupon_rules.sql` and the table in `src/database/schema/coupon.ts`.

## 1. States

| State      | Counts against the limits? | Set by                                        | Final? |
| ---------- | -------------------------- | --------------------------------------------- | ------ |
| `RESERVED` | **Yes**                    | Placing the order with a coupon               | No     |
| `REDEEMED` | **Yes**                    | The order's payment becomes `Paid`            | Yes    |
| `RELEASED` | No                         | The order is cancelled (or returned)          | Yes    |
| `EXPIRED`  | No                         | A reservation with a deadline that has passed | Yes    |

```text
                        order placed with coupon
                                  │
                                  ▼
                            ┌──────────┐   payment becomes Paid        ┌──────────┐
                            │ RESERVED │ ─────────────────────────────▶│ REDEEMED │
                            └──────────┘   (delivered on COD, or       └──────────┘
                              │      │      marked paid by an admin)
        order cancelled / returned │      │ deadline passed (only when the
                              ▼      ▼      reservation has an expires_at)
                       ┌──────────┐  ┌─────────┐
                       │ RELEASED │  │ EXPIRED │
                       └──────────┘  └─────────┘
```

The database allows **only forward moves, and only out of `RESERVED`**. `REDEEMED`, `RELEASED` and
`EXPIRED` never change again. A redemption can never move to another coupon, customer or order.

## 2. Creating the reservation

Happens inside `POST /checkout/confirm`, in the **same database transaction** as the order, the stock
movement and the clearing of the cart lines.

1. Checkout prices the cart and the coupon again from the database.
2. The order is saved with the discounted totals and the coupon **snapshot** (`orders.coupon`).
3. The coupon row is locked and re-read. The order is refused if the coupon is no longer `ACTIVE`
   (`COUPON_INACTIVE`), has passed its end (`COUPON_EXPIRED`), or was edited since checkout read it
   (`COUPON_NOT_APPLICABLE`).
4. First-order coupons: the customer is locked and must have no other order.
5. A `RESERVED` redemption is inserted with `idempotency_key` = the request's `Idempotency-Key`, the
   code and type snapshots, the item and delivery discounts and `reserved_at`. The trigger counts the
   active uses under the coupon lock and refuses the insert if the total or the customer's limit is
   reached (`COUPON_USAGE_LIMIT_REACHED`, `COUPON_CUSTOMER_USAGE_LIMIT_REACHED`, `COUPON_ALREADY_USED`).
6. One `coupon_redemption_items` row per discounted line records its share.
7. The coupon code is removed from the customer's cart.

If any step throws, the whole transaction rolls back: **no order, no reservation, no stock taken**.
The customer receives the coupon's error and can fix the cart.

`expires_at` is **null** on a reservation made by checkout: an order that holds the use keeps it until
the order is paid or cancelled. (The column, the trigger and the purge job support a deadline, but
the current checkout does not set one.)

## 3. Redeeming

When an order's payment status changes to `Paid`, in the same transaction as the status change:

- Cash on delivery: the administrator marks the order delivered (`POST /admin/orders/{id}/deliver`);
  payment becomes `Paid`.
- Any order: the administrator marks it paid (`POST /admin/orders/{id}/markpaid`).

The redemption moves `RESERVED → REDEEMED` and `redeemed_at` is set (a check constraint ties
`redeemed_at` to `REDEEMED`). Repeating the step is refused by the order state machine (`409`) and
changes nothing: a redemption is redeemed once.

## 4. Releasing

When an order becomes `Cancelled`, in the same transaction:

- A customer or administrator cancels it (`cancel`).
- The administrator marks it returned or refused (`return`).

The redemption moves `RESERVED → RELEASED`. The use is **given back at once**: the limits no longer
count it, so the same customer can use the coupon on their next order and another customer can take
the freed use. The released redemption stays in history. Cancelling an already settled order is
refused and changes nothing.

## 5. Expiration

A reservation can carry a deadline (`expires_at`):

- While the deadline is in the future it counts. Once it has passed it **stops counting at once**
  (the limit check ignores it), even before anyone marks it.
- The trigger refuses to redeem a reservation after its deadline, or to extend one.
- The scheduled purge job `GET /api/v1/internal/jobs/purge-expired` (daily 03:00 UTC, Vercel Cron,
  `Authorization: Bearer <CRON_SECRET>`) marks such rows `EXPIRED` and reports them as
  `couponReservations`. A late run harms nobody because the lapsed rows already stopped counting.
  (The separate `expire-reservations` job releases **stock** reservations, not coupon uses.)

Reservations without a deadline (all those made by checkout) never expire by time; they end by being
paid or cancelled.

## 6. Concurrency and duplicate protection

| Risk                                                   | Protection                                                                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Many customers take the last use at once               | The trigger locks the coupon row; redemptions queue, each counts the earlier ones. One wins.                                           |
| One customer passes their per-customer limit by racing | Same lock; the customer's count includes the earlier reservation.                                                                      |
| The same confirm request twice (double tap, retry)     | `Idempotency-Key`: the second request returns the first order. Unique `(customer_id, idempotency_key)` also stops a second redemption. |
| The same coupon twice on one order                     | Unique `(coupon_id, order_id)` and unique active `order_id`.                                                                           |
| A coupon edited while a customer checks out            | `updated_at` is compared at reservation: refused, the customer reviews the order.                                                      |
| Two first orders from one new customer                 | The customer row is locked while the first-order rule is checked.                                                                      |
| A transaction isolation that cannot see the count      | Reserving under `REPEATABLE READ` is refused by the trigger.                                                                           |

## 7. What administrators see

- `GET /admin/coupons/{id}/redemptions` lists redemptions with their `status`, the amounts and the
  discounted lines.
- `GET /admin/coupons/{id}/statistics` counts `reserved`, `redeemed`, `released`, `expired`;
  `usageCount` is `reserved + redeemed`, `remainingUses` is `totalUsageLimit - usageCount`.
- The coupon list's `usageCount` is the same number.

## 8. Historical order snapshot

An order stores the coupon as it was in `orders.coupon` and in `coupon_redemptions`
(`coupon_code_snapshot`, `discount_type_snapshot`, the amounts) and `coupon_redemption_items`. The
coupon's later edits, deactivation, archive or soft delete **do not change** any placed order, its
total or its history. Foreign keys from redemptions are `RESTRICT`, so a coupon with history cannot
be erased.

## 9. Not applicable

There is **no online payment gateway and no payment webhook**. Payment is cash on delivery or marked
paid by an administrator, so "redeem on payment" is the order's `Paid` status above, and there is
no webhook to make idempotent. Idempotency applies to checkout confirmation (`Idempotency-Key`) and
to the one-way redemption states, as described above.
