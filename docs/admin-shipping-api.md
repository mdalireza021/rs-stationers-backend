# Admin app: district-based shipping

For the admin app team. It covers every shipping endpoint, the screens needed and the old screens to
remove. The examples are responses from this code, run on a scratch database.

> **Not live yet.** It goes live with a backend deployment that must be released together with the
> new app version (see [deployment.md](deployment.md#releasing-district-based-shipping)).

## 1. What changes for the app

**Breaking:** the charge-by-area screens stop working once the backend is deployed.

- Every `/admin/shipping/rates` route is **removed**, including `PUT /admin/shipping/rates/districts`.
- A shipping method now has **one charge**. There are no district, area or default rates.
- A district belongs to **at most one** method. Nobody picks a method at checkout.
- Creating a method now **requires `charge`**.
- `DELETE` on a method now **archives** it, and is refused while it has districts.
- Method objects have new fields: `charge`, `priceVersion`, `districtCount`, `archived`,
  `archivedAt`.
- Editing an order with "recalculate shipping" takes the method of the new address's district, so the
  order's method name can change.

Screens to remove: rate list, add or edit rate, area rates, default rate, "set one charge for many
districts".

## 2. Basics

Base URL `https://rs-stationers-api.vercel.app/api/v1`.
Headers: `deviceId`, `Token` (an administrator with `ManageShipping`).

Success envelope: `{ success, message, data, timestamp }`. Errors:

```json
{
  "success": false,
  "message": "The shipping charge has changed",
  "statusCode": 409,
  "timestamp": "2026-12-10T04:22:06.106Z",
  "path": "/api/v1/admin/shipping/methods/1/charge",
  "code": "SHIPPING_PRICE_CHANGED",
  "errors": ["The charge was changed meanwhile; it is at version 2"]
}
```

Every route can also answer 400 (invalid input, `errors` lists each problem), 401 (sign in again) and
403 (no permission). Every change is recorded in the activity log.

| Method   | Path (under `/admin/shipping`) | Use                                                          |
| -------- | ------------------------------ | ------------------------------------------------------------ |
| `GET`    | `/methods`                     | List methods (`?includeArchived=true` for archived ones too) |
| `GET`    | `/methods/{id}`                | One method with its district ids                             |
| `POST`   | `/methods`                     | Create                                                       |
| `PUT`    | `/methods/{id}`                | Edit name, description, order, active                        |
| `PATCH`  | `/methods/{id}/status`         | Activate or deactivate                                       |
| `PUT`    | `/methods/{id}/charge`         | Change the charge                                            |
| `GET`    | `/methods/{id}/price-history`  | Past charges                                                 |
| `DELETE` | `/methods/{id}`                | Archive                                                      |
| `PUT`    | `/methods/{id}/districts`      | Assign or move districts                                     |
| `GET`    | `/districts`                   | All districts with their method                              |
| `DELETE` | `/districts/{districtId}`      | Remove a district's method                                   |

## 3. The method object

```json
{
  "shippingMethodId": 1,
  "name": "Inside Dhaka",
  "description": null,
  "displayOrder": 0,
  "active": true,
  "charge": 90,
  "priceVersion": 2,
  "districtCount": 1,
  "archived": false,
  "archivedAt": null,
  "createdAt": "2026-12-10T04:22:02.903Z",
  "districtIds": [14]
}
```

| Field          | Notes                                                          |
| -------------- | -------------------------------------------------------------- |
| `charge`       | Taka, 0 to 1,000,000, at most 2 decimals. 0 delivers free      |
| `priceVersion` | Goes up by 1 each time the charge changes                      |
| `active`       | While `false`, customers in its districts **cannot check out** |
| `archived`     | Permanent. An archived method cannot be edited or reactivated  |
| `districtIds`  | On single-method responses, not in the list                    |

`GET /methods` returns an array of these in `data` (without `districtIds`), in `displayOrder`, then
name. `GET /methods/{id}` returns one; 404 when unknown.

## 4. Create, edit, status

### POST /methods → 201

```json
{ "name": "Express", "description": "Same day", "charge": 200 }
```

| Field          | Required | Rules                                                                           |
| -------------- | -------- | ------------------------------------------------------------------------------- |
| `name`         | yes      | Up to 200 characters, unique among methods that are not archived (case ignored) |
| `charge`       | yes      | As above                                                                        |
| `description`  | no       | Up to 1,000 characters; shown to customers                                      |
| `displayOrder` | no       | Default 0                                                                       |
| `active`       | no       | Default `true`                                                                  |

The response is the method, `message: "Shipping method created"`. A new method delivers nowhere until
districts are assigned. Duplicate name: 409 `SHIPPING_METHOD_NAME_IN_USE`.

### PUT /methods/{id}

```json
{
  "name": "Express",
  "description": "Next day",
  "displayOrder": 3,
  "active": true
}
```

Replaces the whole set. **A field left out takes its default**, so leaving out `active` activates
the method: always send all four. `charge` is not accepted here (400). Errors: 404, 409
`SHIPPING_METHOD_NAME_IN_USE` or `SHIPPING_METHOD_ARCHIVED`.

### PATCH /methods/{id}/status

```json
{ "active": false }
```

Returns the method. Errors: 404, 409 `SHIPPING_METHOD_ARCHIVED`. Before deactivating, warn how many
districts (`districtCount`) will be unable to check out.

## 5. Charge and price history

### PUT /methods/{id}/charge

```json
{ "charge": 90, "expectedPriceVersion": 1 }
```

`expectedPriceVersion` is optional; send the version the screen shows. If another administrator
changed the charge meanwhile, nothing is saved (409 `SHIPPING_PRICE_CHANGED`): reload and ask again.
Sending the current charge changes nothing. Placed orders keep their charge; customers in checkout
are asked to confirm the new one.

Errors: 400 (negative or more than 2 decimals), 404, 409.

### GET /methods/{id}/price-history

Newest first.

```json
{
  "success": true,
  "message": "Price history",
  "data": [
    {
      "priceVersion": 2,
      "previousCharge": 80,
      "charge": 90,
      "changedByCustomerId": 2,
      "createdAt": "2026-12-10T04:22:06.093Z"
    },
    {
      "priceVersion": 1,
      "previousCharge": null,
      "charge": 80,
      "changedByCustomerId": null,
      "createdAt": "2026-12-10T04:22:02.903Z"
    }
  ],
  "timestamp": "2026-12-10T04:22:06.161Z"
}
```

`changedByCustomerId` is the administrator, or `null` for setup data.

## 6. Districts

### GET /districts

All districts, including unpublished ones, not paged. Filters: `shippingMethodId=3`, or
`unmapped=true` for districts without a method.

```json
{
  "success": true,
  "message": "Districts",
  "data": [
    {
      "districtId": 19,
      "name": "Gazipur",
      "published": true,
      "shippingMethodId": 3,
      "shippingMethodName": "Express",
      "charge": 200
    }
  ],
  "timestamp": "2026-12-10T04:22:06.224Z"
}
```

The method fields are `null` for an unmapped district.

### PUT /methods/{id}/districts

```json
{ "districtIds": [19, 20] }
```

**Adds** these districts to the method; one that is on another method **moves** here. The method's
other districts stay, so this does not replace the list. 1 to 500 ids, no repeats. Safe to repeat.
Returns the method with `districtIds`.

Errors: 400 for an unknown district (`There is no district with id 999`; nothing is saved), 404, 409
`SHIPPING_METHOD_ARCHIVED`.

Show a confirmation when a selected district already has another method.

### DELETE /districts/{districtId}

Removes the district's method; `data` is `null`. Customers there cannot check out until it has one.
404 when it had none.

## 7. Archive

### DELETE /methods/{id}

For good. `data` is `null`, `message: "Shipping method archived"`. Orders and price history are kept.

```json
{
  "success": false,
  "message": "The shipping method still has districts",
  "statusCode": 409,
  "code": "SHIPPING_METHOD_IN_USE",
  "errors": ["Remove its 1 district(s) before archiving Inside Dhaka"]
}
```

Move the districts (assign them to another method) or remove them first.

## 8. Error codes

| `code`                        | HTTP | Meaning                           |
| ----------------------------- | ---- | --------------------------------- |
| `SHIPPING_METHOD_IN_USE`      | 409  | Archive refused: it has districts |
| `SHIPPING_METHOD_ARCHIVED`    | 409  | An archived method cannot change  |
| `SHIPPING_METHOD_NAME_IN_USE` | 409  | Another method has the name       |
| `SHIPPING_PRICE_CHANGED`      | 409  | `expectedPriceVersion` is old     |

Also changed: deleting a **district** in the directory is refused while it has a shipping method.

## 9. Screens

1. **Methods:** list with name, charge, district count and active switch; "show archived".
2. **Method form:** name, description, display order, active; charge only when creating.
3. **Change charge:** current charge and version, new charge, save with `expectedPriceVersion`.
4. **Price history** of a method.
5. **Districts:** all districts with their method and charge, an "unmapped" filter, multi-select and
   "assign to method", and "remove".
6. **Home warning (suggested):** when `GET /districts?unmapped=true` returns published districts,
   say that customers there cannot order.

## 10. First setup after release

`Inside Dhaka` (tk 80) and `Outside Dhaka` (tk 150) are created with the release and cover every
district. Methods that existed before stay, with charge 0 and no districts: check them and archive
the ones not needed.

Full field lists: [admin-api/shipping.md](admin-api/shipping.md).
