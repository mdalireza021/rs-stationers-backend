# Admin API: product management

_For the admin app team. These routes exist in the code but are **not deployed yet**. They work on the
new catalog, which the storefront does not read yet; the older `/admin/products` and
`/admin/categories` routes are unchanged and still serve the current app._

Base path `/api/v1/admin/catalog`. Every request sends the `deviceId` header and the `Token` of an
administrator (permission `ManageCatalog`). All ids are numbers.

## The other documents

| Area                                            | Document                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| Attributes, category assignment, specifications | [admin-catalog-attributes-api.md](admin-catalog-attributes-api.md) |
| Variants, generator, variant images             | [admin-catalog-variants-api.md](admin-catalog-variants-api.md)     |
| Prices                                          | [admin-catalog-pricing-api.md](admin-catalog-pricing-api.md)       |
| Stock, history, reservations                    | [admin-catalog-inventory-api.md](admin-catalog-inventory-api.md)   |

## Responses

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

## Order of work

1. Create brands and categories.
2. Create attributes and assign them to categories.
3. Create the product (a draft).
4. Fill in its specifications; for a `VARIABLE` product generate the variants.
5. Set prices, then stock.
6. Add pictures and publish.

## Brands and categories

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

## Products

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

### Publishing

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

### Deleting

The product and its variants disappear. SKUs and slugs stay reserved. Refused while stock of the
product is reserved by an order.

## Product images

Upload the file with `POST /api/v1/admin/pictures` first, then send its URL.

| Method and path                               | Body                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET /products/:productId/images`             |                                                                                            |
| `POST /products/:productId/images`            | `url`, optional `thumbUrl`, `fullSizeUrl`, `altText`, `title`, `isPrimary`, `displayOrder` |
| `PUT /products/:productId/images/:imageId`    | The same                                                                                   |
| `DELETE /products/:productId/images/:imageId` |                                                                                            |

Each call answers with all the product's images. One of them is always the primary. Pictures of a
single variant are in [admin-catalog-variants-api.md](admin-catalog-variants-api.md).

## Low-stock report

`GET /inventory/low-stock`, query `pageNumber`, `pageSize`, `search` (SKU), `brandId`, `categoryId`.
Lists active variants of products that are not archived and whose stock status is not `IN_STOCK`
(low, out of stock or on backorder), lowest available first. The rows are those of `GET /inventory`.

## Error codes

| Status | `code`                                                                                                      |
| ------ | ----------------------------------------------------------------------------------------------------------- |
| 400    | `CATALOG_INVALID`, `PRICE_INVALID`, or no `code`: see `errors`                                              |
| 404    | `PRODUCT_NOT_FOUND`, `BRAND_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `PRODUCT_IMAGE_NOT_FOUND`                     |
| 409    | `SLUG_IN_USE`, `VARIANT_SKU_IN_USE`, `VARIANT_BARCODE_IN_USE`                                               |
| 409    | `BRAND_IN_USE`, `CATEGORY_IN_USE`, `CATEGORY_LOOP`                                                          |
| 409    | `PRODUCT_NOT_PUBLISHABLE`, `PRODUCT_HAS_VARIANTS`, `PRODUCT_AXES_NEED_CATEGORY`, `PRODUCT_HAS_RESERVATIONS` |
