# Admin API: variant prices

_For the admin app team. These routes exist in the code but are **not deployed yet**. They work on
the variants of [admin-catalog-variants-api.md](admin-catalog-variants-api.md)._

Base path `/api/v1/admin/catalog/products/:productId`. Same headers, envelope and permission
(`ManageCatalog`) as the variant routes.

## Money and dates

- Amounts are **text**, in requests and responses: `"1250"`, `"1250.50"`. At most 2 decimals, never
  negative. Do not do arithmetic on them as floating point numbers.
- `currency` is `BDT`, the only one accepted.
- Dates are ISO 8601 **with a time zone** (`2026-12-15T00:00:00+06:00`). Responses are in UTC.

## Fields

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

## Routes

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

## Error codes

| Status | `code`                                   | Meaning                                              |
| ------ | ---------------------------------------- | ---------------------------------------------------- |
| 400    | `PRICE_INVALID`, or no `code`            | See `errors`                                         |
| 404    | `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND` |                                                      |
| 404    | `PRICE_NOT_FOUND`                        | Deleting a price that is not set                     |
| 409    | `VARIANT_NOT_SELLABLE`                   | An active variant of an active product keeps a price |
