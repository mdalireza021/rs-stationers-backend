# Widget Zone Admin API: handover for the Admin Mobile App

_Audience: the Admin Mobile App team (Flutter). Every request and response below was captured from the
implemented API running against PostgreSQL in the integration tests, not written by hand. Timestamps and
ids vary. Last verified against branch `feature/widget-zone-management` on 2026-12-12._

## 1. Feature overview

A **widget zone** is a named, hand-curated list of products that the shop owner controls, for example
"Featured Products", "Trending Products", "Best Sellers", "New Arrivals" or "Special Offers".
Administrators create zones, choose which products they hold and in which order, and switch them on or
off. The same feature also gives customers' apps a read endpoint for the live zones (section 20).

## 2. Concepts

| Term              | Meaning                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zone              | One list. Has a numeric `zoneId`, a `name` and a stable `systemName` (key such as `featured-products`).                                                                                           |
| Product           | A product of the catalog (the same `productId` as `/admin/catalog/products`). Zones hold **references**: editing a product changes it everywhere.                                                 |
| Position          | A product's place in a zone, counting from 0. Always contiguous (0, 1, 2...).                                                                                                                     |
| Active            | The owner's on/off switch. An inactive zone keeps its products and is still fully editable, but customers do not see it.                                                                          |
| Live              | `isLive`: active **and** inside its optional `startsAt`/`endsAt` window right now. This is what customers see.                                                                                    |
| Available product | `isAvailable`: the product's `status` is `ACTIVE`. `DRAFT` or `ARCHIVED` products may be assigned (to prepare a list) but customers never see them. Deleted products are never listed or counted. |

## 3. Supported operations

Create, list, get, update, activate/deactivate, delete and reorder zones; list, assign, remove, replace,
reorder and move the products of a zone; search products to assign. 15 endpoints (section 6).

## 4. Base URL

