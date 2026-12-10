<!-- Combined from the admin-catalog-*.md guides on 2026-12-10. -->

# Admin app: implementation guide

For the admin mobile app team. Everything here is live on
`https://rs-stationers-api.vercel.app/api/v1` since 2026-12-10.

- Field-by-field requests and responses: [admin-api/README.md](admin-api/README.md) and
  `admin-api/openapi-admin.json` (also at `/api/docs`).
- The new product screens use `/admin/catalog/...`. The old `/admin/products`, `/admin/categories`
  and `/admin/manufacturers` routes still answer but belong to the old catalog: do not mix their ids.
- The new catalog starts **empty**. Nothing shows in the storefront until you create it here.

## Basics

| Header     | Value                                                                      |
| ---------- | -------------------------------------------------------------------------- |
| `deviceId` | Every request. Made once per install; letters, digits, `.`, `_`, `:`, `-`. |
| `Token`    | The JWT from `POST /customer/login`, as it is (no `Bearer`).               |

There is no separate admin login: an administrator signs in as a customer does. After sign-in call
`GET /admin/reports/dashboard`: 200 is an administrator, 403 is not.

## Screens to build

1. Brands and categories (list, form, status).
2. Attributes, and their assignment to categories.
3. Products: list, create and edit, specifications, pictures, publish.
4. Variants: generator (preview, then save), edit, pictures.
5. Prices, per variant or in bulk.
6. Stock: list, low stock, adjustments, history, reservations.
7. Orders: show variant lines and let items be edited with `variantId`.

## Brands, categories, products and pictures

Base path `/api/v1/admin/catalog`. Every request sends the `deviceId` header and the `Token` of an
administrator (permission `ManageCatalog`). All ids are numbers.

### Responses

```json
{
  "success": true,
  "message": "Products",
  "data": {},
  "timestamp": "2026-12-10T10:00:00.000Z"
}
```

Lists put `{ "items": [], "totalCount": 0 }` in `data` and take `pageNumber` (from 1) and `pageSize`
(default 20, at most 100). An error has `success: false`, `message`, `errors` (a list of readable
problems) and, where the app can act on it, `code`. `401` means no valid token, `403` not an
administrator. An unknown field or query parameter is a `400`.

### Order of work

1. Create brands and categories.
2. Create attributes and assign them to categories.
3. Create the product (a draft).
4. Fill in its specifications; for a `VARIABLE` product generate the variants.
5. Set prices, then stock.
6. Add pictures and publish.

### Brands and categories

