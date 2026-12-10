# Admin API: inventory and reservations

_For the admin app team. Live since 2026-12-10._

Base path `/api/v1/admin/catalog`. Same headers, envelope and permission (`ManageCatalog`) as the
[variant routes](admin-catalog-variants-api.md). `variantId` is the variant's numeric id.

## Quantities

- `onHandQty`: physically in the store. Never negative.
- `reservedQty`: held for checkouts and orders.
- `safetyStockQty`: kept back, never sold.
- `availableQty` = on hand − reserved − safety stock. Negative when backordered.
- `status`: `IN_STOCK`, `LOW_STOCK` (available at or below `lowStockThreshold`), `BACKORDER` (none
  available but may still be ordered), `OUT_OF_STOCK`.

A variant never adjusted has all zeros.

## Routes

| Method and path                             | Body or query                                               |
| ------------------------------------------- | ----------------------------------------------------------- |
| `GET /inventory`                            | see below                                                   |
| `GET /inventory/low-stock`                  | `pageNumber`, `pageSize`, `search`, `brandId`, `categoryId` |
| `GET /inventory/:variantId`                 |                                                             |
| `POST /inventory/adjustments`               | see below                                                   |
| `PUT /inventory/:variantId/settings`        | see below                                                   |
| `GET /inventory/:variantId/movements`       | `pageNumber`, `pageSize`; newest first                      |
| `GET /reservations`                         | `pageNumber`, `pageSize`, `status`                          |
| `GET /reservations/:reservationId`          |                                                             |
| `POST /reservations/:reservationId/release` | none                                                        |

Paged lists return `{ items, totalCount }`.

`GET /inventory` takes `pageNumber`, `pageSize`, `search` (SKU), `status`, `brandId`, `categoryId`
(subcategories included), `sortBy` (`sku` default, `productName`, `availableQty`) and `sortOrder`.
The [low-stock report](admin-catalog-api.md#low-stock-report) lists what needs restocking.

## Adjusting stock

```json
{
  "requestId": "3f1c8c0e-5b0a-4f53-9a57-2d1f9d7b6a11",
  "items": [
    {
      "variantId": 12,
      "type": "RECEIPT",
      "quantity": 25,
      "note": "Invoice 881"
    }
  ]
}
```

| `type`       | `quantity`                          |
| ------------ | ----------------------------------- |
| `RECEIPT`    | Above zero: new stock arrived       |
| `RETURN`     | Above zero: goods came back         |
| `ADJUSTMENT` | Plus or minus, not zero: correction |
| `COUNT`      | What is on the shelf now            |

Up to 200 items, saved all or none. **Generate `requestId` (a UUID) when the form opens and send it
with every retry**, so a double tap adds nothing twice. The response lists the new stock.

## Settings

`{ "safetyStockQty": 2, "lowStockThreshold": 5, "allowBackorder": true, "backorderLimit": 10 }`

All are replaced; omitted ones become `0`, none, `false` and no limit.

## Movements

Each change has `type` (the four above, `SAFETY_STOCK`, `RESERVE`, `RELEASE`, `EXPIRE`, `FULFILL`),
the change and balance of on hand, reserved and safety stock, `reservationId`, `orderId`,
`actorCustomerId` (`null` for the system), `note` and `createdAt`. History cannot be edited.

## Reservations

`PENDING` (has `expiresAt`, 15 minutes by default) → `CONFIRMED` (order placed) → `CONSUMED`
(dispatched). The first two can become `RELEASED`; `PENDING` can become `EXPIRED`.

The app can read them and release one that is stuck. Releasing again changes nothing; a dispatched
one cannot be released.

## Error codes

| Status | `code`                                       |                                         |
| ------ | -------------------------------------------- | --------------------------------------- |
| 400    | `STOCK_INVALID`, or no `code`                | See `errors`                            |
| 404    | `VARIANT_NOT_FOUND`, `RESERVATION_NOT_FOUND` |                                         |
| 409    | `INSUFFICIENT_STOCK`                         | The change would put on hand below zero |
| 409    | `REQUEST_ID_CONFLICT`                        | That `requestId` saved something else   |
| 409    | `RESERVATION_CLOSED`                         | Already dispatched                      |

## Orders and stock

A placed order holds the stock of its variants (a `CONFIRMED` reservation). Shipping the order takes
it off the shelf, cancelling releases it and a returned parcel puts it back. Such a reservation cannot
be released here (400): cancel or edit the order instead. Shipping an order whose backordered units
have not arrived answers 409; receive them first.
