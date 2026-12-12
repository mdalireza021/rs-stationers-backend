# Storefront app: developer guide

For the team building the Rs Stationers storefront app (Flutter). Read this first, then use the
[generated reference](README.md) for every field. The rules here are the ones that cause most bugs.

- Base URL: `https://rs-stationers-api.vercel.app/api/v1` (a local server: `http://localhost:3000/api/v1`)
- Swagger UI (try requests): <https://rs-stationers-api.vercel.app/api/docs>
- Machine-readable: [`openapi-storefront.json`](openapi-storefront.json) (52 endpoints)
- Store: a stationery shop in Bangladesh. Prices are in taka, shown as `tk 1,450.00`.

**Product variants** (the new catalog) are covered in
[storefront-app-guide.md](../storefront-app-guide.md). Read it before adding a variant to the cart.

## 1. Set up the client

1. Generate a typed client from `openapi-storefront.json` (for example `openapi-generator` with the
   `dart-dio` generator), or write a thin wrapper by hand. Either way, one HTTP client adds the
   headers below to every call.
2. Make a **`deviceId`** once on first launch (a UUID is fine: 1-128 characters, letters, digits,
   `.`, `_`, `:`, `-`) and keep it for the life of the install. A request without it is a 400.
3. Add **`Token`** after sign-in. It is the raw token, **not** `Authorization: Bearer`.
4. Send `User-Agent: rsstationers.flutter/v1` so the server knows the request is from the storefront app.

