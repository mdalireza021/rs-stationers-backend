<!-- Combined from storefront-catalog-api.md on 2026-12-10. -->

# Storefront app: implementation guide (product variants)

For the Android and iOS app team. Everything here is live on
`https://rs-stationers-api.vercel.app/api/v1` since 2026-12-10. The catalog is empty until an
administrator adds products with the admin app.

- This guide covers what is new: browsing the variant catalog and buying a variant.
- Everything unchanged (sign-in, addresses, shipping, coupons, orders):
  [storefront-api/developer-guide.md](storefront-api/developer-guide.md).
- Field-by-field requests and responses: [storefront-api/README.md](storefront-api/README.md),
  [storefront-api/storefront.md](storefront-api/storefront.md) and
  `storefront-api/openapi-storefront.json`.

## Do this before adding variants to the cart

- A variant line has **`ProductId` `0`**. Never open or look up an old product with it, and use
  `Id` (not `ProductId`) to tell cart lines apart.
- `VariantId` is what identifies the item; keep it for reorder, analytics and deep links.
- A variant and an old product can sit in the same cart and order.
- Never calculate or send a price. Show what the server answers.

## Screens to build

1. Home collections, category tree, brands.
2. Product list with search, filters and sorting.
3. Product page: option choosers, variant price, stock and pictures.
4. Add to cart with `VariantId`; cart page with variant lines and warnings.
5. Checkout: on 409, reload the summary and let the customer confirm again.
6. Order details and history with the variant's title and attributes.

## Catalog and buying

Base path `/api/v1/storefront`. Guests and signed-in customers; every request sends the `deviceId`
header, and a `Token` header, if sent, must be valid.

### Responses

The envelope the app already reads. `Data` holds what is described below.

```json
{ "Data": {}, "Message": "", "ErrorList": [""] }
```

An error keeps its HTTP status:

```json
{
  "Data": null,
  "Message": "Product not found",
  "ErrorList": ["Product not found"],
  "ErrorCode": "PRODUCT_NOT_FOUND"
}
```

| Status | `ErrorCode`                                                    |
| ------ | -------------------------------------------------------------- |
| 400    | `INVALID_FILTER`, or none for other bad input: see `ErrorList` |
| 401    | none: the `Token` is not valid                                 |
| 404    | `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND`, `CATEGORY_NOT_FOUND` |

Money is a decimal string (`"350.00"`), with `Currency` (`BDT`). Always show the prices sent; do not
compute them. `Availability` is `IN_STOCK`, `BACKORDER` (orderable, ships later) or `OUT_OF_STOCK`.
There is no preorder status, and stock quantities are never sent.

### Routes

| Method and path                    | `Data`                                                  |
| ---------------------------------- | ------------------------------------------------------- |
| `GET /products`                    | A page of product cards                                 |
| `GET /products/:slug?VariantId=`   | Product details                                         |
| `GET /products/:slug/related`      | Up to 10 cards                                          |
| `GET /collections/featured`        | A page of cards                                         |
| `GET /collections/new-arrivals`    | A page of cards, newest first                           |
| `GET /collections/best-selling`    | A page of cards by units dispatched in the last 90 days |
| `GET /categories`                  | The category tree                                       |
| `GET /categories/:slug`            | A category, its breadcrumb and subcategories            |
| `GET /categories/:slug/products`   | A page of cards, subcategories included                 |
| `GET /brands`                      | Brands                                                  |
| `GET /filters?CategoryId=&Search=` | Filter choices                                          |
| `POST /variants/check`             | Price and buyability of chosen variants                 |

Best-selling is empty until orders with variants are shipped.

### Pages

`PageNumber` (from 1) and `PageSize` (default 20, at most 100). `Data` is:

```json
{
  "Items": [],
  "TotalCount": 0,
  "PageNumber": 1,
  "PageSize": 20,
  "TotalPages": 0
}
```

### Product card

`ProductId`, `Name`, `Slug`, `Brand` (or null), `ImageUrl`, `Price`, `RegularPrice`, `MaxPrice`,
`OnSale`, `Currency`, `Availability`, `HasOptions`, `DefaultVariantId`, `IsFreeShipping`,
`MarkAsNew`.

`Price` is the cheapest variant's price now, `RegularPrice` that variant's regular price and
`MaxPrice` the dearest. Show "from" when `MaxPrice` differs. With `HasOptions` false,
`DefaultVariantId` is the variant to buy; otherwise open the product page.

### Search, filters and sorting

For `GET /products` and `GET /categories/:slug/products`:

| Query                  | Meaning                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| `Search`               | Words from the start of the name, tags or short description, all of them; or an SKU                        |
| `CategoryId`           | `/products` only; subcategories included                                                                   |
| `BrandIds`             | `1,3`: any of them                                                                                         |
| `PriceMin`, `PriceMax` | On the price now                                                                                           |
| `InStock`              | `true`: something can be sent now (backorders not included)                                                |
| `Attributes`           | `key:value,value`, repeatable: `Attributes=colour:4,5&Attributes=size:9`                                   |
| `SortBy`               | `position` (default), `relevance` (default with `Search`), `newest`, `priceAsc`, `priceDesc`, `popularity` |

