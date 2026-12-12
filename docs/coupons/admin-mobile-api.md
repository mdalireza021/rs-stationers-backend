# Coupon management API for the admin mobile app

For the Mobile Admin development team. This document describes every coupon endpoint the admin app
uses, with real request and response bodies. It is written from the implemented code and checked
against a running build; no endpoint or field here is planned or invented.

Machine-readable versions: [`coupon-openapi.json`](coupon-openapi.json) (OpenAPI 3) and
[`rs-stationers-coupons.postman_collection.json`](rs-stationers-coupons.postman_collection.json)
(Postman 2.1). The wider admin reference is [`../admin-api/coupons.md`](../admin-api/coupons.md).

> **Availability.** The coupon routes are implemented on branch `feature/coupon-system-rebuild` and
> have not been deployed yet. The production base URL below serves them only after the deployment
> that follows the merge.

## 1. Base URL and version

| Item         | Value                                                      |
| ------------ | ---------------------------------------------------------- |
| Base URL     | `https://rs-stationers-api.vercel.app/api/v1`              |
| API version  | `v1`, part of the path. There is no version header.        |
| Coupon route | `{baseUrl}/admin/coupons`                                  |
| Content type | `application/json` for request and response bodies (UTF-8) |

## 2. Authentication and authorization

There is no separate admin login. An administrator is a customer whose role grants the
**`ManageCoupons`** permission (the `Administrators` role has it).

1. Sign in with the storefront call `POST /customer/login` (see `docs/api-guide.md`, section 2).
   The response holds `Data.Token`, valid for 30 days.
2. Send that token in the `Token` header on every coupon call. Send the raw token: **no `Bearer`
   prefix**.
3. Permissions are read from the database on every call, never from the token. A role change takes
   effect on the next request with the same token.

| Situation                                       | Response                      |
| ----------------------------------------------- | ----------------------------- |
| `Token` missing, invalid, expired or logged out | `401`, message `Unauthorized` |
| Signed in but without `ManageCoupons`           | `403`, message `Forbidden`    |

## 3. Required headers

| Header         | Required             | Value                                                                                                                           |
| -------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `deviceId`     | every request        | 1 to 128 characters: letters, digits, `.`, `_`, `:`, `-`. Generate once per install and keep it. Missing or invalid is a `400`. |
| `Token`        | every request        | The administrator's token, raw.                                                                                                 |
| `Content-Type` | requests with a body | `application/json`                                                                                                              |

## 4. Response envelope

Admin routes use the standard camelCase envelope.

Success:

```json
{
  "success": true,
  "message": "Coupon",
  "data": {},
  "timestamp": "2026-12-12T11:44:06.900Z"
}
```

Error:

```json
{
  "success": false,
  "message": "The coupon is not valid",
  "statusCode": 422,
  "timestamp": "2026-12-12T11:44:06.857Z",
  "path": "/api/v1/admin/coupons",
  "code": "COUPON_INVALID",
  "errors": ["perCustomerUsageLimit cannot exceed totalUsageLimit"]
}
```

| Field        | Type            | Notes                                                                          |
| ------------ | --------------- | ------------------------------------------------------------------------------ |
| `success`    | boolean         | `true` or `false`.                                                             |
| `message`    | string          | Short text for the user or a log. Do not branch on it.                         |
| `data`       | object          | Success only.                                                                  |
| `statusCode` | integer         | Errors only; same as the HTTP status.                                          |
| `code`       | string          | Errors only, when the error has a machine code. **Branch on this.**            |
| `errors`     | array of string | Errors only: every detail, for example each broken rule or each invalid field. |
| `path`       | string          | Errors only: the request path.                                                 |
| `timestamp`  | string          | ISO 8601, UTC.                                                                 |

## 5. Endpoint summary

| #   | Method   | Path                              | Purpose                                             | Success |
| --- | -------- | --------------------------------- | --------------------------------------------------- | ------- |
| 1   | `POST`   | `/admin/coupons`                  | Create a coupon                                     | `201`   |
| 2   | `GET`    | `/admin/coupons`                  | List, search, filter and sort coupons               | `200`   |
| 3   | `GET`    | `/admin/coupons/{id}`             | One coupon with its products, categories, customers | `200`   |
| 4   | `PATCH`  | `/admin/coupons/{id}`             | Edit a coupon (send only what changes)              | `200`   |
| 5   | `PATCH`  | `/admin/coupons/{id}/status`      | Activate or deactivate                              | `200`   |
| 6   | `DELETE` | `/admin/coupons/{id}`             | Archive (retire for good)                           | `200`   |
| 7   | `GET`    | `/admin/coupons/{id}/redemptions` | Redemption history                                  | `200`   |
| 8   | `GET`    | `/admin/coupons/{id}/statistics`  | Usage statistics                                    | `200`   |

`{id}` is the coupon's **UUID** (the `id` field). A value that is not a UUID answers `400` with
`Validation failed (uuid is expected)`.

## 6. Enums

All enum values are upper-case strings and are case-sensitive.