| Method and path                                       | Body or query                                                                                                    |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /brands`, `GET /categories`                      | `pageNumber`, `pageSize`, `search` (name), `status`, `sortBy` (`displayOrder`, `name`, `createdAt`), `sortOrder` |
| `GET /categories?parentId=`                           | Direct children; `0` for the top categories                                                                      |
| `POST /brands`, `POST /categories`                    | See below                                                                                                        |
| `GET /brands/:brandId`, `GET /categories/:categoryId` |                                                                                                                  |
| `PUT /brands/:brandId`, `PUT /categories/:categoryId` | The whole record                                                                                                 |
| `PATCH …/:id/status`                                  | `{ "status": "ACTIVE" }` or `"INACTIVE"`                                                                         |
| `DELETE …/:id`                                        |                                                                                                                  |

Fields: `name` (required), `slug`, `description` (HTML), `imageUrl` (`https`), `status`,
`displayOrder`, `metaTitle`, `metaDescription`, `metaKeywords`. Categories also take `parentId`,
`showOnHomepage` and `includeInTopMenu`.

- `slug` is made from the name when left out (`pens`, `pens-2`). A typed one needs lower-case letters,
  digits and single hyphens.
- `PUT` clears optional fields that are left out; `slug` and `status` stay. A category without
  `parentId` becomes a top category.
- A brand with products cannot be deleted. Nor can a category with products or subcategories.

### Products

| Method and path                     | Body or query                                     |
| ----------------------------------- | ------------------------------------------------- |
| `GET /products`                     | See below                                         |
| `POST /products`                    | The product, and `variant` for a `SIMPLE` one     |
| `GET /products/:productId`          |                                                   |
| `PUT /products/:productId`          | The whole product, without `variant`              |
| `PATCH /products/:productId/status` | `{ "status": "DRAFT" \| "ACTIVE" \| "ARCHIVED" }` |
| `DELETE /products/:productId`       |                                                   |

**List query:** `search` (part of the name, a SKU or a barcode), `status`, `productType`, `brandId`,
`categoryId` (subcategories included), `sortBy` (`createdAt` default, `updatedAt`, `name`,
`displayOrder`), `sortOrder`. Dates sort newest first unless `sortOrder` says otherwise.

Each row has `productId`, `name`, `slug`, `status`, `productType`, `brand`, `primaryCategory`,
`imageUrl`, `variantCount`, `minPrice` and `maxPrice` (regular prices, as strings), `availableQty`,
`createdAt`, `updatedAt`.

**Create a `SIMPLE` product** (the default type). The product and its one variant are saved together:

```json
{
  "name": "Gel pen",
  "brandId": 1,
  "categoryIds": [3],
  "description": "<p>0.5 mm</p>",
  "tags": ["pen"],
  "variant": {
    "sku": "GEL-05",
    "price": { "regularPrice": "20", "salePrice": "18" }
  }
}
```

`variant` takes the fields of a variant (`sku`, `barcode`, `status`, weight, dimensions, order
limits) and an optional `price`. A `VARIABLE` product is created without it and gets its variants
from the generator. After creation, change variants and prices through their own routes.

Other product fields: `shortDescription`, `isFreeShipping`, `deliveryEstimate`, `showOnHomepage`,
`markAsNew`, `displayOrder`, `slug`, `metaTitle`, `metaDescription`, `metaKeywords`. The first of
`categoryIds` is the primary category.

- `PUT` replaces the product: send everything, including `brandId` and `categoryIds`, or they are
  cleared. Status does not change here.
- A changed slug leaves the old one reserved for that product.
- `productType` changes only while there are no variants. A new `SIMPLE` product has one, so this
  applies to `VARIABLE` products before generation, or after their variants are deleted.
- The categories of a product with variant axes must still offer those attributes.

#### Publishing

`ACTIVE` needs a category, the required specifications of the categories, at least one active variant
and a price on every active variant. Otherwise the answer lists all that is missing:

```json
{
  "success": false,
  "message": "The product cannot be published",
  "code": "PRODUCT_NOT_PUBLISHABLE",
  "errors": ["Fill in the specification Fabric", "Set the price of TEE-1"]
}
```

An active product must keep meeting these rules when it is edited. `ARCHIVED` and back to `DRAFT`
are always allowed.

#### Deleting

The product and its variants disappear. SKUs and slugs stay reserved. Refused while stock of the
product is reserved by an order.

### Product images

Upload the file with `POST /api/v1/admin/pictures` first, then send its URL.

| Method and path                               | Body                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET /products/:productId/images`             |                                                                                            |
| `POST /products/:productId/images`            | `url`, optional `thumbUrl`, `fullSizeUrl`, `altText`, `title`, `isPrimary`, `displayOrder` |
| `PUT /products/:productId/images/:imageId`    | The same                                                                                   |
| `DELETE /products/:productId/images/:imageId` |                                                                                            |

Each call answers with all the product's images. One of them is always the primary. Pictures of a
single variant are in the variants section.

### Low-stock report

`GET /inventory/low-stock`, query `pageNumber`, `pageSize`, `search` (SKU), `brandId`, `categoryId`.
Lists active variants of products that are not archived and whose stock status is not `IN_STOCK`
(low, out of stock or on backorder), lowest available first. The rows are those of `GET /inventory`.

### Error codes