`{BASE_URL}/api/v1` (replace `{BASE_URL}` with the environment's host). All paths below are relative to it.

## 5. Authentication and authorization

Same as every admin endpoint:

| Header         | Value                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------------- |
| `deviceId`     | Stable id of the app install (1-128 characters: letters, digits, `.`, `_`, `:`, `-`). **Required on every request.** |
| `Token`        | The customer JWT from `POST /customer/login`. The raw token, no `Bearer` prefix.                                     |
| `Content-Type` | `application/json`                                                                                                   |

The account must have the `Administrators` role: it holds the `ManageContent` permission, which guards
**every** widget zone admin route. Roles are read from the database on every call.

| Situation                                               | Result |
| ------------------------------------------------------- | ------ |
| No or invalid `Token`                                   | 401    |
| Signed in without the permission (an ordinary customer) | 403    |

**401 example**: `GET /api/v1/admin/widget-zones` returns **401**

Response:

```json
{
  "success": false,
  "message": "Unauthorized",
  "statusCode": 401,
  "timestamp": "2026-12-12T15:54:00.179Z",
  "path": "/api/v1/admin/widget-zones"
}
```

**403 example**: `GET /api/v1/admin/widget-zones` returns **403**

Response:

```json
{
  "success": false,
  "message": "Forbidden",
  "statusCode": 403,
  "timestamp": "2026-12-12T15:54:00.177Z",
  "path": "/api/v1/admin/widget-zones"
}
```

## 6. Endpoint list

| #   | Method | Path                                                         | Purpose                                 |
| --- | ------ | ------------------------------------------------------------ | --------------------------------------- |
| 1   | POST   | `/admin/widget-zones`                                        | Create a zone                           |
| 2   | GET    | `/admin/widget-zones`                                        | List zones (page, search, filter, sort) |
| 3   | GET    | `/admin/widget-zones/{zoneId}`                               | One zone                                |
| 4   | PATCH  | `/admin/widget-zones/{zoneId}`                               | Update a zone (send only what changes)  |
| 5   | PATCH  | `/admin/widget-zones/{zoneId}/status`                        | Activate / deactivate                   |
| 6   | DELETE | `/admin/widget-zones/{zoneId}`                               | Delete a zone and its list              |
| 7   | PUT    | `/admin/widget-zones/order`                                  | Reorder the zones themselves            |
| 8   | GET    | `/admin/widget-zones/{zoneId}/products`                      | Products of a zone, in order (paged)    |
| 9   | POST   | `/admin/widget-zones/{zoneId}/products`                      | Assign products (appended)              |
| 10  | PUT    | `/admin/widget-zones/{zoneId}/products`                      | Replace the whole list                  |
| 11  | DELETE | `/admin/widget-zones/{zoneId}/products`                      | Remove several products (ids in body)   |
| 12  | DELETE | `/admin/widget-zones/{zoneId}/products/{productId}`          | Remove one product                      |
| 13  | PUT    | `/admin/widget-zones/{zoneId}/products/order`                | Reorder all products                    |
| 14  | PATCH  | `/admin/widget-zones/{zoneId}/products/{productId}/position` | Move one product                        |
| 15  | GET    | `/admin/widget-zones/{zoneId}/product-candidates`            | Search products to assign               |

Product details are not duplicated: use the existing `GET /admin/catalog/products/{productId}`.

## 7. Envelopes

Success: `{ "success": true, "message": "...", "data": ..., "timestamp": "..." }`. Errors:
`{ "success": false, "message", "statusCode", "timestamp", "path", "errors": [..], "code": "..." }`;
branch on `code` when present and show `errors` to the user. Validation errors (400) have no `code`.
401 and 403 have neither `errors` nor `code`.

## 8. Field reference

**Zone** (`data` of 1, 3, 4, 5; items of 2; `zone` in 9-14)

| Field                    | Type                   | Description                                                                                  |
| ------------------------ | ---------------------- | -------------------------------------------------------------------------------------------- |
| `zoneId`                 | integer                | Public id; use it in paths.                                                                  |
| `name`                   | string                 | 1-100 characters, unique ignoring case.                                                      |
| `systemName`             | string                 | Stable key, `^[a-z0-9]+(-[a-z0-9]+)*$`, up to 64 characters, unique. Customers' apps use it. |
| `description`            | string or null         | Up to 1000 characters.                                                                       |
| `isActive`               | boolean                | The on/off switch.                                                                           |
| `isLive`                 | boolean                | Active and inside the window now (read only).                                                |
| `displayOrder`           | integer                | Order of the zones, lowest first (0 to 1,000,000).                                           |
| `startsAt`, `endsAt`     | ISO 8601 string / null | Optional window; `endsAt` must be after `startsAt`. Send any offset; returned in UTC.        |
| `productCount`           | integer                | Products in the zone, deleted ones not counted.                                              |
| `unavailableCount`       | integer                | Of those, how many are not `ACTIVE` (hidden from customers).                                 |
| `createdAt`, `updatedAt` | ISO 8601 string        |                                                                                              |

**Zone product** (items of 8; `products` in 9-14): the fields of an item of `GET /admin/catalog/products`
(`productId`, `name`, `slug`, `status`, `productType`, `brand`, `primaryCategory`, `imageUrl`, `variantCount`,
`minPrice` and `maxPrice` as strings with 2 decimals, `availableQty`, `createdAt`, `updatedAt`) plus:

| Field         | Type            | Description                                                                |
| ------------- | --------------- | -------------------------------------------------------------------------- |
| `position`    | integer         | Place in the zone, from 0 (on page 2 it continues from the previous page). |
| `isAvailable` | boolean         | `status === "ACTIVE"`.                                                     |
| `assignedAt`  | ISO 8601 string | When it was added; kept when the list is replaced or reordered.            |

**Candidate** (items of 15): a product list item plus `assigned` (boolean: the zone already holds it).

**Page** wrapper (2, 8, 15): `{ pageNumber, pageSize, totalCount, totalPages, items }`.

## 9. Pagination, filtering and sorting

All lists take `pageNumber` (from 1, default 1) and `pageSize` (1-100, default 20).

| Endpoint | Query                                                                                                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2        | `search` (part of name or systemName), `isActive` (`true`/`false`), `sortBy` = `displayOrder` (default), `name` or `createdAt`, `sortOrder` = `asc` (default) or `desc`                                                                     |
| 8        | paging only; always in display order                                                                                                                                                                                                        |
| 15       | `search` (name, variant SKU or barcode), `status` (`DRAFT`, `ACTIVE`, `ARCHIVED`), `productType` (`SIMPLE`, `VARIABLE`), `brandId`, `categoryId` (subcategories included), `sortBy` (as `GET /admin/catalog/products`), `sortOrder`, paging |

An unknown value for any of these is a 400.

## 10. Product assignment and ordering behavior

- A zone holds at most **100 products**; the store has at most **50 zones**.
- The same product may be in any number of zones; each zone has its own order.
- **Add (9)** appends in the order sent. It is all or nothing: if any product is unknown or deleted (404),
  already in the zone (409) or the zone would pass 100 (409), nothing changes.
- **Remove (11, 12)** is all or nothing too (404 if any is not in the zone). The remaining products close
  up, so positions stay 0..n-1.
- **Replace (10)** makes the zone hold exactly the list sent, in that order. An empty array empties the
  zone. Products that stay keep their `assignedAt`.
- **Reorder (13)** needs exactly the zone's current products, each once. Otherwise 400
  `WIDGET_ZONE_ORDER_MISMATCH` (the list changed on another device: reload and retry).
- **Move (14)** puts one product at `position` (from 0); the others shift. A position past the end puts it last.
- **Reorder zones (7)** needs every zone id once.
- Every product-changing call returns the zone and its **full product list** after the change.
- Edits to one zone are serialized on the server; two admins editing at once never produce gaps or
  duplicates (the later request sees the earlier one's result).
- A product deleted from the catalog disappears from the zone automatically. A `DRAFT` or `ARCHIVED`
  product stays in the zone, flagged `isAvailable: false`.

## 11. Validation rules

| Field                   | Rule                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                  | Required on create; trimmed; 1-100 characters; unique ignoring case.                                                                                                                                                            |
| `systemName`            | Optional on create: made from the name (`Best Sellers` becomes `best-sellers`; a name without Latin letters gets `zone-<id>`; a taken one gets `-2`, `-3`...). Lower-case letters, digits and single hyphens, up to 64; unique. |
| `description`           | Up to 1000 characters; `null` clears it.                                                                                                                                                                                        |
| `isActive`              | Boolean.                                                                                                                                                                                                                        |
| `displayOrder`          | Integer 0-1,000,000.                                                                                                                                                                                                            |
| `startsAt`, `endsAt`    | ISO 8601 date-time or `null`; `endsAt` after `startsAt` (also checked against the stored value on update).                                                                                                                      |
| `productIds`            | Array of integers 1 to 2,147,483,647, no repeats, 1-100 items (0-100 for replace and reorder).                                                                                                                                  |
| `position`              | Integer 0-100.                                                                                                                                                                                                                  |
| `zoneIds`               | 1-50 integers, no repeats.                                                                                                                                                                                                      |
| Path ids                | Whole numbers from 1 to 2,147,483,647, otherwise 400.                                                                                                                                                                           |
| Unknown JSON properties | 400.                                                                                                                                                                                                                            |

## 12. Error codes

| HTTP      | `code`                                 | When                                                                                                          |
| --------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 400       | _(none)_                               | Validation failed, including a repeated id in `productIds` or `zoneIds`, a bad query value or a malformed id. |
| 400       | `WIDGET_ZONE_INVALID`                  | `endsAt` is not after `startsAt`.                                                                             |
| 400       | `WIDGET_ZONE_ORDER_MISMATCH`           | The ids sent for reordering are not exactly the zone's products (or the store's zones).                       |
| 401 / 403 | _(none)_                               | See section 5.                                                                                                |
| 404       | `WIDGET_ZONE_NOT_FOUND`                | No such zone.                                                                                                 |
| 404       | `WIDGET_ZONE_PRODUCT_NOT_FOUND`        | A product to assign or replace with does not exist or was deleted; `errors` names each.                       |
| 404       | `WIDGET_ZONE_PRODUCT_NOT_ASSIGNED`     | A product to remove or move is not in the zone.                                                               |
| 409       | `WIDGET_ZONE_NAME_IN_USE`              | Another zone has the name.                                                                                    |
| 409       | `WIDGET_ZONE_KEY_IN_USE`               | Another zone has the system name.                                                                             |
| 409       | `WIDGET_ZONE_PRODUCT_ALREADY_ASSIGNED` | Adding a product the zone holds.                                                                              |
| 409       | `WIDGET_ZONE_FULL`                     | The zone would hold more than 100 products.                                                                   |
| 409       | `WIDGET_ZONE_LIMIT`                    | The store already has 50 zones.                                                                               |

## 13. Endpoints in detail

All examples assume the headers of section 5. Ids and timestamps are examples.

### 13.1 Create a zone: `POST /admin/widget-zones`

Body: `name` (required), optional `systemName`, `description`, `isActive` (default `true`),
`displayOrder` (default 0), `startsAt`, `endsAt`. Success is **201**.

**create**: `POST /api/v1/admin/widget-zones` returns **201**

Request body:

```json
{
  "name": "Featured Products",
  "description": "Shown first on the home page",
  "startsAt": "2026-12-20T00:00:00+06:00",
  "endsAt": "2026-12-31T00:00:00+06:00"
}
```

Response:

```json
{
  "success": true,
  "message": "Widget zone created",
  "data": {
    "zoneId": 1,
    "name": "Featured Products",
    "systemName": "featured-products",
    "description": "Shown first on the home page",
    "isActive": true,
    "isLive": false,
    "displayOrder": 0,
    "startsAt": "2026-12-19T18:00:00.000Z",
    "endsAt": "2026-12-30T18:00:00.000Z",
    "productCount": 0,
    "unavailableCount": 0,
    "createdAt": "2026-12-12T15:53:59.921Z",
    "updatedAt": "2026-12-12T15:53:59.921Z"
  },
  "timestamp": "2026-12-12T15:53:59.923Z"
}
```

**Duplicate name**: `POST /api/v1/admin/widget-zones` returns **409**

Request body:

```json
{
  "name": "featured products"
}
```

Response:

```json
{
  "success": false,
  "message": "Another widget zone already has this name",
  "statusCode": 409,
  "timestamp": "2026-12-12T15:53:59.946Z",
  "path": "/api/v1/admin/widget-zones",
  "code": "WIDGET_ZONE_NAME_IN_USE",
  "errors": ["Another widget zone already has this name"]
}
```

**Validation error**: `POST /api/v1/admin/widget-zones` returns **400**

Request body:

```json
{
  "name": "",
  "systemName": "Bad Key"
}
```

Response:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T15:53:59.967Z",
  "path": "/api/v1/admin/widget-zones",
  "errors": [
    "name should not be empty",
    "systemName must be lower-case words joined by single hyphens"
  ]
}
```

### 13.2 List zones: `GET /admin/widget-zones`

**list**: `GET /api/v1/admin/widget-zones?pageSize=20&sortBy=displayOrder` returns **200**

Response:

```json
{
  "success": true,
  "message": "Widget zones",
  "data": {
    "pageNumber": 1,
    "pageSize": 20,
    "totalCount": 1,
    "totalPages": 1,
    "items": [
      {
        "zoneId": 1,
        "name": "Featured Products",
        "systemName": "featured-products",
        "description": "Shown first on the home page",
        "isActive": true,
        "isLive": false,
        "displayOrder": 0,
        "startsAt": "2026-12-19T18:00:00.000Z",
        "endsAt": "2026-12-30T18:00:00.000Z",
        "productCount": 0,
        "unavailableCount": 0,
        "createdAt": "2026-12-12T15:53:59.921Z",
        "updatedAt": "2026-12-12T15:53:59.921Z"
      }
    ]
  },
  "timestamp": "2026-12-12T15:53:59.987Z"
}
```

### 13.3 Get a zone: `GET /admin/widget-zones/{zoneId}`

**get**: `GET /api/v1/admin/widget-zones/1` returns **200**

Response:

```json
{
  "success": true,
  "message": "Widget zone",
  "data": {
    "zoneId": 1,
    "name": "Featured Products",
    "systemName": "featured-products",
    "description": "Shown first on the home page",
    "isActive": true,
    "isLive": false,
    "displayOrder": 0,
    "startsAt": "2026-12-19T18:00:00.000Z",
    "endsAt": "2026-12-30T18:00:00.000Z",
    "productCount": 0,
    "unavailableCount": 0,
    "createdAt": "2026-12-12T15:53:59.921Z",
    "updatedAt": "2026-12-12T15:53:59.921Z"
  },
  "timestamp": "2026-12-12T15:53:59.996Z"
}
```

**Unknown zone**: `GET /api/v1/admin/widget-zones/999` returns **404**

Response:

```json
{
  "success": false,
  "message": "Widget zone not found",
  "statusCode": 404,
  "timestamp": "2026-12-12T15:54:00.003Z",
  "path": "/api/v1/admin/widget-zones/999",
  "code": "WIDGET_ZONE_NOT_FOUND",
  "errors": ["There is no widget zone 999"]
}
```

### 13.4 Update a zone: `PATCH /admin/widget-zones/{zoneId}`

Send only the fields that change; `null` clears `description`, `startsAt` and `endsAt`.

**update**: `PATCH /api/v1/admin/widget-zones/1` returns **200**

Request body:

```json
{
  "description": null,
  "displayOrder": 2
}
```

Response:

```json
{
  "success": true,
  "message": "Widget zone updated",
  "data": {
    "zoneId": 1,
    "name": "Featured Products",
    "systemName": "featured-products",
    "description": null,
    "isActive": true,
    "isLive": false,
    "displayOrder": 2,
    "startsAt": "2026-12-19T18:00:00.000Z",
    "endsAt": "2026-12-30T18:00:00.000Z",
    "productCount": 0,
    "unavailableCount": 0,
    "createdAt": "2026-12-12T15:53:59.921Z",
    "updatedAt": "2026-12-12T15:54:00.011Z"
  },
  "timestamp": "2026-12-12T15:54:00.014Z"
}
```

### 13.5 Activate or deactivate: `PATCH /admin/widget-zones/{zoneId}/status`

Body `{ "isActive": true }` or `false`. Products are kept.

**status**: `PATCH /api/v1/admin/widget-zones/1/status` returns **200**

Request body:

```json
{
  "isActive": false
}
```

Response:

```json
{
  "success": true,
  "message": "Widget zone status changed",
  "data": {
    "zoneId": 1,
    "name": "Featured Products",
    "systemName": "featured-products",
    "description": null,
    "isActive": false,
    "isLive": false,
    "displayOrder": 2,
    "startsAt": "2026-12-19T18:00:00.000Z",
    "endsAt": "2026-12-30T18:00:00.000Z",
    "productCount": 0,
    "unavailableCount": 0,
    "createdAt": "2026-12-12T15:53:59.921Z",
    "updatedAt": "2026-12-12T15:54:00.026Z"
  },
  "timestamp": "2026-12-12T15:54:00.029Z"
}
```

### 13.6 Delete: `DELETE /admin/widget-zones/{zoneId}`

Deletes the zone and its list, never the products. Cannot be undone.

**delete**: `DELETE /api/v1/admin/widget-zones/1` returns **200**

Response:

```json
{
  "success": true,
  "message": "Widget zone deleted",
  "data": null,
  "timestamp": "2026-12-12T15:54:00.174Z"
}
```

### 13.7 Reorder zones: `PUT /admin/widget-zones/order`

Body `{ "zoneIds": [..] }`: every zone once. Returns all zones in the new order with `displayOrder` 0, 1, 2...

**zonesOrder**: `PUT /api/v1/admin/widget-zones/order` returns **200**

Request body:

```json
{
  "zoneIds": [1]
}
```

Response:

```json
{
  "success": true,
  "message": "Widget zones reordered",
  "data": [
    {
      "zoneId": 1,
      "name": "Featured Products",
      "systemName": "featured-products",
      "description": null,
      "isActive": false,
      "isLive": false,
      "displayOrder": 0,
      "startsAt": "2026-12-19T18:00:00.000Z",
      "endsAt": "2026-12-30T18:00:00.000Z",
      "productCount": 0,
      "unavailableCount": 0,
      "createdAt": "2026-12-12T15:53:59.921Z",
      "updatedAt": "2026-12-12T15:54:00.167Z"
    }
  ],
  "timestamp": "2026-12-12T15:54:00.169Z"
}
```

### 13.8 List a zone's products: `GET /admin/widget-zones/{zoneId}/products`

**products**: `GET /api/v1/admin/widget-zones/1/products?pageSize=10` returns **200**

Response:

```json
{
  "success": true,
  "message": "Widget zone products",
  "data": {
    "pageNumber": 1,
    "pageSize": 10,
    "totalCount": 2,
    "totalPages": 1,
    "items": [
      {
        "productId": 1003,
        "name": "Pen 1003",
        "slug": "pen-1003",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.899Z",
        "updatedAt": "2026-12-12T15:53:59.900Z",
        "position": 0,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      },
      {
        "productId": 1001,
        "name": "Pen 1001",
        "slug": "pen-1001",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.890Z",
        "updatedAt": "2026-12-12T15:53:59.896Z",
        "position": 1,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      }
    ]
  },
  "timestamp": "2026-12-12T15:54:00.085Z"
}
```

### 13.9 Assign products: `POST /admin/widget-zones/{zoneId}/products`

Body `{ "productIds": [1003, 1001] }`. Success is **200** (not 201) and returns the zone with its full product list.

**assign**: `POST /api/v1/admin/widget-zones/1/products` returns **200**

Request body:

```json
{
  "productIds": [1003, 1001]
}
```

Response:

```json
{
  "success": true,
  "message": "Products added to the widget zone",
  "data": {
    "zone": {
      "zoneId": 1,
      "name": "Featured Products",
      "systemName": "featured-products",
      "description": null,
      "isActive": false,
      "isLive": false,
      "displayOrder": 2,
      "startsAt": "2026-12-19T18:00:00.000Z",
      "endsAt": "2026-12-30T18:00:00.000Z",
      "productCount": 2,
      "unavailableCount": 0,
      "createdAt": "2026-12-12T15:53:59.921Z",
      "updatedAt": "2026-12-12T15:54:00.026Z"
    },
    "products": [
      {
        "productId": 1003,
        "name": "Pen 1003",
        "slug": "pen-1003",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.899Z",
        "updatedAt": "2026-12-12T15:53:59.900Z",
        "position": 0,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      },
      {
        "productId": 1001,
        "name": "Pen 1001",
        "slug": "pen-1001",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.890Z",
        "updatedAt": "2026-12-12T15:53:59.896Z",
        "position": 1,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      }
    ]
  },
  "timestamp": "2026-12-12T15:54:00.059Z"
}
```

**Already assigned**: `POST /api/v1/admin/widget-zones/1/products` returns **409**

Request body:

```json
{
  "productIds": [1001]
}
```

Response:

```json
{
  "success": false,
  "message": "The product is already in this widget zone",
  "statusCode": 409,
  "timestamp": "2026-12-12T15:54:00.067Z",
  "path": "/api/v1/admin/widget-zones/1/products",
  "code": "WIDGET_ZONE_PRODUCT_ALREADY_ASSIGNED",
  "errors": ["Product 1001 is already in this zone"]
}
```

**Unknown product**: `POST /api/v1/admin/widget-zones/1/products` returns **404**

Request body:

```json
{
  "productIds": [9999]
}
```

Response:

```json
{
  "success": false,
  "message": "Product not found",
  "statusCode": 404,
  "timestamp": "2026-12-12T15:54:00.074Z",
  "path": "/api/v1/admin/widget-zones/1/products",
  "code": "WIDGET_ZONE_PRODUCT_NOT_FOUND",
  "errors": ["Product 9999 does not exist or was deleted"]
}
```

**Product listed twice**: `POST /api/v1/admin/widget-zones/1/products` returns **400**

Request body:

```json
{
  "productIds": [1002, 1002]
}
```

Response:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T15:54:00.079Z",
  "path": "/api/v1/admin/widget-zones/1/products",
  "errors": ["All productIds's elements must be unique"]
}
```

