# Admin API: product variants

_For the admin app team. These routes exist in the code but are **not deployed yet**. Products are
created with [admin-catalog-api.md](admin-catalog-api.md). Prices are in
[admin-catalog-pricing-api.md](admin-catalog-pricing-api.md); stock is in
[admin-catalog-inventory-api.md](admin-catalog-inventory-api.md)._

Base path `/api/v1/admin/catalog/products/:productId`. Every request sends the `deviceId` header and
the `Token` of an administrator (permission `ManageCatalog`). Responses use the admin envelope
(`success`, `message`, `data`, `timestamp`); errors add `code` and `errors`. All ids are numbers.

## Concepts

- **Variant:** what is bought. Each has its own SKU. A `SIMPLE` product has one, without options; a
  `VARIABLE` product has one per combination.
- **Axis:** an attribute the variants differ by (colour, size). It must be a `VARIANT_OPTION`
  attribute assigned to one of the product's categories or their parents. Required ones must be used.
  At most 5.
- **Default variant:** every product with variants has exactly one. The first variant gets it.
- **Active product:** needs an active variant, and every active variant needs a price. Add a variant to
  a published product as `INACTIVE`, then price it and activate it. A variant with reserved stock
  cannot be deleted (`409 VARIANT_HAS_RESERVATIONS`).

## Generating variants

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

## Axes

| Method and path     | Body                                                       | Notes                   |
| ------------------- | ---------------------------------------------------------- | ----------------------- |
| `GET /variant-axes` | none                                                       |                         |
| `PUT /variant-axes` | `{ "axes": [{ attributeId, existingVariantsOptionId? }] }` | The full list, in order |

While the product has variants, an axis cannot be removed (delete the variants first), and a new axis
needs `existingVariantsOptionId`: the option all current variants get.

## Variants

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

## Variant images

Upload the file with the picture upload route first, then store its URLs (`https` only).

| Method and path                               | Body                                                                                    |
| --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `GET /variants/:variantId/images`             | none                                                                                    |
| `POST /variants/:variantId/images`            | `url`, `thumbUrl?`, `fullSizeUrl?`, `altText?`, `title?`, `isPrimary?`, `displayOrder?` |
| `PUT /variants/:variantId/images/:imageId`    | same                                                                                    |
| `DELETE /variants/:variantId/images/:imageId` | none                                                                                    |

Every route returns the variant's images. A variant with images has one primary.

## Error codes

| Status | `code`                                                              | Meaning                     |
| ------ | ------------------------------------------------------------------- | --------------------------- |
| 400    | `VARIANT_AXES_INVALID`, `VARIANT_INVALID`                           | See `errors`                |
| 404    | `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND`, `VARIANT_IMAGE_NOT_FOUND` |                             |
| 409    | `VARIANT_SKU_IN_USE`, `VARIANT_BARCODE_IN_USE`                      | Choose another              |
| 409    | `VARIANT_COMBINATION_EXISTS`                                        | Edit the existing variant   |
| 409    | `VARIANT_AXES_IN_USE`                                               | Variants depend on the axis |
| 409    | `SIMPLE_PRODUCT_HAS_VARIANT`                                        |                             |
| 409    | `LAST_ACTIVE_VARIANT`, `VARIANT_NOT_SELLABLE`                       | Rules of an active product  |