| Enum                   | Values                                                                       |
| ---------------------- | ---------------------------------------------------------------------------- |
| `discountType`         | `PERCENTAGE`, `FIXED_AMOUNT`, `FREE_SHIPPING`                                |
| `applicabilityScope`   | `ALL_PRODUCTS`, `SPECIFIC_PRODUCTS`, `SPECIFIC_CATEGORIES`                   |
| `customerEligibility`  | `ALL_CUSTOMERS`, `SPECIFIC_CUSTOMERS`                                        |
| coupon `status`        | `DRAFT`, `ACTIVE`, `INACTIVE`, `ARCHIVED`                                    |
| redemption `status`    | `RESERVED`, `REDEEMED`, `RELEASED`, `EXPIRED`                                |
| list `validity` filter | `UPCOMING`, `CURRENT`, `EXPIRED`                                             |
| list `sortBy`          | `createdAt` (default), `code`, `name`, `startsAt`, `expiresAt`, `usageCount` |
| list `sortOrder`       | `asc`, `desc` (default)                                                      |

### Coupon statuses

| Status     | Meaning                                                                                                   | Can customers use it? |
| ---------- | --------------------------------------------------------------------------------------------------------- | --------------------- |
| `DRAFT`    | Saved, not ready. The default on create. A customer typing its code gets "not found".                     | No                    |
| `ACTIVE`   | Live. Still subject to `startsAt`, `expiresAt`, limits and eligibility.                                   | Yes, inside its rules |
| `INACTIVE` | Switched off. Typing the code answers `COUPON_INACTIVE`.                                                  | No                    |
| `ARCHIVED` | Retired for good. History is kept, the code is never free again, and it cannot be edited or re-activated. | No                    |