### 13.10 Replace the list: `PUT /admin/widget-zones/{zoneId}/products`

(The example response is cut to the first two products.)

**Replace**: `PUT /api/v1/admin/widget-zones/1/products` returns **200**

Request body:

```json
{
  "productIds": [1002, 1003, 1001]
}
```

Response:

```json
{
  "success": true,
  "message": "Widget zone products replaced",
  "data": {
    "zone": {
      "zoneId": 1,
      "name": "Featured Products",
      "systemName": "featured-products",
      "description": null,
      "isActive": false,
      "isLive": false,
      "displayOrder": 2,
      "startsAt": "2026-12-19T18:00:00.000Z",
      "endsAt": "2026-12-30T18:00:00.000Z",
      "productCount": 3,
      "unavailableCount": 0,
      "createdAt": "2026-12-12T15:53:59.921Z",
      "updatedAt": "2026-12-12T15:54:00.026Z"
    },
    "products": [
      {
        "productId": 1002,
        "name": "Pen 1002",
        "slug": "pen-1002",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.897Z",
        "updatedAt": "2026-12-12T15:53:59.899Z",
        "position": 0,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.125Z"
      },
      {
        "productId": 1003,
        "name": "Pen 1003",
        "slug": "pen-1003",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.899Z",
        "updatedAt": "2026-12-12T15:53:59.900Z",
        "position": 1,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      }
    ]
  },
  "timestamp": "2026-12-12T15:54:00.135Z"
}
```

