# Admin API: product attributes and specifications

_For the admin app team. These routes exist in the code but are **not deployed yet**. Categories and
products of the new catalog have no create routes yet, so the category and specification routes have
nothing to work on until those arrive._

Base path `/api/v1/admin/catalog`. Every request sends the `deviceId` header and the `Token` of an
administrator (permission `ManageCatalog`). Responses use the admin envelope
(`success`, `message`, `data`, `timestamp`); errors add `code` and `errors`. All ids are numbers.

Variants are in [admin-catalog-variants-api.md](admin-catalog-variants-api.md).

## Concepts

- **Type** (`inputType`): `TEXT`, `NUMBER`, `BOOLEAN`, `SELECT` (one option), `MULTI_SELECT`.
- **Scope**: `PRODUCT_SPECIFICATION` describes the product (RAM, ingredients). `VARIANT_OPTION` is
  what variants differ by (colour, size) and is always `SELECT`. Variant options are not entered as
  specifications.
- `key`, `inputType` and `scope` never change. `unit` cannot change once products have values.
- A category inherits its parent's attributes; its own assignment of the same attribute wins.

## Attributes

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

## Category attributes

| Method and path                                          | Body                                            |
| -------------------------------------------------------- | ----------------------------------------------- |
| `GET /categories/:categoryId/attributes`                 | none                                            |
| `PUT /categories/:categoryId/attributes/:attributeId`    | `isRequired?`, `isFilterable?`, `displayOrder?` |
| `DELETE /categories/:categoryId/attributes/:attributeId` | none                                            |

Each answers the category's whole list: the attribute fields above plus `isRequired`,
`isFilterable`, `isVariantGenerating`, `displayOrder`, `inherited` and `sourceCategoryId`. Only the
category's own assignment can be removed; change an inherited one at `sourceCategoryId`.

## Product specifications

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

## Error codes

| Status | `code`                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `ATTRIBUTE_INVALID`, `SPECIFICATIONS_INVALID` (every problem is in `errors`); other validation errors have no code              |
| 404    | `ATTRIBUTE_NOT_FOUND`, `ATTRIBUTE_OPTION_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `CATEGORY_ATTRIBUTE_NOT_FOUND`, `PRODUCT_NOT_FOUND`  |
| 409    | `ATTRIBUTE_KEY_IN_USE`, `ATTRIBUTE_OPTION_VALUE_IN_USE`, `ATTRIBUTE_IN_USE`, `ATTRIBUTE_OPTION_IN_USE`, `ATTRIBUTE_UNIT_LOCKED` |
| 503    | The store is busy; retry after the `Retry-After` header                                                                         |