| Status | `code`                                                                                                      |
| ------ | ----------------------------------------------------------------------------------------------------------- |
| 400    | `CATALOG_INVALID`, `PRICE_INVALID`, or no `code`: see `errors`                                              |
| 404    | `PRODUCT_NOT_FOUND`, `BRAND_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `PRODUCT_IMAGE_NOT_FOUND`                     |
| 409    | `SLUG_IN_USE`, `VARIANT_SKU_IN_USE`, `VARIANT_BARCODE_IN_USE`                                               |
| 409    | `BRAND_IN_USE`, `CATEGORY_IN_USE`, `CATEGORY_LOOP`                                                          |
| 409    | `PRODUCT_NOT_PUBLISHABLE`, `PRODUCT_HAS_VARIANTS`, `PRODUCT_AXES_NEED_CATEGORY`, `PRODUCT_HAS_RESERVATIONS` |

## Attributes and specifications

Base path `/api/v1/admin/catalog`. Every request sends the `deviceId` header and the `Token` of an
administrator (permission `ManageCatalog`). Responses use the admin envelope
(`success`, `message`, `data`, `timestamp`); errors add `code` and `errors`. All ids are numbers.

Variants are in the variants section.

### Concepts

- **Type** (`inputType`): `TEXT`, `NUMBER`, `BOOLEAN`, `SELECT` (one option), `MULTI_SELECT`.
- **Scope**: `PRODUCT_SPECIFICATION` describes the product (RAM, ingredients). `VARIANT_OPTION` is
  what variants differ by (colour, size) and is always `SELECT`. Variant options are not entered as
  specifications.
- `key`, `inputType` and `scope` never change. `unit` cannot change once products have values.
- A category inherits its parent's attributes; its own assignment of the same attribute wins.

### Attributes

| Method and path                                     | Body                                                     | Notes                                                                                                                                                          |
| --------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /attributes`                                   | none                                                     | Query: `pageNumber`, `pageSize` (max 100), `search`, `scope`, `inputType`, `sortBy` (`name`, `key`, `createdAt`), `sortOrder`. `data`: `{ items, totalCount }` |
| `GET /attributes/:attributeId`                      | none                                                     |                                                                                                                                                                |
| `POST /attributes`                                  | `key`, `name`, `inputType`, `scope`, `unit?`, `options?` | `options` for select types only                                                                                                                                |
| `PUT /attributes/:attributeId`                      | `name`, `unit?`                                          | An omitted `unit` clears it                                                                                                                                    |
| `DELETE /attributes/:attributeId`                   | none                                                     | Only when no category or product uses it                                                                                                                       |
| `POST /attributes/:attributeId/options`             | `value`, `swatchHex?`, `displayOrder?`                   | Goes last by default                                                                                                                                           |
| `PUT /attributes/:attributeId/options/:optionId`    | same                                                     | Replaces; omitted fields take their defaults (`displayOrder` 0)                                                                                                |
| `DELETE /attributes/:attributeId/options/:optionId` | none                                                     | Only when unused                                                                                                                                               |

```json
{
  "key": "color",
  "name": "Color",
  "inputType": "SELECT",
  "scope": "VARIANT_OPTION",
  "options": [{ "value": "Blue", "swatchHex": "#1E40AF" }, { "value": "Red" }]
}
```

An attribute in `data`:

```json
{
  "attributeId": 1,
  "key": "color",
  "name": "Color",
  "inputType": "SELECT",
  "scope": "VARIANT_OPTION",
  "unit": null,
  "options": [
    {
      "optionId": 1,
      "value": "Blue",
      "swatchHex": "#1E40AF",
      "displayOrder": 0
    }
  ]
}
```

### Category attributes

| Method and path                                          | Body                                            |
| -------------------------------------------------------- | ----------------------------------------------- |
| `GET /categories/:categoryId/attributes`                 | none                                            |
| `PUT /categories/:categoryId/attributes/:attributeId`    | `isRequired?`, `isFilterable?`, `displayOrder?` |
| `DELETE /categories/:categoryId/attributes/:attributeId` | none                                            |

Each answers the category's whole list: the attribute fields above plus `isRequired`,
`isFilterable`, `isVariantGenerating`, `displayOrder`, `inherited` and `sourceCategoryId`. Only the
category's own assignment can be removed; change an inherited one at `sourceCategoryId`.

### Product specifications

`GET` and `PUT /products/:productId/specifications`. `PUT` replaces the whole list, in the order
sent, and saves nothing if anything is wrong. Send exactly the field that matches the type:

```json
{
  "specifications": [
    { "attributeId": 2, "numberValue": 8 },
    { "attributeId": 3, "textValue": "Snapdragon 8" },
    { "attributeId": 4, "booleanValue": true },
    { "attributeId": 5, "optionIds": [7, 8] }
  ]
}
```

`data` is a list of `{ attributeId, key, name, inputType, unit, textValue, numberValue,
booleanValue, options: [{ optionId, value }] }`. Removing an attribute from a category keeps stored
values until the product's list is next saved.

### Error codes