### 13.11 Remove several: `DELETE /admin/widget-zones/{zoneId}/products`

Ids go in the JSON body (`Content-Type: application/json`), as with `POST`. Some HTTP clients drop the body
of a `DELETE`; if yours does, remove products one at a time with 13.12 or send the remaining list with 13.10.

**removeMany**: `DELETE /api/v1/admin/widget-zones/1/products` returns **200**

Request body:

```json
{
  "productIds": [1002, 1003]
}
```

Response:

```json
{
  "success": true,
  "message": "Products removed from the widget zone",
  "data": {
    "zone": {
      "zoneId": 1,
      "name": "Featured Products",
      "systemName": "featured-products",
      "description": null,
      "isActive": false,
      "isLive": false,
      "displayOrder": 2,
      "startsAt": "2026-12-19T18:00:00.000Z",
      "endsAt": "2026-12-30T18:00:00.000Z",
      "productCount": 1,
      "unavailableCount": 0,
      "createdAt": "2026-12-12T15:53:59.921Z",
      "updatedAt": "2026-12-12T15:54:00.026Z"
    },
    "products": [
      {
        "productId": 1001,
        "name": "Pen 1001",
        "slug": "pen-1001",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.890Z",
        "updatedAt": "2026-12-12T15:53:59.896Z",
        "position": 0,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      }
    ]
  },
  "timestamp": "2026-12-12T15:54:00.148Z"
}
```