`DRAFT`, `ACTIVE` and `INACTIVE` can be moved between each other through
[`PATCH /status`](#5-activate-or-deactivate) (which only accepts `ACTIVE` and `INACTIVE`) and, on
create, through `status`. `ARCHIVED` is reached only by `DELETE`.

### Redemption statuses

| Status     | Meaning                                                     | Counts against limits? |
| ---------- | ----------------------------------------------------------- | ---------------------- |
| `RESERVED` | An order was placed with the coupon; the use is held.       | Yes                    |
| `REDEEMED` | The order was delivered or marked paid; the use is spent.   | Yes                    |
| `RELEASED` | The order was cancelled or returned; the use is given back. | No                     |
| `EXPIRED`  | A reservation with a time limit lapsed.                     | No                     |

The full lifecycle is in [`coupon-redemption-lifecycle.md`](coupon-redemption-lifecycle.md).

## 7. Data conventions

- **Money** in requests and in the coupon object is a **string** with up to 2 decimals, for example
  `"150"` or `"99.50"` (pattern `^(0|[1-9]\d{0,9})(\.\d{1,2})?$`). Responses return coupon amounts as
  strings with exactly 2 decimals (`"25.00"`). The one exception is the redemption's `orderTotal`,
  a **number** (taka).
- **Percentages** are sent in `discountValue` as a string, for example `"25"` for 25 percent.
- **Dates** are ISO 8601. A **date alone** (`"2026-12-31"`) means the whole day in Dhaka (UTC+6):
  as `startsAt` it is the start of that day (`2026-12-31T00:00 +06:00` = `2026-12-30T18:00:00.000Z`),
  as `expiresAt` its last millisecond (`2026-12-31T17:59:59.999Z`). A full ISO time is used as given.
  Responses always return UTC ISO strings.
- **Nullable fields.** `null` clears or means "no limit". On create, leaving a field out is the same
  as `null` for the fields that allow it.
- **Public ids.** `productIds`, `categoryIds`, `customerIds` and the ids inside `products`,
  `categories`, `customers`, `orderId`, `productId`, `variantId` are the public **numbers**, not
  UUIDs. Only the coupon's own `id` and a redemption's `id` are UUIDs.
- **Currency** is `BDT`. Amounts are taka.

## 8. Endpoints

### 8.1 Create a coupon

`POST /admin/coupons` — status `201`.

Body fields:

| Field                   | Type                 | Required         | Rules                                                                                                                                   |
| ----------------------- | -------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `code`                  | string               | **yes**          | 3 to 50 of letters, digits, `-`, `_`. Trimmed. Unique ignoring case, **also against archived and deleted coupons**.                     |
| `name`                  | string               | **yes**          | Not empty, at most 200 characters. Trimmed.                                                                                             |
| `description`           | string or null       | no               | At most 2000 characters.                                                                                                                |
| `discountType`          | enum                 | **yes**          | `PERCENTAGE`, `FIXED_AMOUNT`, `FREE_SHIPPING`.                                                                                          |
| `discountValue`         | money string         | by type          | `PERCENTAGE`: above 0 and at most 100. `FIXED_AMOUNT`: above 0 (taka). `FREE_SHIPPING`: leave out or `"0"`. Required for the first two. |
| `minimumOrderAmount`    | money string         | no               | Default `"0"`. Compared with the cart's merchandise subtotal.                                                                           |
| `maximumDiscountAmount` | money string or null | no               | `PERCENTAGE` only; above 0. `null` for no cap. Any other type is refused.                                                               |
| `startsAt`              | date or null         | no               | `null`: starts at once. Must be before `expiresAt`.                                                                                     |
| `expiresAt`             | date or null         | no               | `null`: never expires. Must be after `startsAt`.                                                                                        |
| `totalUsageLimit`       | integer or null      | no               | At least 1. `null`: unlimited.                                                                                                          |
| `perCustomerUsageLimit` | integer or null      | no               | At least 1 and not above `totalUsageLimit` when both are set.                                                                           |
| `firstOrderOnly`        | boolean              | no               | Default `false`. Only customers with no earlier non-cancelled order.                                                                    |
| `applicabilityScope`    | enum                 | no               | Default `ALL_PRODUCTS`.                                                                                                                 |
| `productIds`            | integer array        | with scope       | Required (at least one) when the scope is `SPECIFIC_PRODUCTS`; refused otherwise. Distinct, at most 500.                                |
| `categoryIds`           | integer array        | with scope       | Required when the scope is `SPECIFIC_CATEGORIES`; refused otherwise. Subcategories are included.                                        |
| `customerEligibility`   | enum                 | no               | Default `ALL_CUSTOMERS`.                                                                                                                |
| `customerIds`           | integer array        | with eligibility | Required when `SPECIFIC_CUSTOMERS`; refused otherwise.                                                                                  |
| `isStackable`           | boolean              | no               | Only `false`. Coupons do not stack: an order takes one coupon.                                                                          |
| `isPublic`              | boolean              | no               | Default `false`. `true` lists the coupon in the storefront apps. A non-public coupon still works when its code is typed.                |
| `status`                | enum                 | no               | `DRAFT` (default), `ACTIVE` or `INACTIVE`.                                                                                              |

An unknown product, category or customer id is refused as `COUPON_INVALID`. An `ACTIVE` coupon
whose `expiresAt` is already in the past is refused as `COUPON_EXPIRED`.

Request:

```json
{
  "code": "EID25",
  "name": "Eid sale",
  "description": "25% off, up to tk 200",
  "discountType": "PERCENTAGE",
  "discountValue": "25",
  "minimumOrderAmount": "300.00",
  "maximumDiscountAmount": "200.00",
  "startsAt": "2026-12-01",
  "expiresAt": "2027-12-31",
  "totalUsageLimit": 100,
  "perCustomerUsageLimit": 1,
  "isPublic": true,
  "status": "ACTIVE"
}
```

Response `201`:

```json
{
  "success": true,
  "message": "Coupon created",
  "data": {
    "id": "fd03fc90-dacd-4567-920a-7a04095708d5",
    "code": "EID25",
    "name": "Eid sale",
    "description": "25% off, up to tk 200",
    "discountType": "PERCENTAGE",
    "discountValue": "25.00",
    "currency": "BDT",
    "minimumOrderAmount": "300.00",
    "maximumDiscountAmount": "200.00",
    "startsAt": "2026-11-30T18:00:00.000Z",
    "expiresAt": "2027-12-31T17:59:59.999Z",
    "totalUsageLimit": 100,
    "perCustomerUsageLimit": 1,
    "firstOrderOnly": false,
    "applicabilityScope": "ALL_PRODUCTS",
    "status": "ACTIVE",
    "isStackable": false,
    "isPublic": true,
    "usageCount": 0,
    "createdAt": "2026-12-12T11:44:06.790Z",
    "updatedAt": "2026-12-12T11:44:06.790Z",
    "products": [],
    "categories": [],
    "customerEligibility": "ALL_CUSTOMERS",
    "customers": [],
    "createdBy": 1,
    "updatedBy": 1,
    "archivedAt": null
  },
  "timestamp": "2026-12-12T11:44:06.800Z"
}
```

A product-specific coupon for chosen customers:

```json
{
  "code": "PENS10",
  "name": "Pens only",
  "discountType": "FIXED_AMOUNT",
  "discountValue": "30",
  "applicabilityScope": "SPECIFIC_PRODUCTS",
  "productIds": [1],
  "customerEligibility": "SPECIFIC_CUSTOMERS",
  "customerIds": [2]
}
```

returns `status: "DRAFT"`, `products: [{ "id": 1, "name": "Pen 1" }]`, `categories: []` and
`customers: [{ "id": 2, "name": "Test Customer 1", "email": "customer1@example.com" }]`.

A free-shipping coupon needs no value:

```json
{
  "code": "FREESHIP",
  "name": "Free delivery",
  "discountType": "FREE_SHIPPING",
  "isPublic": true,
  "status": "ACTIVE"
}
```

returns `discountValue: "0.00"`.

Errors:

| Status | `code`               | When                                                                                                                       |
| ------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `400`  | none                 | A field has the wrong type or shape (see below).                                                                           |
| `401`  | none                 | No or invalid `Token`.                                                                                                     |
| `403`  | none                 | No `ManageCoupons` permission.                                                                                             |
| `409`  | `COUPON_CODE_IN_USE` | The code belongs to another coupon, even an archived one. Also when two requests race for the same code: exactly one wins. |
| `422`  | `COUPON_INVALID`     | A business rule is broken; `errors` lists **every** broken rule.                                                           |
| `422`  | `COUPON_EXPIRED`     | `status` is `ACTIVE` but `expiresAt` is in the past.                                                                       |

`400` example (field-level validation, `errors` lists each field):

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T11:44:06.852Z",
  "path": "/api/v1/admin/coupons",
  "errors": [
    "code must be 3 to 50 letters, digits, - or _",
    "name should not be empty",
    "maximumDiscountAmount must be an amount such as \"150\" or \"99.50\""
  ]
}
```

`409` example:

```json
{
  "success": false,
  "message": "Code is already in use",
  "statusCode": 409,
  "timestamp": "2026-12-12T11:44:06.841Z",
  "path": "/api/v1/admin/coupons",
  "code": "COUPON_CODE_IN_USE",
  "errors": ["EID25 belongs to another coupon, possibly an archived one"]
}
```

`422 COUPON_INVALID` example:

```json
{
  "success": false,
  "message": "The coupon is not valid",
  "statusCode": 422,
  "timestamp": "2026-12-12T11:44:06.857Z",
  "path": "/api/v1/admin/coupons",
  "code": "COUPON_INVALID",
  "errors": [
    "maximumDiscountAmount is only for percentage coupons",
    "perCustomerUsageLimit cannot exceed totalUsageLimit",
    "productIds needs at least one id when applicabilityScope is SPECIFIC_PRODUCTS"
  ]
}
```

The complete list of `COUPON_INVALID` rule texts is in [section 9](#9-validation-rules).

### 8.2 List coupons

`GET /admin/coupons` — status `200`. Newest first unless sorted otherwise. **Archived coupons are
left out unless `status=ARCHIVED` is sent.**

Query parameters (all optional):

| Parameter            | Type    | Default     | Notes                                                                        |
| -------------------- | ------- | ----------- | ---------------------------------------------------------------------------- |
| `pageNumber`         | integer | `1`         | From 1 to 10000.                                                             |
| `pageSize`           | integer | `20`        | From 1 to 100. Out-of-range is a `400`.                                      |
| `search`             | string  |             | Part of the code or the name. At most 100 characters.                        |
| `status`             | enum    |             | `DRAFT`, `ACTIVE`, `INACTIVE`, `ARCHIVED`.                                   |
| `discountType`       | enum    |             | `PERCENTAGE`, `FIXED_AMOUNT`, `FREE_SHIPPING`.                               |
| `applicabilityScope` | enum    |             | `ALL_PRODUCTS`, `SPECIFIC_PRODUCTS`, `SPECIFIC_CATEGORIES`.                  |
| `validity`           | enum    |             | `UPCOMING` (not started), `CURRENT` (started, not ended), `EXPIRED` (ended). |
| `sortBy`             | enum    | `createdAt` | `createdAt`, `code`, `name`, `startsAt`, `expiresAt`, `usageCount`.          |
| `sortOrder`          | enum    | `desc`      | `asc` or `desc`.                                                             |

Example: `GET /admin/coupons?pageNumber=1&pageSize=2&sortBy=code&sortOrder=asc`

```json
{
  "success": true,
  "message": "Coupons",
  "data": {
    "items": [
      {
        "id": "fd03fc90-dacd-4567-920a-7a04095708d5",
        "code": "EID25",
        "name": "Eid sale",
        "discountType": "PERCENTAGE",
        "discountValue": "25.00",
        "currency": "BDT",
        "minimumOrderAmount": "300.00",
        "maximumDiscountAmount": "200.00",
        "startsAt": "2026-11-30T18:00:00.000Z",
        "expiresAt": "2027-12-31T17:59:59.999Z",
        "totalUsageLimit": 100,
        "perCustomerUsageLimit": 1,
        "firstOrderOnly": false,
        "applicabilityScope": "ALL_PRODUCTS",
        "status": "ACTIVE",
        "isStackable": false,
        "isPublic": true,
        "usageCount": 0,
        "createdAt": "2026-12-12T11:44:06.790Z",
        "updatedAt": "2026-12-12T11:44:06.790Z"
      }
    ],
    "pageNumber": 1,
    "pageSize": 2,
    "totalCount": 3,
    "totalPages": 2
  },
  "timestamp": "2026-12-12T11:44:06.930Z"
}
```

Each item is a **coupon summary** (the fields in the coupon table in [section 10](#10-field-reference)
without `description`, `products`, `categories`, `customerEligibility`, `customers`, `createdBy`,
`updatedBy`, `archivedAt`). `usageCount` is the number of `RESERVED` plus `REDEEMED` uses. Use it for
"used / limit" in the list.

**Pagination.** `data` carries `items`, `pageNumber`, `pageSize`, `totalCount` and `totalPages`. An
empty result is `items: []`, `totalCount: 0`, `totalPages: 0`. There is no cursor. Ask for the next
page with `pageNumber + 1` until `pageNumber >= totalPages`. Reset to page 1 whenever search, a
filter or the sort changes.

Invalid query values answer `400`, for example `?pageSize=0&sortBy=nope&status=BAD`:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T11:44:38.608Z",
  "path": "/api/v1/admin/coupons",
  "errors": [
    "status must be one of the following values: DRAFT, ACTIVE, INACTIVE, ARCHIVED",
    "sortBy must be one of the following values: createdAt, code, name, startsAt, expiresAt, usageCount",
    "pageSize must not be less than 1"
  ]
}
```

