# App team: delivery charge by district and area

> **Status:** `PUT /admin/shipping/rates/districts` is **built in the backend, not yet live**. Build
> against this; we will confirm when it is deployed. The other endpoints here existed before this
> change.

Base URL `https://rs-stationers-api.vercel.app/api/v1`.
Headers (admin): `deviceId`, `Token` (administrator with `ManageShipping`; listing districts and areas
also needs `ManageDirectory`).
Admin envelope: `{ success, message, data, timestamp }`.

## How the charge is chosen

For each active shipping method, the first rate that exists wins:

1. the rate of the customer's **area** (`cityId` in the admin API, `AreaId` in the storefront)
2. the rate of the **district**
3. the method's **default** rate
4. none: the method is not offered for that address

## New: set one charge for many districts

`PUT /admin/shipping/rates/districts`

```json
{
  "shippingMethodId": 1,
  "districtIds": [10, 11, 12],
  "rate": 150,
  "removeAreaRates": false
}
```

| Field              | Required | Rules                                                         |
| ------------------ | -------- | ------------------------------------------------------------- |
| `shippingMethodId` | yes      | an existing shipping method                                   |
| `districtIds`      | yes      | 1 to 500 published districts, no repeats                      |
| `rate`             | yes      | Taka, 0 to 1,000,000, at most 2 decimals                      |
| `removeAreaRates`  | no       | default `false`; `true` deletes area rates in those districts |

Success (200):

```json
{
  "success": true,
  "message": "District rates saved",
  "data": {
    "rates": [
      {
        "shippingRateId": 5,
        "shippingMethodId": 1,
        "districtId": 10,
        "cityId": null,
        "rate": 150,
        "createdAt": "2026-12-08T10:00:00.000Z"
      }
    ],
    "removedAreaRates": 0
  },
  "timestamp": "2026-12-08T10:00:00.000Z"
}
```

`rates` has one entry per district sent (the example shows one).

- The same call creates a charge and changes it later; no rate id is needed.
- Districts not sent and the default rate stay as they are.
- With `removeAreaRates: false`, an area that has its own rate keeps charging it.
- Repeating the request is safe.

| Status | Meaning                                                                          |
| ------ | -------------------------------------------------------------------------------- |
| 400    | Bad body, unknown method or unpublished district. `errors` lists them; no change |
| 401    | `Token` missing, invalid or expired                                              |
| 403    | No `ManageShipping` permission                                                   |

## Other endpoints the screen needs

| Endpoint                                             | Use                                           |
| ---------------------------------------------------- | --------------------------------------------- |
| `GET /admin/shipping/methods`                        | List methods                                  |
| `POST /admin/shipping/methods`                       | Create one: `{ "name": "Home delivery" }`     |
| `GET /admin/directory/districts?pageSize=100`        | List districts (use the published ones)       |
| `GET /admin/directory/districts/{districtId}/cities` | List a district's areas                       |
| `GET /admin/shipping/rates?shippingMethodId=1`       | Current charges (paged, `pageSize` up to 100) |
| `POST /admin/shipping/rates`                         | Add an area rate or the default rate          |
| `PUT /admin/shipping/rates/{shippingRateId}`         | Change one rate                               |
| `DELETE /admin/shipping/rates/{shippingRateId}`      | Remove one rate                               |

Body of `POST` and `PUT` for a single rate:

```json
{ "shippingMethodId": 1, "districtId": 14, "cityId": 6, "rate": 60 }
```

For the default rate send `districtId: null` and `cityId: null`. A second `POST` for the same method
and place answers 409.

Full field lists: [admin-api/shipping.md](admin-api/shipping.md).

## Example: Dhaka 80 tk, Bogura 150 tk

The ids are examples; take real ones from the district list.

1. `PUT /admin/shipping/rates/districts` with `{ "shippingMethodId": 1, "districtIds": [14], "rate": 80 }`
2. The same with `{ "shippingMethodId": 1, "districtIds": [10], "rate": 150 }`
3. Optional, for every other district: `POST /admin/shipping/rates` with
   `{ "shippingMethodId": 1, "districtId": null, "cityId": null, "rate": 150 }`

## Suggested admin screen

1. Pick a shipping method.
2. Show districts with their current charge, with multi-select and "select all".
3. Enter one charge, with a switch "Also replace area charges" (`removeAreaRates`).
4. Save, then reload the rate list.

## Storefront app

The shipping estimate (`GET /shoppingcart/estimateshipping`) is **removed**. Show the charge from
`POST /checkout/summary`: send the delivery address and `PaymentMethod`, and read `Data.Shipping`
(0 when the order ships free; shipping discounts are already taken off) and `Data.IsFreeShipping`.

`ShippingMethodId` is now optional in checkout. Left out, the first active method (by display order)
that delivers to the address is used. When none delivers, checkout answers 400.