### 13.12 Remove one: `DELETE /admin/widget-zones/{zoneId}/products/{productId}`

**removeOne**: `DELETE /api/v1/admin/widget-zones/1/products/1001` returns **200**

Response:

```json
{
  "success": true,
  "message": "Product removed from the widget zone",
  "data": {
    "zone": {
      "zoneId": 1,
      "name": "Featured Products",
      "systemName": "featured-products",
      "description": null,
      "isActive": false,
      "isLive": false,
      "displayOrder": 2,
      "startsAt": "2026-12-19T18:00:00.000Z",
      "endsAt": "2026-12-30T18:00:00.000Z",
      "productCount": 0,
      "unavailableCount": 0,
      "createdAt": "2026-12-12T15:53:59.921Z",
      "updatedAt": "2026-12-12T15:54:00.026Z"
    },
    "products": []
  },
  "timestamp": "2026-12-12T15:54:00.157Z"
}
```

**Not in the zone**: `DELETE /api/v1/admin/widget-zones/1/products/1001` returns **404**

Response:

```json
{
  "success": false,
  "message": "The product is not in this widget zone",
  "statusCode": 404,
  "timestamp": "2026-12-12T15:54:00.162Z",
  "path": "/api/v1/admin/widget-zones/1/products/1001",
  "code": "WIDGET_ZONE_PRODUCT_NOT_ASSIGNED",
  "errors": ["Product 1001 is not in this zone"]
}
```

