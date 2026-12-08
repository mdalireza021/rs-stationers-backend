# Customer app: order status changes

> **Status: built in the backend, not yet live.** Build against this; we will confirm when it is
> deployed.

Base URL `https://rs-stationers-api.vercel.app/api/v1`. Headers: `deviceId`, `Token`.
Envelope: `{ Data, Message, ErrorList }`. Dates are ISO 8601 UTC.

## Statuses

`OrderPlaced` → `Confirmed` → `Processing` → `Delivering` → `Delivered`, or `Cancelled`.

| `Status`      | `StatusName` |
| ------------- | ------------ |
| `OrderPlaced` | Order Placed |
| `Confirmed`   | Confirmed    |
| `Processing`  | Processing   |
| `Delivering`  | Delivering   |
| `Delivered`   | Delivered    |
| `Cancelled`   | Cancelled    |

## `GET /order/history?PageNumber=1&PageSize=20`

New in each `Orders[]` item: `Status`, `StatusName`, `PaymentMethod`, `PaymentMethodName`.

```json
{
  "OrderId": 12,
  "CustomOrderNumber": "RS-000012",
  "CreatedOn": "2026-12-08T04:10:00.000Z",
  "Status": "Processing",
  "StatusName": "Processing",
  "PaymentMethod": "Payments.CashOnDelivery",
  "PaymentMethodName": "Cash on delivery",
  "OrderStatus": "Processing",
  "PaymentStatus": "Pending",
  "ShippingStatus": "NotYetShipped",
  "ItemCount": 3,
  "OrderTotal": 2960,
  "FormattedOrderTotal": "tk 2,960.00",
  "IsCancellable": false
}
```

## `GET /order/{orderId}`

New: `Status`, `StatusName`, `StatusHistory`. `PaymentMethod` and `PaymentMethodName` are already
returned. All other fields are unchanged. The new fields, inside `Data`:

```json
{
  "Status": "Processing",
  "StatusName": "Processing",
  "PaymentMethodName": "Cash on delivery",
  "StatusHistory": [
    {
      "Status": "OrderPlaced",
      "StatusName": "Order Placed",
      "Date": "2026-12-08T04:10:00.000Z",
      "IsCompleted": true
    },
    {
      "Status": "Confirmed",
      "StatusName": "Confirmed",
      "Date": "2026-12-08T05:00:00.000Z",
      "IsCompleted": true
    },
    {
      "Status": "Processing",
      "StatusName": "Processing",
      "Date": "2026-12-08T07:30:00.000Z",
      "IsCompleted": true
    },
    {
      "Status": "Delivering",
      "StatusName": "Delivering",
      "Date": null,
      "IsCompleted": false
    },
    {
      "Status": "Delivered",
      "StatusName": "Delivered",
      "Date": null,
      "IsCompleted": false
    }
  ]
}
```

- An active order always lists all five steps, in order.
- A cancelled order lists only the steps it reached, then `Cancelled` with its date.
- Orders placed before this change may have `Date: null` on a completed step. Use `IsCompleted`
  to draw progress, not the date.

## Cancel: `POST /order/{orderId}/cancel`

Allowed only at `OrderPlaced`. Show the button when `IsCancellable` is true. Otherwise the API
returns 409. The response is the order details, including the new fields.

## App checklist

1. Show `StatusName` in history and details.
2. Draw the timeline from `StatusHistory`.
3. Show `PaymentMethodName`.
4. `OrderStatus` can now also be `Confirmed`: make sure parsing does not fail on it. Prefer `Status`.