| Header            | When                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------ |
| `deviceId`        | Every request                                                                        |
| `Token`           | After sign-in (required on some, optional on most; see each endpoint's Token column) |
| `Idempotency-Key` | `POST /checkout/confirm` only                                                        |
| `Content-Type`    | `application/json` when there is a body                                              |

A `Token` that is sent must be valid, even on an endpoint where it is optional. If the app holds an
expired token, an open endpoint such as `/catalog/categories` still answers 401. On any 401: delete
the stored token, go back to guest mode and let the customer sign in again.

## 2. Envelope and errors

Every response, success or error, has the same shape:

```json
{ "Data": {}, "Message": "Request completed successfully", "ErrorList": [""] }
```

Request bodies are wrapped the same way: `{ "Data": { ... } }`. Query strings are PascalCase too
(`PageNumber`, `DistrictId`).

| Status | What the app does                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------- |
| 200    | Read `Data`                                                                                                   |
| 400    | Show `ErrorList` next to the fields. An unknown property in a body is also a 400: send only documented fields |
| 401    | Token gone or invalid: clear it, show the sign-in screen (guest browsing continues)                           |
| 404    | The thing is gone or unpublished: refresh the list                                                            |
| 409    | The state changed (stock, order status, total). Show `ErrorList`; at checkout see section 5.6                 |
| 422    | Idempotency key reused with a different body: generate a new key                                              |
| 429    | Wait `Retry-After` seconds, then let the customer retry (login, register, coupon, checkout are limited)       |
| 503    | Temporary (email or the store is busy). Retry later, honouring `Retry-After` when present                     |

Never parse `ErrorList` text for logic: use the status code. A 500 hides its message in production.

## 3. Guest or signed in

Most of the shop works without an account. Build the app as a guest first.

| Feature                        | Guest                                                                                   | Signed in              |
| ------------------------------ | --------------------------------------------------------------------------------------- | ---------------------- |
| Home, catalog, search, product | Yes                                                                                     | Yes                    |
| Cart and wishlist              | Yes, kept under the `deviceId` for 30 days after the last change                        | Follows the account    |
| Checkout                       | Only while the store allows anonymous checkout; the app sends a whole `ShippingAddress` | Yes, with address book |
| Order history, cancel, reorder | No                                                                                      | Yes                    |
| Profile, addresses, password   | No                                                                                      | Yes                    |

- **Sign in** (`POST /customer/login`) or **register** (`POST /customer/register`) with the same
  `deviceId` and the guest cart and wishlist move into the account automatically. Call
  `GET /shoppingcart` again afterwards; do not merge anything on the device.
- **The login body**: every property of `Data` must be present, but may be `null`. Only `Email` and
  `Password` are used. `GET /customer/login` returns the form with its defaults, and
  `GET /customer/register` the register form with its required fields.
- The response holds `Data.CustomerInfo` and `Data.Token`. The token lasts 30 days. Store it in the
  platform keychain (Keychain / Keystore), never in plain preferences.
- 5 wrong passwords in a row lock sign-in for 15 minutes (429 with `Retry-After`).
- **Sign out**: `GET /customer/logout`, then delete the token locally.
- **Change password**: `POST /customer/changepassword` signs out every other device and returns a
  **new `Token`**: replace the stored one at once.
- **Forgot password**: `POST /customer/passwordrecovery` emails a link that opens the **website**
  (not the app). The answer is the same whether or not the email has an account. The app does not need
  the `check` and `confirm` routes unless it later handles the link itself.

## 4. Rules that cause most bugs

- Ids are **numbers**. Cart and wishlist line ids (`Items[].Id`) are integers.
- Prices come twice: a number (`UnitPrice: 1450`) for maths and a string (`FormattedUnitPrice:
"tk 1,450.00"`) for display. Show the string; do not format money yourself.
- Never calculate totals on the device. The cart and the checkout summary come
  from the server and agree with each other.
- A cart line stores only the product and the selected options. Price, stock and limits are read
  again on every request, so a line can gain `Warnings` later (unpublished, out of stock, quantity
  outside min/max). Show them and keep `IsCheckoutAllowed` as the gate for the checkout button.
- Product options are sent as `{ "AttributeId": 1, "ValueIds": [12] }`. Only `Checkboxes` attributes
  take several values.
- Lists are paged with `PageNumber` (from 1), `PageSize` (1-100, default 20) and `OrderBy`
  (`0` position, `5`/`6` name A-Z/Z-A, `10`/`11` price low-high/high-low, `15` newest).
- Responses are UTC (`Z`) ISO 8601; show them in Dhaka time (UTC+06:00).
- Unpublished categories, brands and products never appear, and an unpublished category hides its
  subcategories.
- Rate limits answer 429 with `Retry-After`; do not retry in a loop.

## 5. Screens and the calls behind them

Build in this order; each step works on its own and is testable against the live API.

### 5.1 Home

`GET /home/sliders` (slides and autoplay), `GET /home/featuredproducts` (at most 20),
`GET /home/applandingsettings`. All three are open to guests.

### 5.2 Menu, brands, lists and search

- `GET /catalog/categories`: the category tree for the menu.
- `GET /catalog/category/{categoryId}/products`: breadcrumb, subcategories and products of the
  category **and all its subcategories**.
- `GET /catalog/manufacturers` and `.../manufacturer/{manufacturerId}/products`: brands.
- `GET /catalog/search?q=`: `q` must be 2-200 characters, best match first.
- Filters on product lists: `PriceMin`, `PriceMax`, `ManufacturerIds=1,2` and a repeatable
  `Spec=Material:Canvas`. The response's `Filters` lists every choice for the whole list, so build the
  filter sheet from it.
- `PriceFrom` true means other choices cost more: `FormattedPrice` already reads `From tk ...`.

### 5.3 Product page

`GET /product/{productId}` returns the product priced for its pre-selected options. When the customer
changes an option, call `POST /product/{productId}/attributechange` with the current selection (it may
be partial): it returns the new price, old price, discount, SKU, stock and picture. Disable "Add to
cart" while a required option is missing or the stock is 0.

### 5.4 Cart

| Action          | Call                                                                    |
| --------------- | ----------------------------------------------------------------------- |
| Add             | `POST /shoppingcart/items` (product and selected values)                |
| Show            | `GET /shoppingcart`                                                     |
| Change quantity | `PUT /shoppingcart/items/{itemId}` with `{ "Data": { "Quantity": 3 } }` |
| Remove / empty  | `DELETE /shoppingcart/items/{itemId}` / `DELETE /shoppingcart`          |
| Coupon          | See [coupons](#55-coupons) below                                        |

Every cart change returns the whole updated cart: replace the screen state with it. Adding the same
product and options again raises the existing line. The badge count comes from the cart (and the
wishlist) responses.

Product cards (the **+** and **−** quantity control) use `GET /shoppingcart/products` and
`PUT /shoppingcart/products/{productId}`: see [add to cart from the product card](../mobile-quick-add-api.md).

### 5.5 Wishlist

`GET /wishlist`, `POST /wishlist/items` (same body as add to cart), `DELETE /wishlist/items/{itemId}`,
`POST /wishlist/items/{itemId}/movetocart`. A wishlist keeps out-of-stock products. "Move to cart"
checks stock; if it refuses the line stays in the wishlist and `ErrorList` says why.

### 5.5 Coupons

Signed-in customers only (a guest gets 401). All under `/storefront`; every amount comes from the
server, so send only the code.

| Action                       | Call                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------- |
| Show offers                  | `GET /coupons/available`: public coupons this customer can use, at most 50    |
| Try a code, change nothing   | `POST /checkout/validate-coupon` with `{ "Data": { "CouponCode": "EID25" } }` |
| Apply a code                 | `POST /checkout/apply-coupon`, same body; the server keeps it with the cart   |
| Check the applied code again | `GET /checkout/coupon`                                                        |
| Remove it                    | `DELETE /checkout/coupon`                                                     |

Validate, apply, check and remove answer with the same breakdown: `SubTotal`, `EligibleSubTotal`,
`DiscountAmount`, `ShippingDiscount`, `ShippingCharge` (after discounts), `TaxAmount` (always 0),
`PaymentFee`, `PayableAmount`, and per cart line `VariantId`, `ProductId`, `Quantity`,
`LineSubTotal`, `DiscountAmount`, `Eligible`. Optional `ShippingAddressId` (body or query) says which
address to price delivery for; the default address is used otherwise, and with none `ShippingPending`
is true and the total leaves delivery out.

- **After any change** to the cart, its quantities or the address, call `GET /checkout/coupon`. A
  coupon that no longer works stays applied but comes back `Applied: false` with `CouponError`
  (`Code`, `Message`): show it and offer to remove it. The checkout summary and confirm refuse with
  that same `ErrorCode` until it is removed, so the total never changes without the customer seeing.
- The checkout summary and confirm use the applied code when `Data.CouponCode` is left out; `""`
  means none for that request. Placing the order uses it up.
- Refusals carry `ErrorCode`: `COUPON_NOT_FOUND` (404), `COUPON_INACTIVE`, `COUPON_NOT_STARTED`,
  `COUPON_EXPIRED`, `COUPON_MINIMUM_ORDER_NOT_MET`, `COUPON_CUSTOMER_NOT_ELIGIBLE`,
  `COUPON_PRODUCT_NOT_ELIGIBLE`, `COUPON_NOT_APPLICABLE` (422) and `COUPON_USAGE_LIMIT_REACHED`,
  `COUPON_ALREADY_USED`, `COUPON_CUSTOMER_USAGE_LIMIT_REACHED` (409). Apply and validate are limited
  to 20 a minute per customer.

### 5.6 Shipping, checkout and placing the order

1. **Address**: the signed-in customer picks from `GET /customer/addresses` (at most
   `MaxAddresses`; add with `POST /customer/addresses`). A guest types a whole address. Build the form
   from `GET /directory/addressform`, and when a district is chosen load its areas with
   `GET /district/getareasbydistrictid?districtId=14`. `AreaId` is required when the district has
   areas.
2. **Summary**: `POST /checkout/summary` with the whole form (address, `PaymentMethod`,
   `CustomerNote`). It changes nothing and returns the lines, the delivery charge of the address's
   district (`Shipping`, `IsFreeShipping`), fees, discounts, `OrderTotal` and a `ShippingQuote` valid
   15 minutes. Call it again whenever the form or cart changes. There is no shipping method to choose.
   Details: [district-based shipping](../storefront-mobile-shipping-api.md).
3. **Place the order**: `POST /checkout/confirm`, same body plus:
   - `ShippingQuote`: from the summary. Required.
   - `ExpectedTotal`: the `OrderTotal` the customer saw.
   - header `Idempotency-Key`: a new UUID **when the customer taps "Place order"**.
4. **Idempotency key rules**: keep the key and the body for that order. On a timeout, a lost response
   or a double tap, send the **same key and same body** again (only `ShippingQuote` may be newer): the server returns the order it
   already placed instead of ordering twice. If the customer edits the form, make a **new key**.
   The same key with another body is a 422.
5. **409 on confirm** means the total changed (price, discount or shipping) or stock ran out. For a
   changed total `Data` holds the new summary: show it, and if the customer agrees confirm again with
   the new `ExpectedTotal` and a new key.
6. Payment is **cash on delivery** only (`Payments.CashOnDelivery`); it may add a fee shown in the
   summary. Order numbers look like `RS-000123`. On success, clear the local cart state and show the
   order.

Checks that return 400 with one message per problem: a cart line with warnings, or a subtotal below
the store's minimum order.

### 5.7 Orders

`GET /order/history?PageNumber=1&PageSize=10` (newest first), `GET /order/{orderId}` (with the notes
the store wrote for the customer), `POST /order/{orderId}/cancel` (only while `IsCancellable`; else
409), `POST /order/{orderId}/reorder` (adds the products to the cart at today's prices, then open the
cart). The shop moves an order through Order Placed, Confirmed, Processing,
Delivering and Delivered (or Cancelled); show `StatusName` and `StatusHistory`
([order status changes](../mobile-order-status-api.md)).

### 5.8 Account

`GET`/`POST /customer/info` (profile; changing `Email` also needs the current `Password`),
`POST /customer/changepassword`, address book under `/customer/addresses`. Each address is a model with its values, field flags and
dropdown lists. `FullName` and `DistrictId` are always required; follow the `*Enabled` and
`*Required` flags for the rest. `AddressType` is 1 Home, 2 Office, 3 Other, and `0` in an id means
nothing chosen. You may post back the model you were given; `IsDefaultAddress: true` makes it the
default. Orders keep their own copy of the address, so editing or deleting one never changes a placed
order.

### 5.9 Static pages

`GET /topics` lists them; `GET /topics/{systemName}` or `GET /topics/sename/{seName}` returns one
(about, delivery, privacy and so on). The body is HTML.

## 6. Suggested build order

| Milestone | Content                                                                 |
| --------- | ----------------------------------------------------------------------- |
| 1         | HTTP client, `deviceId`, envelope, error handling; home                 |
| 2         | Menu, category / brand lists with paging and filters, search            |
| 3         | Product page with options and `attributechange`                         |
| 4         | Guest cart, coupon, wishlist                                            |
| 5         | Register, login, logout, token storage; guest cart merge                |
| 6         | Address book, directory                                                 |
| 7         | Checkout summary and confirm with idempotency; order history and detail |
| 8         | Cancel, reorder, profile, change password, topics, polish               |

## 7. Smoke test with curl

Replace `<id>` with any made-up device id. The calls are read-only except where marked.

```bash
BASE=https://rs-stationers-api.vercel.app/api/v1
curl -s "$BASE/home/sliders" -H "deviceId: <id>"
curl -s "$BASE/catalog/categories" -H "deviceId: <id>"
curl -s "$BASE/catalog/search?q=pen" -H "deviceId: <id>"
curl -s "$BASE/shoppingcart" -H "deviceId: <id>"
```

Signing in (use a test account the shop team gives you):

```bash
curl -s -X POST "$BASE/customer/login" -H "deviceId: <id>" -H "Content-Type: application/json" \
  -d '{"Data":{"Email":"you@example.com","Password":"...","Phone":null,"Otp":null,"ChoosenEmail":null,"PhoneEnabled":false,"RememberMe":false}}'
```

Placing an order (creates a real order, so use a test account only):

```bash
curl -s -X POST "$BASE/checkout/confirm" -H "deviceId: <id>" -H "Token: <token>" \
  -H "Idempotency-Key: $(uuidgen)" -H "Content-Type: application/json" \
  -d '{"Data":{"ShippingAddressId":1,"PaymentMethod":"Payments.CashOnDelivery","ShippingQuote":"<from the summary>"}}'
```

## 8. Questions and changes

- A field or endpoint looks wrong or missing: check the live Swagger UI first, then ask the backend
  team. This reference is generated from the same OpenAPI document, so they match.
- The API is versioned in the path (`/api/v1`). New optional fields can appear in responses at any
  time: ignore unknown response fields rather than failing on them.
- Behaviour behind each area (rules, limits, edge cases) is in the backend
  [README](../../README.md) sections Catalog, Product details and cart, Wishlist, Shipping,
  Checkout and orders, and Customer account.