### 13.13 Reorder products: `PUT /admin/widget-zones/{zoneId}/products/order`

**reorder**: `PUT /api/v1/admin/widget-zones/1/products/order` returns **200**

Request body:

```json
{
  "productIds": [1003, 1001]
}
```

Response:

```json
{
  "success": true,
  "message": "Widget zone products reordered",
  "data": {
    "zone": {
      "zoneId": 1,
      "name": "Featured Products",
      "systemName": "featured-products",
      "description": null,
      "isActive": false,
      "isLive": false,
      "displayOrder": 2,
      "startsAt": "2026-12-19T18:00:00.000Z",
      "endsAt": "2026-12-30T18:00:00.000Z",
      "productCount": 2,
      "unavailableCount": 0,
      "createdAt": "2026-12-12T15:53:59.921Z",
      "updatedAt": "2026-12-12T15:54:00.026Z"
    },
    "products": [
      {
        "productId": 1003,
        "name": "Pen 1003",
        "slug": "pen-1003",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.899Z",
        "updatedAt": "2026-12-12T15:53:59.900Z",
        "position": 0,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      },
      {
        "productId": 1001,
        "name": "Pen 1001",
        "slug": "pen-1001",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.890Z",
        "updatedAt": "2026-12-12T15:53:59.896Z",
        "position": 1,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      }
    ]
  },
  "timestamp": "2026-12-12T15:54:00.112Z"
}
```