| Status | `code`                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `ATTRIBUTE_INVALID`, `SPECIFICATIONS_INVALID` (every problem is in `errors`); other validation errors have no code              |
| 404    | `ATTRIBUTE_NOT_FOUND`, `ATTRIBUTE_OPTION_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `CATEGORY_ATTRIBUTE_NOT_FOUND`, `PRODUCT_NOT_FOUND`  |
| 409    | `ATTRIBUTE_KEY_IN_USE`, `ATTRIBUTE_OPTION_VALUE_IN_USE`, `ATTRIBUTE_IN_USE`, `ATTRIBUTE_OPTION_IN_USE`, `ATTRIBUTE_UNIT_LOCKED` |
| 503    | The store is busy; retry after the `Retry-After` header                                                                         |

## Variants

Base path `/api/v1/admin/catalog/products/:productId`. Every request sends the `deviceId` header and
the `Token` of an administrator (permission `ManageCatalog`). Responses use the admin envelope
(`success`, `message`, `data`, `timestamp`); errors add `code` and `errors`. All ids are numbers.

### Concepts

- **Variant:** what is bought. Each has its own SKU. A `SIMPLE` product has one, without options; a
  `VARIABLE` product has one per combination.
- **Axis:** an attribute the variants differ by (colour, size). It must be a `VARIANT_OPTION`
  attribute assigned to one of the product's categories or their parents. Required ones must be used.
  At most 5.
- **Default variant:** every product with variants has exactly one. The first variant gets it.
- **Active product:** needs an active variant, and every active variant needs a price. Add a variant to
  a published product as `INACTIVE`, then price it and activate it. A variant with reserved stock
  cannot be deleted (`409 VARIANT_HAS_RESERVATIONS`).

### Generating variants

1. `POST /variants/preview` with the chosen options. Nothing is saved.
2. Show the list. Let the admin drop rows and edit SKUs.
3. `POST /variants/generate` with the rows to keep.

Preview body (`skuPrefix` is optional; the product slug is used without it):

```json
{
  "axes": [
    { "attributeId": 1, "optionIds": [1, 2, 3] },
    { "attributeId": 2, "optionIds": [4, 5, 6] }
  ],
  "skuPrefix": "TSHIRT"
}
```

`data` holds `total`, `newCount` and `combinations` (at most 200):

```json
{
  "optionIds": [1, 4],
  "combinationKey": "…",
  "values": [
    {
      "attributeId": 1,
      "attributeName": "Color",
      "optionId": 1,
      "value": "Black",
      "swatchHex": "#000000"
    }
  ],
  "sku": "TSHIRT-BLACK-M",
  "exists": false,
  "variantId": null,
  "skuTaken": false
}
```

`exists: true` means the product already has the combination; `sku` and `variantId` are then that
variant's. `skuTaken: true` means the suggestion is used elsewhere and must be edited before saving.

Generate body. `axes` are attribute ids in display order. Each row takes `optionIds`, `sku` and any
of the variant fields below:

```json
{
  "axes": [1, 2],
  "variants": [{ "optionIds": [1, 4], "sku": "TSHIRT-BLACK-M" }]
}
```

`data` is `{ created, skipped }`. Existing combinations are listed in `skipped` and left as they are;
nothing is ever deleted. New rows are saved all together or not at all, so after an error fix the row
and send the list again. A product that has axes only accepts those same axes.

### Axes

| Method and path     | Body                                                       | Notes                   |
| ------------------- | ---------------------------------------------------------- | ----------------------- |
| `GET /variant-axes` | none                                                       |                         |
| `PUT /variant-axes` | `{ "axes": [{ attributeId, existingVariantsOptionId? }] }` | The full list, in order |

While the product has variants, an axis cannot be removed (delete the variants first), and a new axis
needs `existingVariantsOptionId`: the option all current variants get.

### Variants

| Method and path                     | Body       | Notes                           |
| ----------------------------------- | ---------- | ------------------------------- |
| `GET /variants`                     | none       | Not deleted ones, in order      |
| `GET /variants/:variantId`          | none       |                                 |
| `POST /variants`                    | fields     |                                 |
| `PUT /variants/:variantId`          | fields     | Replaces (see below)            |
| `PATCH /variants/:variantId/status` | `{status}` | `ACTIVE` or `INACTIVE`          |
| `DELETE /variants/:variantId`       | none       | The SKU can never be used again |

Fields: `sku` (required), `optionIds` (one per axis; none for `SIMPLE`), `barcode`, `status`,
`weightGrams`, `lengthMm`, `widthMm`, `heightMm`, `orderMinimumQuantity` (1),
`orderMaximumQuantity` (10000), `position`, `isDefault`. On `PUT`, `optionIds`, `status` and
`position` stay if left out; every other omitted field is cleared or takes its default.
`isDefault: true` moves the default here; `false` changes nothing.

### Variant images

Upload the file with the picture upload route first, then store its URLs (`https` only).

| Method and path                               | Body                                                                                    |
| --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `GET /variants/:variantId/images`             | none                                                                                    |
| `POST /variants/:variantId/images`            | `url`, `thumbUrl?`, `fullSizeUrl?`, `altText?`, `title?`, `isPrimary?`, `displayOrder?` |
| `PUT /variants/:variantId/images/:imageId`    | same                                                                                    |
| `DELETE /variants/:variantId/images/:imageId` | none                                                                                    |

Every route returns the variant's images. A variant with images has one primary.

### Error codes

| Status | `code`                                                              | Meaning                     |
| ------ | ------------------------------------------------------------------- | --------------------------- |
| 400    | `VARIANT_AXES_INVALID`, `VARIANT_INVALID`                           | See `errors`                |
| 404    | `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND`, `VARIANT_IMAGE_NOT_FOUND` |                             |
| 409    | `VARIANT_SKU_IN_USE`, `VARIANT_BARCODE_IN_USE`                      | Choose another              |
| 409    | `VARIANT_COMBINATION_EXISTS`                                        | Edit the existing variant   |
| 409    | `VARIANT_AXES_IN_USE`                                               | Variants depend on the axis |
| 409    | `SIMPLE_PRODUCT_HAS_VARIANT`                                        |                             |
| 409    | `LAST_ACTIVE_VARIANT`, `VARIANT_NOT_SELLABLE`                       | Rules of an active product  |

## Prices

Base path `/api/v1/admin/catalog/products/:productId`. Same headers, envelope and permission
(`ManageCatalog`) as the variant routes.

### Money and dates

- Amounts are **text**, in requests and responses: `"1250"`, `"1250.50"`. At most 2 decimals, never
  negative. Do not do arithmetic on them as floating point numbers.
- `currency` is `BDT`, the only one accepted.
- Dates are ISO 8601 **with a time zone** (`2026-12-15T00:00:00+06:00`). Responses are in UTC.

### Fields

| Field          | Required | Rule                                            |
| -------------- | -------- | ----------------------------------------------- |
| `regularPrice` | yes      |                                                 |
| `salePrice`    | no       | Not more than `regularPrice`                    |
| `costPrice`    | no       | For administrators only; customers never see it |
| `currency`     | no       | Default `BDT`                                   |
| `saleStartAt`  | no       | Needs `salePrice`. Included in the sale         |
| `saleEndAt`    | no       | Needs `salePrice`; after the start. Excluded    |

The sale price applies between the two dates; a missing date leaves that side open. Responses add
`effectivePrice` (what it sells for now) and `onSale`.

### Routes

| Method and path                     | Body                               | Notes                                |
| ----------------------------------- | ---------------------------------- | ------------------------------------ |
| `GET /prices`                       | none                               | Every variant; `price` may be `null` |
| `PUT /prices`                       | `{ "prices": [{ variantId, … }] }` | Up to 200, all saved or none         |
| `GET /variants/:variantId/price`    | none                               |                                      |
| `PUT /variants/:variantId/price`    | the fields above                   | Replaces the whole price             |
| `DELETE /variants/:variantId/price` | none                               |                                      |

**`PUT` replaces:** send every field you want to keep, `costPrice` included.

```json
{
  "regularPrice": "1250.00",
  "salePrice": "999.00",
  "costPrice": "700.00",
  "saleStartAt": "2026-12-15T00:00:00+06:00",
  "saleEndAt": "2027-01-01T00:00:00+06:00"
}
```

One entry of `data`:

```json
{
  "variantId": 12,
  "sku": "TSHIRT-BLACK-M",
  "price": {
    "regularPrice": "1250.00",
    "salePrice": "999.00",
    "costPrice": "700.00",
    "currency": "BDT",
    "saleStartAt": "2026-12-14T18:00:00.000Z",
    "saleEndAt": "2026-12-31T18:00:00.000Z",
    "effectivePrice": "1250.00",
    "onSale": false
  }
}
```

### Error codes

| Status | `code`                                   | Meaning                                              |
| ------ | ---------------------------------------- | ---------------------------------------------------- |
| 400    | `PRICE_INVALID`, or no `code`            | See `errors`                                         |
| 404    | `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND` |                                                      |
| 404    | `PRICE_NOT_FOUND`                        | Deleting a price that is not set                     |
| 409    | `VARIANT_NOT_SELLABLE`                   | An active variant of an active product keeps a price |

## Stock and reservations

Base path `/api/v1/admin/catalog`. Same headers, envelope and permission (`ManageCatalog`) as the
variant routes. `variantId` is the variant's numeric id.

### Quantities

- `onHandQty`: physically in the store. Never negative.
- `reservedQty`: held for checkouts and orders.
- `safetyStockQty`: kept back, never sold.
- `availableQty` = on hand − reserved − safety stock. Negative when backordered.
- `status`: `IN_STOCK`, `LOW_STOCK` (available at or below `lowStockThreshold`), `BACKORDER` (none
  available but may still be ordered), `OUT_OF_STOCK`.

A variant never adjusted has all zeros.

### Routes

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
The low-stock report lists what needs restocking.

### Adjusting stock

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

### Settings

`{ "safetyStockQty": 2, "lowStockThreshold": 5, "allowBackorder": true, "backorderLimit": 10 }`

All are replaced; omitted ones become `0`, none, `false` and no limit.

### Movements

Each change has `type` (the four above, `SAFETY_STOCK`, `RESERVE`, `RELEASE`, `EXPIRE`, `FULFILL`),
the change and balance of on hand, reserved and safety stock, `reservationId`, `orderId`,
`actorCustomerId` (`null` for the system), `note` and `createdAt`. History cannot be edited.

### Reservations

`PENDING` (has `expiresAt`, 15 minutes by default) → `CONFIRMED` (order placed) → `CONSUMED`
(dispatched). The first two can become `RELEASED`; `PENDING` can become `EXPIRED`.

The app can read them and release one that is stuck. Releasing again changes nothing; a dispatched
one cannot be released.

### Error codes

| Status | `code`                                       |                                         |
| ------ | -------------------------------------------- | --------------------------------------- |
| 400    | `STOCK_INVALID`, or no `code`                | See `errors`                            |
| 404    | `VARIANT_NOT_FOUND`, `RESERVATION_NOT_FOUND` |                                         |
| 409    | `INSUFFICIENT_STOCK`                         | The change would put on hand below zero |
| 409    | `REQUEST_ID_CONFLICT`                        | That `requestId` saved something else   |
| 409    | `RESERVATION_CLOSED`                         | Already dispatched                      |

### Orders and stock

A placed order holds the stock of its variants (a `CONFIRMED` reservation). Shipping the order takes
it off the shelf, cancelling releases it and a returned parcel puts it back. Such a reservation cannot
be released here (400): cancel or edit the order instead. Shipping an order whose backordered units
have not arrived answers 409; receive them first.

## Orders, carts and reports with variants

The routes are the existing ones. A line of a new-catalog variant differs as follows.

| Where                              | What to handle                                                                                                                                                                               |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/orders/:orderId`       | The item has `variantId`, `variantTitle`, and `productId` `0`.                                                                                                                               |
| `PUT /admin/orders/:orderId/items` | Send `{ "variantId": 12, "quantity": 2 }` for a variant line, without `productId` or `attributes`; old products as before. Send every line of the order. 409 when there is not enough stock. |
| `POST /admin/orders/:orderId/ship` | Takes the stock off the shelf. 409 while backordered units have not been received.                                                                                                           |
| `POST .../cancel`, `.../return`    | Release the stock, or put it back.                                                                                                                                                           |
| `GET /admin/shopping-carts`        | The line has `variantId` and `productId` `0`.                                                                                                                                                |
| `GET /admin/reports/bestsellers`   | New-catalog products have `catalogProductId` and `productId` `0`.                                                                                                                            |

## Test checklist

- [ ] Create brand, category, attribute; assign the attribute to the category.
- [ ] Publish a simple product with price and stock; see it in the storefront app.
- [ ] Publish a product with two or more variants made by the generator.
- [ ] Publishing without a price shows the listed problems.
- [ ] A double tap on a stock adjustment adds the stock once (same `requestId`).
- [ ] Take a variant order through confirm, process and ship; check the stock.