### 8.3 Get one coupon

`GET /admin/coupons/{id}` — status `200`. Returns the full coupon (the create response above), with
`products`, `categories` and `customers` filled for a restricted coupon:

```json
{
  "success": true,
  "message": "Coupon",
  "data": {
    "id": "97e8aacc-27be-499a-98d6-0815b60c395e",
    "code": "DETAIL",
    "name": "Detail",
    "description": null,
    "discountType": "PERCENTAGE",
    "discountValue": "10.00",
    "currency": "BDT",
    "minimumOrderAmount": "0.00",
    "maximumDiscountAmount": null,
    "startsAt": null,
    "expiresAt": null,
    "totalUsageLimit": null,
    "perCustomerUsageLimit": null,
    "firstOrderOnly": false,
    "applicabilityScope": "SPECIFIC_PRODUCTS",
    "status": "ACTIVE",
    "isStackable": false,
    "isPublic": false,
    "usageCount": 0,
    "createdAt": "2026-12-12T11:44:38.623Z",
    "updatedAt": "2026-12-12T11:44:38.623Z",
    "products": [
      { "id": 1, "name": "Pen 1" },
      { "id": 2, "name": "Pen 2" }
    ],
    "categories": [],
    "customerEligibility": "SPECIFIC_CUSTOMERS",
    "customers": [
      { "id": 3, "name": "Test Customer 2", "email": "customer2@example.com" }
    ],
    "createdBy": 1,
    "updatedBy": 1,
    "archivedAt": null
  },
  "timestamp": "2026-12-12T11:44:38.630Z"
}
```