**Not exactly the products of the zone**: `PUT /api/v1/admin/widget-zones/1/products/order` returns **400**

Request body:

```json
{
  "productIds": [1003]
}
```

Response:

```json
{
  "success": false,
  "message": "The order must list exactly the zone's products",
  "statusCode": 400,
  "timestamp": "2026-12-12T15:54:00.120Z",
  "path": "/api/v1/admin/widget-zones/1/products/order",
  "code": "WIDGET_ZONE_ORDER_MISMATCH",
  "errors": [
    "productIds must list each of the zone's 2 products once: 1003, 1001"
  ]
}
```

### 13.14 Move one product: `PATCH /admin/widget-zones/{zoneId}/products/{productId}/position`

**move**: `PATCH /api/v1/admin/widget-zones/1/products/1001/position` returns **200**

Request body:

```json
{
  "position": 0
}
```

Response:

```json
{
  "success": true,
  "message": "Product moved",
  "data": {
    "zone": {
      "zoneId": 1,
      "name": "Featured Products",
      "systemName": "featured-products",
      "description": null,
      "isActive": false,
      "isLive": false,
      "displayOrder": 2,
      "startsAt": "2026-12-19T18:00:00.000Z",
      "endsAt": "2026-12-30T18:00:00.000Z",
      "productCount": 2,
      "unavailableCount": 0,
      "createdAt": "2026-12-12T15:53:59.921Z",
      "updatedAt": "2026-12-12T15:54:00.026Z"
    },
    "products": [
      {
        "productId": 1001,
        "name": "Pen 1001",
        "slug": "pen-1001",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.890Z",
        "updatedAt": "2026-12-12T15:53:59.896Z",
        "position": 0,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      },
      {
        "productId": 1003,
        "name": "Pen 1003",
        "slug": "pen-1003",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.899Z",
        "updatedAt": "2026-12-12T15:53:59.900Z",
        "position": 1,
        "isAvailable": true,
        "assignedAt": "2026-12-12T15:54:00.050Z"
      }
    ]
  },
  "timestamp": "2026-12-12T15:54:00.099Z"
}
```

### 13.15 Search products to assign: `GET /admin/widget-zones/{zoneId}/product-candidates`

Takes the same search and filters as `GET /admin/catalog/products` and marks each product with `assigned`.
Deleted products never appear; `DRAFT` and `ARCHIVED` ones do (filter with `status=ACTIVE` to offer only
sellable ones).

**candidates**: `GET /api/v1/admin/widget-zones/1/product-candidates?search=pen&pageSize=2` returns **200**

Response:

```json
{
  "success": true,
  "message": "Products to assign",
  "data": {
    "pageNumber": 1,
    "pageSize": 2,
    "totalCount": 3,
    "totalPages": 2,
    "items": [
      {
        "productId": 1003,
        "name": "Pen 1003",
        "slug": "pen-1003",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.899Z",
        "updatedAt": "2026-12-12T15:53:59.900Z",
        "assigned": false
      },
      {
        "productId": 1002,
        "name": "Pen 1002",
        "slug": "pen-1002",
        "status": "ACTIVE",
        "productType": "SIMPLE",
        "brand": null,
        "primaryCategory": null,
        "imageUrl": null,
        "variantCount": 1,
        "minPrice": "120.00",
        "maxPrice": "120.00",
        "availableQty": 0,
        "createdAt": "2026-12-12T15:53:59.897Z",
        "updatedAt": "2026-12-12T15:53:59.899Z",
        "assigned": false
      }
    ]
  },
  "timestamp": "2026-12-12T15:54:00.043Z"
}
```

## 14. API execution flow

```
List screen      GET    /admin/widget-zones                       -> zones with productCount
Open a zone      GET    /admin/widget-zones/{zoneId}              -> details
                 GET    /admin/widget-zones/{zoneId}/products     -> its products, in order
"Add products"   GET    /admin/widget-zones/{zoneId}/product-candidates?search=...   (as the admin types)
                 POST   /admin/widget-zones/{zoneId}/products     {productIds}       -> refresh from response
Drag and drop    PATCH  /admin/widget-zones/{zoneId}/products/{productId}/position   (one item)
                 or PUT /admin/widget-zones/{zoneId}/products/order                  (whole list)
Swipe to remove  DELETE /admin/widget-zones/{zoneId}/products/{productId}
On/off switch    PATCH  /admin/widget-zones/{zoneId}/status
```

## 15. Example integration sequence