Values of one attribute widen the list; different attributes narrow it. Price, stock and colour or
size must be true of the same variant: a red out of stock does not match "red, in stock".

Build the filter screen from `GET /filters`: `PriceRange`, `Brands` (with `Count`) and `Attributes`
(`Key`, `Name`, `Unit`, `Values` of `Value`, `Label`, `SwatchHex`, `Count`). Send `Value` back in
`Attributes`. The choices and counts cover the whole category or search, whatever is selected.

### Product details

- `Variants`: each with `VariantId`, `Sku`, `OptionIds`, `Attributes`, price fields, `SaleEndsAt`,
  `Availability`, `Images`, `MinQuantity`, `MaxQuantity`. Only variants on sale are listed.
- `Options`: the choosers (colour, size), each value with `OptionId` and `SwatchHex`. When the
  customer picks values, show the variant whose `OptionIds` match; if none does, the combination
  does not exist.
- `SelectedVariantId`: preselect it. It is `VariantId` from the query, else the default variant
  (another one if the default is sold out). The top-level price and `Availability` are its.
- `Images` are the product's; show the selected variant's `Images` first when it has some.
- `Specifications` (`Name`, `Unit`, `Values`), `Breadcrumb`, `Brand`, `ShortDescription`,
  `Description` (sanitised HTML), delivery and meta fields.

A renamed product still answers on its old slug; `Slug` in the answer is the current one.

### Checking before buying

Prices and stock change. Before showing a total:

```json
POST /variants/check
{ "Data": { "Items": [{ "VariantId": 12, "Quantity": 2 }] } }
```

Up to 50 different variants. `Data` is `{ Items, CanPurchaseAll }`; each line has `CanPurchase`,
`Problem`, `Price`, `RegularPrice`, `LineTotal`, `Availability` and the product's name and slug.

| `Problem`                        | Meaning                                   |
| -------------------------------- | ----------------------------------------- |
| `VARIANT_UNAVAILABLE`            | No longer sold; the other fields are null |
| `OUT_OF_STOCK`                   | Sold out                                  |
| `QUANTITY_NOT_AVAILABLE`         | Not that many                             |
| `BELOW_MINIMUM`, `ABOVE_MAXIMUM` | Outside the order limits                  |

The check holds no stock.

### Buying a variant

The cart, checkout and order routes are the existing ones. Nothing is sent about price: the server
reads price, status and stock from the database every time.

| Call                                      | Variant lines                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/shoppingcart/items`         | `{ "Data": { "VariantId": 5001, "Quantity": 2 } }`, without `ProductId` or `Attributes`. 404 when it is not on sale; 400 for a limit or stock problem.                          |
| `GET /api/v1/shoppingcart`                | The line has `VariantId`, `CatalogProductId`, `VariantTitle`; **`ProductId` is `0`** and `Attributes` is empty (show `AttributeInfo`). `Warnings` says why it cannot be bought. |
| `PUT` / `DELETE /shoppingcart/items/{Id}` | As for other lines.                                                                                                                                                             |
| `POST /checkout/confirm`                  | Holds the stock. 409 if it ran out or the variant changed meanwhile: show the summary again.                                                                                    |
| `GET /order/{OrderId}`                    | The item keeps the name, `VariantTitle`, `Sku`, `SelectedAttributes`, `UnitPrice`, `RegularPrice`, `Quantity`, `Discount` and `SubTotal` of the moment it was bought.           |

- One cart and one order may mix variants and old-catalog products.
- An app screen must not open an old product page for `ProductId` `0`; use `CatalogProductId` /
  `ProductSeName` (the slug) with the routes above.
- Coupons and subtotal, shipping and total discounts apply. Discounts aimed at particular old
  products, categories or brands do not.
- `GET /shoppingcart/products` (product cards) lists old-catalog products only; its total counts
  every line.

### What is hidden

Only published products and active, priced variants appear. An inactive category and everything
under it is not listed (its products still are). An inactive brand is left off its products.

## Checkout

1. `POST /checkout/shipping-quote` for the address.
2. `POST /checkout/summary` and show its items and totals.
3. `POST /checkout/confirm` with the quote, `ExpectedTotal` set to the total shown, and a new
   `Idempotency-Key` (a UUID). Reuse the key when retrying the same order.

A 409 means the price, stock or cart changed: show `ErrorList`, load the summary again and let the
customer confirm. Cash on delivery (`Payments.CashOnDelivery`) is the only payment method.

## Test checklist

- [ ] Choosing options changes price, stock status and pictures.
- [ ] An out-of-stock variant cannot be added; the message is shown.
- [ ] A cart with one variant and one old product places one order.
- [ ] Double-tapping "Place order" creates one order.
- [ ] After a price change in the admin app, confirming asks the customer again.
- [ ] Cancelling a pending order works; its items keep the names and prices bought.
- [ ] Reorder puts the variant back in the cart.