Errors: `404 COUPON_NOT_FOUND` for an unknown UUID; `400` for a malformed id.

```json
{
  "success": false,
  "message": "Coupon not found",
  "statusCode": 404,
  "timestamp": "2026-12-12T11:44:06.876Z",
  "path": "/api/v1/admin/coupons/4d848e62-253d-4da5-9150-dcd146cdf5d4",
  "code": "COUPON_NOT_FOUND",
  "errors": ["There is no coupon 4d848e62-253d-4da5-9150-dcd146cdf5d4"]
}
```

Archived coupons can still be read here.

### 8.4 Edit a coupon

`PATCH /admin/coupons/{id}` — status `200`. Returns the full coupon.

- Send **only the fields that change**. The body has the fields of create, except `status` (use
  [8.5](#85-activate-or-deactivate)).
- A field left out keeps its value. A nullable field sent as `null` is cleared.
- `productIds`, `categoryIds` and `customerIds` **replace** the whole stored list.
- The merged result is validated as a whole, so all create rules apply. For example changing
  `discountType` to `FIXED_AMOUNT` also needs `maximumDiscountAmount: null` if a cap was set.
- Changing `applicabilityScope` drops the stored list that the new scope does not use. Switching to
  `ALL_PRODUCTS` therefore needs no list.
- **A coupon that has any redemption keeps its `code` and `discountType`.** Changing either answers
  `409 COUPON_FIELD_LOCKED`. All other fields, including limits and dates, can still change, and
  **already-placed orders keep the coupon values they were placed with** (see the snapshot rule in
  [`coupon-business-rules.md`](coupon-business-rules.md)).
- An `ARCHIVED` coupon cannot be edited: `409 COUPON_ARCHIVED`.
- Every edit moves `updatedAt`. A customer who is in the middle of checkout when the coupon is
  edited is asked to review the order again (`COUPON_NOT_APPLICABLE` at confirm).

Request:

```json
{ "name": "Eid sale 2026", "totalUsageLimit": 200 }
```

Response `200`: the full coupon with `"name": "Eid sale 2026"`, `"totalUsageLimit": 200` and a newer
`updatedAt`.

Errors:

| Status | `code`                | When                                                               |
| ------ | --------------------- | ------------------------------------------------------------------ |
| `400`  | none                  | Invalid field types or a malformed id.                             |
| `404`  | `COUPON_NOT_FOUND`    | Unknown id.                                                        |
| `409`  | `COUPON_CODE_IN_USE`  | The new code belongs to another coupon.                            |
| `409`  | `COUPON_ARCHIVED`     | The coupon is archived.                                            |
| `409`  | `COUPON_FIELD_LOCKED` | `code` or `discountType` changed on a coupon that has redemptions. |
| `422`  | `COUPON_INVALID`      | The merged coupon breaks a rule. `errors` lists all of them.       |

`409 COUPON_FIELD_LOCKED` body (message and detail from the implementation):

```json
{
  "success": false,
  "message": "A used coupon keeps its code and discount type",
  "statusCode": 409,
  "timestamp": "2026-12-12T11:50:00.000Z",
  "path": "/api/v1/admin/coupons/fd03fc90-dacd-4567-920a-7a04095708d5",
  "code": "COUPON_FIELD_LOCKED",
  "errors": ["discountType cannot change once used"]
}
```

### 8.5 Activate or deactivate

`PATCH /admin/coupons/{id}/status` — status `200`. Returns the full coupon.

```json
{ "status": "INACTIVE" }
```

| Field    | Type | Required | Values                  |
| -------- | ---- | -------- | ----------------------- |
| `status` | enum | **yes**  | `ACTIVE` or `INACTIVE`. |

- Works from `DRAFT`, `ACTIVE` or `INACTIVE`. Setting the status the coupon already has changes
  nothing and still answers `200`.
- Activating a coupon whose `expiresAt` has passed answers `422 COUPON_EXPIRED` ("Move its end date
  before activating it"). Edit `expiresAt` first.
- An archived coupon answers `409 COUPON_ARCHIVED`.
- Deactivating takes effect at once for new carts and checkouts. Orders already placed keep their
  reserved use.
- Show a confirmation dialog before sending (the API does not ask).
- Any other value, for example `DRAFT`, is a `400`:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T11:44:38.613Z",
  "path": "/api/v1/admin/coupons/d3bdbdb1-fb1e-4eda-9141-0784a904ca6e/status",
  "errors": ["status must be one of the following values: ACTIVE, INACTIVE"]
}
```

### 8.6 Archive a coupon

`DELETE /admin/coupons/{id}` — status `200`. No body. Returns the coupon with `status: "ARCHIVED"`
and `archivedAt` set.

- Nothing is erased: redemptions and the orders that used the coupon stay.
- The coupon can no longer be used, edited or re-activated, and its code is **never free again**.
- Archiving an archived coupon changes nothing and answers `200`.
- It cannot be undone. Ask the user to confirm first.
- Archived coupons are hidden from the list unless `status=ARCHIVED`.

A later `PATCH` on it answers:

```json
{
  "success": false,
  "message": "The coupon is archived",
  "statusCode": 409,
  "timestamp": "2026-12-12T11:44:07.287Z",
  "path": "/api/v1/admin/coupons/fd03fc90-dacd-4567-920a-7a04095708d5/status",
  "code": "COUPON_ARCHIVED",
  "errors": ["An archived coupon cannot be changed"]
}
```

### 8.7 Redemption history

`GET /admin/coupons/{id}/redemptions` — status `200`. Newest first. Each item is one order that took
the coupon.

| Parameter    | Type    | Default | Notes                                          |
| ------------ | ------- | ------- | ---------------------------------------------- |
| `pageNumber` | integer | `1`     | From 1 to 10000.                               |
| `pageSize`   | integer | `20`    | From 1 to 100.                                 |
| `status`     | enum    |         | `RESERVED`, `REDEEMED`, `RELEASED`, `EXPIRED`. |

Example: `GET /admin/coupons/fd03fc90-dacd-4567-920a-7a04095708d5/redemptions?pageSize=10`

```json
{
  "success": true,
  "message": "Coupon redemptions",
  "data": {
    "items": [
      {
        "id": "cd427e7c-028a-42a8-9b8e-ed8cba12354c",
        "orderId": 1,
        "orderNumber": "RS-000001",
        "orderTotal": 360,
        "customer": {
          "id": 5,
          "name": "Test Customer 4",
          "email": "customer4@example.com"
        },
        "status": "REDEEMED",
        "couponCode": "EID25",
        "discountType": "PERCENTAGE",
        "discountAmount": "100.00",
        "shippingDiscountAmount": "0.00",
        "currency": "BDT",
        "reservedAt": "2026-12-12T11:44:07.129Z",
        "redeemedAt": "2026-12-12T11:44:07.199Z",
        "expiresAt": null,
        "lines": [
          {
            "lineNumber": 0,
            "productId": 1,
            "variantId": 1,
            "quantity": 2,
            "lineSubtotal": "400.00",
            "discountAmount": "100.00"
          }
        ]
      }
    ],
    "pageNumber": 1,
    "pageSize": 10,
    "totalCount": 1,
    "totalPages": 1
  },
  "timestamp": "2026-12-12T11:44:07.213Z"
}
```

Notes:

- `couponCode` and `discountType` are the values **when the order was placed**, even if the coupon
  was edited since.
- `discountAmount` is the discount off the items; `shippingDiscountAmount` the discount off delivery.
  A free-shipping coupon has `discountAmount: "0.00"` and a positive `shippingDiscountAmount`.
- `lines` lists only the order lines the coupon discounted. It is empty for a free-shipping coupon.
- `expiresAt` is `null` while an order holds the reservation (the normal case).
- `redeemedAt` is set exactly when `status` is `REDEEMED`.

### 8.8 Usage statistics

`GET /admin/coupons/{id}/statistics` — status `200`.

```json
{
  "success": true,
  "message": "Coupon statistics",
  "data": {
    "reserved": 0,
    "redeemed": 1,
    "released": 0,
    "expired": 0,
    "usageCount": 1,
    "customerCount": 1,
    "redeemedDiscountTotal": "100.00",
    "redeemedShippingDiscountTotal": "0.00",
    "reservedDiscountTotal": "0.00",
    "reservedShippingDiscountTotal": "0.00",
    "lastRedeemedAt": "2026-12-12T11:44:07.199Z",
    "totalUsageLimit": 100,
    "remainingUses": 99
  },
  "timestamp": "2026-12-12T11:44:07.217Z"
}
```

| Field                           | Type            | Description                                                           |
| ------------------------------- | --------------- | --------------------------------------------------------------------- |
| `reserved`                      | integer         | Redemptions in `RESERVED`.                                            |
| `redeemed`                      | integer         | Redemptions in `REDEEMED`.                                            |
| `released`                      | integer         | Redemptions in `RELEASED`.                                            |
| `expired`                       | integer         | Redemptions in `EXPIRED` (lapsed reservations).                       |
| `usageCount`                    | integer         | `reserved + redeemed`: the uses counted against the limits now.       |
| `customerCount`                 | integer         | Distinct customers among the current uses.                            |
| `redeemedDiscountTotal`         | money string    | Item discount of redeemed uses.                                       |
| `redeemedShippingDiscountTotal` | money string    | Delivery discount of redeemed uses.                                   |
| `reservedDiscountTotal`         | money string    | Item discount held by reservations.                                   |
| `reservedShippingDiscountTotal` | money string    | Delivery discount held by reservations.                               |
| `lastRedeemedAt`                | string or null  | Latest `redeemedAt`.                                                  |
| `totalUsageLimit`               | integer or null | The coupon's limit; `null` is unlimited.                              |
| `remainingUses`                 | integer or null | `totalUsageLimit - usageCount`, never below 0; `null` when unlimited. |

Total discount given so far is `redeemedDiscountTotal + redeemedShippingDiscountTotal`; discount
still pending is the two `reserved…` totals. Errors: `404 COUPON_NOT_FOUND`, `400` for a bad id.

## 9. Validation rules

Field-level checks answer `400 Validation failed` with one `errors` entry per field. Business rules
answer `422 COUPON_INVALID` with **every** broken rule listed (texts are exact):

| Rule text                                                                          | Cause                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------- |
| `discountValue must be above 0 and at most 100 percent`                            | `PERCENTAGE` with a value outside (0, 100]. |
| `discountValue must be above 0`                                                    | `FIXED_AMOUNT` with 0.                      |
| `discountValue must be 0 or left out for free shipping`                            | `FREE_SHIPPING` with a value.               |
| `maximumDiscountAmount is only for percentage coupons`                             | A cap on a fixed or free-shipping coupon.   |
| `maximumDiscountAmount must be above 0`                                            | A zero cap.                                 |
| `expiresAt must be after startsAt`                                                 |                                             |
| `perCustomerUsageLimit cannot exceed totalUsageLimit`                              |                                             |
| `productIds needs at least one id when applicabilityScope is SPECIFIC_PRODUCTS`    |                                             |
| `productIds is only for applicabilityScope is SPECIFIC_PRODUCTS`                   | A product list on another scope.            |
| `categoryIds needs at least one id when applicabilityScope is SPECIFIC_CATEGORIES` |                                             |
| `categoryIds is only for applicabilityScope is SPECIFIC_CATEGORIES`                |                                             |
| `customerIds needs at least one id when customerEligibility is SPECIFIC_CUSTOMERS` |                                             |
| `customerIds is only for customerEligibility is SPECIFIC_CUSTOMERS`                |                                             |

Unknown product, category or customer ids are also reported in `errors` of `COUPON_INVALID`.

Field-level (`400`) checks: `code` pattern; `name` not empty and at most 200; `description` at most
2000; money strings match `^(0|[1-9]\d{0,9})(\.\d{1,2})?$`; usage limits integers from 1; id lists
distinct integers (at most 500, each at least 1); booleans are real booleans; `isStackable` must be
`false` ("isStackable must be false: coupons do not stack"); enum values exactly as in section 6.
A property that is not documented is **refused** with `400` (`property x should not exist`), so send
only the documented fields.

## 10. Field reference

Coupon (create response, `GET /{id}`, edit, status and archive responses). The list returns the same
object **without** the last eight rows.

| Field                    | Type          | Nullable | Description                                                                    |
| ------------------------ | ------------- | -------- | ------------------------------------------------------------------------------ |
| `id`                     | string (UUID) | no       | Coupon id used in paths.                                                       |
| `code`                   | string        | no       | As the administrator wrote it. Customers type it in any case.                  |
| `name`                   | string        | no       | Shown to customers.                                                            |
| `discountType`           | enum          | no       |                                                                                |
| `discountValue`          | money string  | no       | Percent for `PERCENTAGE`, taka for `FIXED_AMOUNT`, `"0.00"` for free shipping. |
| `currency`               | string        | no       | `BDT`.                                                                         |
| `minimumOrderAmount`     | money string  | no       | `"0.00"` for none.                                                             |
| `maximumDiscountAmount`  | money string  | yes      | Cap for percentage coupons.                                                    |
| `startsAt`               | string (UTC)  | yes      |                                                                                |
| `expiresAt`              | string (UTC)  | yes      |                                                                                |
| `totalUsageLimit`        | integer       | yes      | `null`: unlimited.                                                             |
| `perCustomerUsageLimit`  | integer       | yes      |                                                                                |
| `firstOrderOnly`         | boolean       | no       |                                                                                |
| `applicabilityScope`     | enum          | no       |                                                                                |
| `status`                 | enum          | no       |                                                                                |
| `isStackable`            | boolean       | no       | Always `false`.                                                                |
| `isPublic`               | boolean       | no       | Listed in the storefront apps.                                                 |
| `usageCount`             | integer       | no       | `RESERVED` + `REDEEMED` uses.                                                  |
| `createdAt`, `updatedAt` | string (UTC)  | no       |                                                                                |
| `description`            | string        | yes      | Details only.                                                                  |
| `products`               | array         | no       | `[{ id: number, name: string }]`; empty unless `SPECIFIC_PRODUCTS`.            |
| `categories`             | array         | no       | `[{ id: number, name: string }]`; empty unless `SPECIFIC_CATEGORIES`.          |
| `customerEligibility`    | enum          | no       | Details only.                                                                  |
| `customers`              | array         | no       | `[{ id: number, name: string, email: string or null }]`.                       |
| `createdBy`, `updatedBy` | integer       | yes      | Public id of the administrator.                                                |
| `archivedAt`             | string (UTC)  | yes      | Set once archived.                                                             |

Redemption item: see 8.7. Statistics: see 8.8.

## 11. Workflows

### 11.1 Create

1. Show the form with the fields of section 8.1. Show only the fields that fit the chosen
   `discountType` (hide the value for free shipping, the cap for non-percentage).
2. Validate on the device with the rules of section 9 for fast feedback; the server is the authority.
3. `POST /admin/coupons`. Disable the submit button while the request runs, so it is sent once.
4. On `201` open the coupon from the response. On `409 COUPON_CODE_IN_USE` highlight the code field.
   On `422 COUPON_INVALID` show every entry of `errors`. On `400` map each `errors` entry to its field
   by the field name at the start of the text.
5. Choose `status: "DRAFT"` to save without going live, or `"ACTIVE"` to go live at once.

Pickers for `productIds`, `categoryIds` and `customerIds` use the new-catalog product and category
lists and the customer list of the admin API; send the public numeric ids.

### 11.2 Edit

1. `GET /admin/coupons/{id}` to fill the form.
2. Disable `code` and `discountType` once the coupon has been used. The lock applies to **any**
   redemption, including released and expired ones, so `usageCount > 0` is not enough: also check
   that `released` and `expired` in the statistics are 0. The server enforces it with
   `409 COUPON_FIELD_LOCKED`; archived coupons are read-only.
3. Send only changed fields in `PATCH`. Use the response to refresh the screen.
4. Tell the user that orders already placed keep their old discount.

### 11.3 Status management

`DRAFT → ACTIVE` (go live), `ACTIVE ↔ INACTIVE` (pause and resume), any non-archived status →
`ARCHIVED` (retire). Confirm each change. After an expiry date has passed, extend `expiresAt` before
re-activating.

### 11.4 Usage and history

Coupon screen: `GET /{id}` for the settings, `GET /{id}/statistics` for the counters and
`GET /{id}/redemptions` for the list. Refresh statistics when the screen is shown again: reservations
change when orders are placed, cancelled or delivered.

## 12. Error code reference

Admin routes:

| HTTP | `code`                | `message`                                                       | Meaning                                        |
| ---- | --------------------- | --------------------------------------------------------------- | ---------------------------------------------- |
| 400  | none                  | `Validation failed` (or `Validation failed (uuid is expected)`) | Bad field, query or id.                        |
| 401  | none                  | `Unauthorized`                                                  | Missing or invalid token.                      |
| 403  | none                  | `Forbidden`                                                     | No `ManageCoupons`.                            |
| 404  | `COUPON_NOT_FOUND`    | `Coupon not found`                                              | Unknown coupon id.                             |
| 409  | `COUPON_CODE_IN_USE`  | `Code is already in use`                                        | Duplicate code.                                |
| 409  | `COUPON_ARCHIVED`     | `The coupon is archived`                                        | Change on an archived coupon.                  |
| 409  | `COUPON_FIELD_LOCKED` | `A used coupon keeps its code and discount type`                | Locked field changed.                          |
| 422  | `COUPON_INVALID`      | `The coupon is not valid`                                       | One or more rules broken (`errors`).           |
| 422  | `COUPON_EXPIRED`      | `This coupon has expired`                                       | Activating an ended coupon.                    |
| 429  | none                  |                                                                 | Too many requests; wait `Retry-After` seconds. |

The customer-side codes (`COUPON_INACTIVE`, `COUPON_NOT_STARTED`, `COUPON_USAGE_LIMIT_REACHED`, and
so on) belong to the storefront API and are listed in [`storefront-mobile-api.md`](storefront-mobile-api.md).

## 13. Testing with Postman

Import `rs-stationers-coupons.postman_collection.json`. Set the collection variables `deviceId`,
`adminToken` (from the sign-in response) and `couponId` (the `id` of a coupon from the list). The
collection's "Admin - Coupons" folder holds the eight requests of this document.