1. Sign in (`POST /customer/login`) and keep `Token` and `deviceId`.
2. `POST /admin/widget-zones` `{"name":"Featured Products"}` and keep `zoneId`.
3. `GET /admin/widget-zones/{zoneId}/product-candidates?search=pen&status=ACTIVE`.
4. `POST /admin/widget-zones/{zoneId}/products` with the chosen `productId`s.
5. `PATCH /admin/widget-zones/{zoneId}/products/{productId}/position` `{"position":0}` to put one first.
6. `PATCH /admin/widget-zones/{zoneId}/status` `{"isActive":true}` (optionally set `startsAt`/`endsAt` with 13.4).
7. Check what customers see with section 20.

## 16. Notes for Flutter developers

- Model ids as `int`. Money (`minPrice`, `maxPrice`) is a **string** with 2 decimals: do not parse it into `double` for arithmetic.
- Parse timestamps with `DateTime.parse` (UTC). Send dates with an offset, e.g. `2026-12-20T00:00:00+06:00`, or in UTC.
- Use `code` for logic and `errors` for text. A 400 without `code` is a validation error: show `errors`.
- Treat the response of every product-changing call as the new truth for the screen (the zone and the full list are in it); no refetch is needed. After `WIDGET_ZONE_ORDER_MISMATCH` or `WIDGET_ZONE_PRODUCT_NOT_ASSIGNED`, reload the list: it changed elsewhere.
- Show a badge when `unavailableCount > 0` ("n products hidden: not published") and grey out products with `isAvailable: false`.
- Send `null` (not an empty string) to clear `description`, `startsAt` or `endsAt`.
- Debounce the candidate search (about 300 ms) and request `pageSize` 20.
- `DELETE` with a body (13.11) is accepted by the server; check that your HTTP client sends it.
- For optimistic drag and drop, update the list locally, call 13.14 and roll back on an error.
- A zone never holds more than 100 products, so `GET .../products?pageSize=100` is always the whole list.

## 17. Inactive and scheduled zones

An inactive zone, or one outside its `startsAt`/`endsAt` window, stays fully manageable here but is not
served to customers (404 from the customer endpoint). Switching it on or reaching `startsAt` publishes it;
customers' apps may cache for up to about a minute.

## 18. Related existing endpoints

`GET /admin/catalog/products`, `GET /admin/catalog/products/{productId}` (product search and detail,
unchanged), `GET /admin/catalog/brands` and `GET /admin/catalog/categories` (to fill the brand and
category filters).

## 19. Not included

Zones are hand-picked lists: there are no automatic rules (such as best sellers by sales). The existing
automatic collections `/storefront/collections/*` and `/home/featuredproducts` are unchanged.

## 20. Customer endpoints (for checking the result)

Open to guests and signed-in customers (header `deviceId`, optional `Token`). They use the customer
envelope (`Data`, `Message`, `ErrorList`) and may be cached for 60 seconds.

`GET /api/v1/storefront/widget-zones`: the live zones.

```json
{
  "Data": {
    "Items": [
      {
        "ZoneId": 3,
        "Name": "Trending",
        "SystemName": "trending",
        "Description": null,
        "DisplayOrder": 0
      }
    ]
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

`GET /api/v1/storefront/widget-zones/{systemName}/products?PageNumber=1&PageSize=20`: the zone's products
that customers can see (status `ACTIVE`, sellable), in the owner's order, as storefront product cards.
Products out of stock are still listed, with `Availability` `OUT_OF_STOCK`.

```json
{
  "Data": {
    "Zone": {
      "ZoneId": 1,
      "Name": "Trending",
      "SystemName": "trending",
      "Description": null,
      "DisplayOrder": 0
    },
    "Items": [
      {
        "ProductId": 1002,
        "Name": "Pen 1002",
        "Slug": "pen-1002",
        "Brand": null,
        "ImageUrl": null,
        "Price": "120.00",
        "RegularPrice": "120.00",
        "MaxPrice": "120.00",
        "OnSale": false,
        "Currency": "BDT",
        "Availability": "OUT_OF_STOCK",
        "HasOptions": false,
        "DefaultVariantId": 1002,
        "IsFreeShipping": false,
        "MarkAsNew": false
      },
      {
        "ProductId": 1001,
        "Name": "Pen 1001",
        "Slug": "pen-1001",
        "Brand": null,
        "ImageUrl": null,
        "Price": "120.00",
        "RegularPrice": "120.00",
        "MaxPrice": "120.00",
        "OnSale": false,
        "Currency": "BDT",
        "Availability": "OUT_OF_STOCK",
        "HasOptions": false,
        "DefaultVariantId": 1001,
        "IsFreeShipping": false,
        "MarkAsNew": false
      }
    ],
    "TotalCount": 2,
    "PageNumber": 1,
    "PageSize": 10,
    "TotalPages": 1
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

A zone that does not exist, is inactive or is outside its window answers **404**:

```json
{
  "Data": null,
  "Message": "Widget zone not found",
  "ErrorList": ["Widget zone not found"],
  "ErrorCode": "WIDGET_ZONE_NOT_FOUND"
}
```
