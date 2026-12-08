# Admin app: order status changes

> **Status: built in the backend, not yet live.** Build against this; we will confirm when it is
> deployed.

Base URL `https://rs-stationers-api.vercel.app/api/v1`.
Headers: `deviceId`, `Token` (administrator with `ManageOrders`).
Envelope: `{ success, message, data, timestamp }`. Dates are ISO 8601 UTC.

## Flow

| Step shown   | `orderStatus`                         | `shippingStatus` | Move here with                               | Date field           |
| ------------ | ------------------------------------- | ---------------- | -------------------------------------------- | -------------------- |
| Order Placed | `Pending`                             | `NotYetShipped`  | checkout                                     | `createdAt`          |
| Confirmed    | `Confirmed` (new value)               | `NotYetShipped`  | `POST /admin/orders/{orderId}/confirm` (new) | `confirmedAt` (new)  |
| Processing   | `Processing`                          | `NotYetShipped`  | `POST …/process`                             | `processingAt` (new) |
| Delivering   | `Processing`                          | `Shipped`        | `POST …/ship`                                | `shippedAt`          |
| Delivered    | `Processing`, or `Complete` once paid | `Delivered`      | `POST …/deliver`                             | `deliveredAt`        |
| Cancelled    | `Cancelled`                           | any              | `POST …/cancel` or `…/return`                | `cancelledAt`        |

**Breaking change:** steps cannot be skipped. `process` needs a confirmed order and `ship` needs a
processing one. Today both work from `Pending`.

## Buttons to show

| Order is at           | Actions                   |
| --------------------- | ------------------------- |
| Order Placed          | confirm, cancel, markpaid |
| Confirmed             | process, cancel, markpaid |
| Processing            | ship, cancel, markpaid    |
| Delivering            | deliver, return, markpaid |
| Delivered, unpaid     | markpaid                  |
| Complete or Cancelled | none                      |

Hide `markpaid` once paid; a paid order cannot be cancelled or returned. Notes can always be added.
Editing items and addresses follows `data.editable` (true up to Processing while unpaid).

## `POST /admin/orders/{orderId}/confirm`

No body. 200 returns the full order with `message: "Order confirmed"`. 404 if there is no such
order. 409 if it is not `Pending`:

```json
{
  "success": false,
  "statusCode": 409,
  "message": "The order cannot be confirmed",
  "errors": ["The order has already been confirmed"],
  "path": "…",
  "timestamp": "…"
}
```

## Other changes

- Order detail (`GET /admin/orders/{orderId}` and action responses): adds `confirmedAt` and
  `processingAt` (null if never recorded).
- Order list and export: filter with `orderStatus=Confirmed`. For Delivering use
  `shippingStatus=Shipped`.
- The orders-by-status report gains a `Confirmed` row.
- Cash on delivery is marked paid automatically on `deliver`.
