# Coupon API for the storefront mobile apps (Android and iOS)

For the Android and iOS development teams. It covers listing the coupons a customer can use,
applying a code, removing it, checking it, and how checkout and the order carry it. Everything here
is written from the implemented code and checked against a running build; no endpoint or field is
planned or invented.

Machine-readable versions: [`coupon-openapi.json`](coupon-openapi.json) and
[`rs-stationers-coupons.postman_collection.json`](rs-stationers-coupons.postman_collection.json). The
general storefront reference is [`../storefront-api/`](../storefront-api/README.md).

> **Availability.** The coupon routes are live on production since 2026-12-12 (`deploy-2026-12-12`).

## 1. Base URL and version

| Item        | Value                                               |
| ----------- | --------------------------------------------------- |
| Base URL    | `https://rs-stationers-api.vercel.app/api/v1`       |
| API version | `v1`, part of the path. There is no version header. |
| Coupon base | `{baseUrl}/storefront`                              |
| Content     | `application/json`, UTF-8                           |

## 2. Authentication

Coupons are for **signed-in customers only**. A guest (no `Token`) gets `401` on every coupon route
and cannot use a coupon at checkout. Show "Sign in to use a coupon".

- Sign in with `POST /customer/login` (see the storefront reference). It returns `Data.Token`.
- Send the raw token in the `Token` header: **no `Bearer` prefix**.
- A missing, invalid or expired token answers `401`:

```json
{ "Data": null, "Message": "Unauthorized", "ErrorList": ["Unauthorized"] }
```

## 3. Required headers

| Header            | Required                 | Value                                                                                   |
| ----------------- | ------------------------ | --------------------------------------------------------------------------------------- |
| `deviceId`        | every request            | 1 to 128 characters of letters, digits, `.`, `_`, `:`, `-`. One per install, kept.      |
| `Token`           | every coupon request     | The customer's token, raw.                                                              |
| `Content-Type`    | requests with a body     | `application/json`                                                                      |
| `Idempotency-Key` | `POST /checkout/confirm` | 8 to 100 characters: letters, digits, `-`, `_`, `:`, `.` (a UUID works). New per order. |

## 4. Response envelope

Storefront routes use the mobile envelope, in **PascalCase**, for success and for errors alike. The
HTTP status is real: do not rely on the body alone.

Success:

```json
{ "Data": {}, "Message": "Request completed successfully", "ErrorList": [""] }
```

Error:

```json
{
  "Data": null,
  "Message": "The order is below this coupon’s minimum",
  "ErrorList": ["Add tk 50.00 more to reach the tk 300.00 minimum"],
  "ErrorCode": "COUPON_MINIMUM_ORDER_NOT_MET"
}
```

| Field       | Type            | Meaning                                                                                        |
| ----------- | --------------- | ---------------------------------------------------------------------------------------------- |
| `Data`      | object or null  | The result; always `null` on an error (except the checkout total-changed `409`, see 9.4).      |
| `Message`   | string          | A short title, written for the customer. Safe to show.                                         |
| `ErrorList` | array of string | The detail, also written for the customer. `ErrorList[0]` is the line to show under the title. |
| `ErrorCode` | string          | Present on coupon refusals and some other business errors. **Branch on this, not on text.**    |

All amounts in the coupon responses are JSON **numbers in taka** (for example `162.5`), worked out
by the server. The app must never calculate a discount itself and must never send one.

## 5. Endpoint summary

| #   | Method   | Path                                   | Purpose                                                        | Saves anything? |
| --- | -------- | -------------------------------------- | -------------------------------------------------------------- | --------------- |
| 1   | `GET`    | `/storefront/coupons/available`        | Coupons the customer may be shown                              | No              |
| 2   | `POST`   | `/storefront/checkout/validate-coupon` | Price the cart with a code, **without keeping it**             | No              |
| 3   | `POST`   | `/storefront/checkout/apply-coupon`    | Price the cart with a code and **keep the code with the cart** | Yes             |
| 4   | `GET`    | `/storefront/checkout/coupon`          | The applied coupon, checked again against the cart now         | No              |
| 5   | `DELETE` | `/storefront/checkout/coupon`          | Remove the applied coupon                                      | Yes             |

Apply and validate are limited to **20 requests a minute per customer** (against guessing codes).
Over the limit the answer is `429` with a `Retry-After` header (seconds). Do not retry in a loop.

## 6. Enums

| Enum                 | Values                                                     |
| -------------------- | ---------------------------------------------------------- |
| `DiscountType`       | `PERCENTAGE`, `FIXED_AMOUNT`, `FREE_SHIPPING`              |
| `ApplicabilityScope` | `ALL_PRODUCTS`, `SPECIFIC_PRODUCTS`, `SPECIFIC_CATEGORIES` |

`DiscountValue` is a **percent** for `PERCENTAGE`, **taka** for `FIXED_AMOUNT` and `0` for
`FREE_SHIPPING`.

## 7. Endpoints

### 7.1 Available coupons

`GET /storefront/coupons/available` — `200`.

Returns the coupons that are **public**, running now, open to this customer and not used up, soonest
ending first, **at most 50**. A customer sees only coupons that they may use: coupons for other
customers, first-order coupons for a customer who has ordered, and coupons whose uses are all taken
are left out. Other customers' data, limits and counts are never exposed.

A listed coupon can still be refused for what is in the cart (minimum, products). A coupon that is
**not public** still works when its code is typed, but never appears here.

There is **no pagination**: the list is short by design (at most 50) and comes in one response. There
are no query parameters.

```json
{
  "Data": {
    "Items": [
      {
        "CouponCode": "EID25",
        "Name": "Eid sale",
        "Description": "25% off, up to tk 200",
        "DiscountType": "PERCENTAGE",
        "DiscountValue": 25,
        "MinimumOrderAmount": 300,
        "MaximumDiscountAmount": 200,
        "ExpiresAt": "2027-12-31T17:59:59.999Z",
        "FirstOrderOnly": false,
        "ApplicabilityScope": "ALL_PRODUCTS"
      },
      {
        "CouponCode": "FREESHIP",
        "Name": "Free delivery",
        "Description": null,
        "DiscountType": "FREE_SHIPPING",
        "DiscountValue": 0,
        "MinimumOrderAmount": 0,
        "MaximumDiscountAmount": null,
        "ExpiresAt": null,
        "FirstOrderOnly": false,
        "ApplicabilityScope": "ALL_PRODUCTS"
      }
    ]
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

| Field                   | Type         | Nullable | Description                                                        |
| ----------------------- | ------------ | -------- | ------------------------------------------------------------------ |
| `CouponCode`            | string       | no       | The code to send to apply. Shown as the administrator wrote it.    |
| `Name`                  | string       | no       | Title to show.                                                     |
| `Description`           | string       | yes      | Details to show.                                                   |
| `DiscountType`          | enum         | no       |                                                                    |
| `DiscountValue`         | number       | no       | Percent, taka, or `0` for free delivery.                           |
| `MinimumOrderAmount`    | number       | no       | Taka; `0` for none. Compared with the cart's merchandise subtotal. |
| `MaximumDiscountAmount` | number       | yes      | Taka cap of a percentage coupon; `null` for none.                  |
| `ExpiresAt`             | string (UTC) | yes      | ISO 8601; `null` never expires.                                    |
| `FirstOrderOnly`        | boolean      | no       | Only for a customer's first order.                                 |
| `ApplicabilityScope`    | enum         | no       | Which products it covers (see section 8).                          |

An empty result is `"Items": []`. A guest gets `401`.

### 7.2 Validate a coupon (check only)

`POST /storefront/checkout/validate-coupon` — `200`. Prices the cart with the code **and saves
nothing**. Use it to preview.

Body:

```json
{ "Data": { "CouponCode": "eid25", "ShippingAddressId": 1 } }
```

| Field                    | Type            | Required | Rules                                                                                           |
| ------------------------ | --------------- | -------- | ----------------------------------------------------------------------------------------------- |
| `Data.CouponCode`        | string          | **yes**  | 1 to 50 characters. Any letter case; spaces around it are ignored.                              |
| `Data.ShippingAddressId` | integer or null | no       | An address of this customer's address book. Left out or `null`: the customer's default address. |

Nothing else is accepted: do **not** send prices, totals or discounts. A property that is not listed
is refused with `400`.

Success: a [discount breakdown](#76-discount-breakdown-object) (section 7.6). Errors: section 10.

### 7.3 Apply a coupon

`POST /storefront/checkout/apply-coupon` — `200`. Same body and same answer as validate, and in
addition **keeps the code with the customer's cart**. From then on `POST /checkout/summary` and
`POST /checkout/confirm` use that code when they carry no `CouponCode` of their own, until it is
removed or an order spends it.

Request:

```json
{ "Data": { "CouponCode": "EID25", "ShippingAddressId": 1 } }
```

Response `200` (cart: 2 × tk 200 pen and 1 × tk 250 pen; 25% coupon; delivery tk 60):

```json
{
  "Data": {
    "Applied": true,
    "CouponCode": "EID25",
    "Name": "Eid sale",
    "Description": "25% off, up to tk 200",
    "DiscountType": "PERCENTAGE",
    "DiscountValue": 25,
    "ExpiresAt": "2027-12-31T17:59:59.999Z",
    "SubTotal": 650,
    "EligibleSubTotal": 650,
    "DiscountAmount": 162.5,
    "ShippingDiscount": 0,
    "ShippingCharge": 60,
    "ShippingPending": false,
    "TaxAmount": 0,
    "PaymentFee": 0,
    "PayableAmount": 547.5,
    "Items": [
      {
        "VariantId": 1,
        "ProductId": 1,
        "Quantity": 2,
        "LineSubTotal": 400,
        "DiscountAmount": 100,
        "Eligible": true
      },
      {
        "VariantId": 2,
        "ProductId": 2,
        "Quantity": 1,
        "LineSubTotal": 250,
        "DiscountAmount": 62.5,
        "Eligible": true
      }
    ],
    "CouponError": null
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

- Applying a second code **replaces** the first. An order takes one coupon.
- Applying the same code twice is harmless.
- When the coupon is refused nothing is saved and the previously applied code (if any) stays.
- Disable the Apply button while the request runs, so a double tap sends one request.

### 7.4 The applied coupon, checked again

`GET /storefront/checkout/coupon` — `200`. Re-prices the cart **as it is now** with the code that is
saved on the cart, using the current prices, cart and address. Call it after any change of cart or
address (section 9).

Query parameter:

| Parameter           | Type    | Required | Notes                                                                             |
| ------------------- | ------- | -------- | --------------------------------------------------------------------------------- |
| `ShippingAddressId` | integer | no       | As above; the default address when left out. Unknown id: `404 ADDRESS_NOT_FOUND`. |

Three outcomes, all `200`:

1. **No coupon applied:** `Applied: false`, `CouponCode: null`, the cart's plain amounts.
2. **Coupon still works:** `Applied: true` with the amounts of 7.3.
3. **Coupon no longer works** (for example the cart fell below the minimum): the coupon **stays
   applied** but earns nothing. `Applied: false`, `CouponCode` still holds the code, the amounts are
   the cart's **without** a discount, and `CouponError` says why:

```json
{
  "Data": {
    "Applied": false,
    "CouponCode": "EID25",
    "Name": null,
    "Description": null,
    "DiscountType": null,
    "DiscountValue": null,
    "ExpiresAt": null,
    "SubTotal": 250,
    "EligibleSubTotal": 0,
    "DiscountAmount": 0,
    "ShippingDiscount": 0,
    "ShippingCharge": 60,
    "ShippingPending": false,
    "TaxAmount": 0,
    "PaymentFee": 0,
    "PayableAmount": 310,
    "Items": [
      {
        "VariantId": 2,
        "ProductId": 2,
        "Quantity": 1,
        "LineSubTotal": 250,
        "DiscountAmount": 0,
        "Eligible": false
      }
    ],
    "CouponError": {
      "Code": "COUPON_MINIMUM_ORDER_NOT_MET",
      "Message": "Add tk 50.00 more to reach the tk 300.00 minimum"
    }
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

Show the `CouponError.Message` and offer **Remove** (7.5). Do not silently drop the coupon: the
customer should see why. `CouponError.Code` is one of the codes of section 10.

An **empty cart** cannot be priced: the answer is `400` with `"Message": "Your shopping cart is empty"`.

### 7.5 Remove the coupon

`DELETE /storefront/checkout/coupon` — `200`. Takes the saved code off the cart and returns the
amounts **without** it. Removing when none is applied is fine and answers the same way.

Query parameter: `ShippingAddressId` (optional, as in 7.4).

```json
{
  "Data": {
    "Applied": false,
    "CouponCode": null,
    "Name": null,
    "Description": null,
    "DiscountType": null,
    "DiscountValue": null,
    "ExpiresAt": null,
    "SubTotal": 250,
    "EligibleSubTotal": 0,
    "DiscountAmount": 0,
    "ShippingDiscount": 0,
    "ShippingCharge": 60,
    "ShippingPending": false,
    "TaxAmount": 0,
    "PaymentFee": 0,
    "PayableAmount": 310,
    "Items": [
      {
        "VariantId": 2,
        "ProductId": 2,
        "Quantity": 1,
        "LineSubTotal": 250,
        "DiscountAmount": 0,
        "Eligible": false
      }
    ],
    "CouponError": null
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

When the cart cannot be priced as it is (for example it is empty), the coupon is still removed and
`Data` is **`null`**. After a remove, read the checkout totals again from the server.

### 7.6 Discount breakdown object

Returned by validate, apply, the applied-coupon read and remove.

| Field              | Type         | Nullable | Description                                                                                        |
| ------------------ | ------------ | -------- | -------------------------------------------------------------------------------------------------- |
| `Applied`          | boolean      | no       | `true` when a coupon is in these amounts.                                                          |
| `CouponCode`       | string       | yes      | The code. Also set when `Applied` is `false` and `CouponError` explains.                           |
| `Name`             | string       | yes      | Coupon title.                                                                                      |
| `Description`      | string       | yes      |                                                                                                    |
| `DiscountType`     | enum         | yes      |                                                                                                    |
| `DiscountValue`    | number       | yes      | Percent, taka, or `0`.                                                                             |
| `ExpiresAt`        | string (UTC) | yes      |                                                                                                    |
| `SubTotal`         | number       | no       | Merchandise total of the cart at today's prices, before any discount.                              |
| `EligibleSubTotal` | number       | no       | The part of `SubTotal` the coupon covers. `0` with no coupon.                                      |
| `DiscountAmount`   | number       | no       | Taka off the items.                                                                                |
| `ShippingDiscount` | number       | no       | Taka off delivery (free-shipping coupons).                                                         |
| `ShippingCharge`   | number       | yes      | What delivery costs **after** discounts. `null` while there is no address (see `ShippingPending`). |
| `ShippingPending`  | boolean      | no       | `true`: no delivery address yet; the delivery charge is unknown and **not** in `PayableAmount`.    |
| `TaxAmount`        | number       | no       | `0`: the store charges no tax. Show a tax row only if it is above 0.                               |
| `PaymentFee`       | number       | no       | The payment method's extra fee (`0` for cash on delivery).                                         |
| `PayableAmount`    | number       | no       | The amount to pay: `SubTotal − DiscountAmount + ShippingCharge + TaxAmount + PaymentFee`.          |
| `Items`            | array        | no       | One entry per cart line, in cart order (below).                                                    |
| `CouponError`      | object       | yes      | Why the applied coupon no longer works: `{ Code: string, Message: string }`; otherwise `null`.     |

`Items[]`:

| Field            | Type    | Description                                                            |
| ---------------- | ------- | ---------------------------------------------------------------------- |
| `VariantId`      | integer | The cart line's variant.                                               |
| `ProductId`      | integer | Its product.                                                           |
| `Quantity`       | integer |                                                                        |
| `LineSubTotal`   | number  | Price × quantity, before discount.                                     |
| `DiscountAmount` | number  | This line's share of `DiscountAmount`. The shares add up to the total. |
| `Eligible`       | boolean | Whether the coupon covers this line.                                   |

Worked example. Cart: 2 × tk 100 and 1 × tk 250.50 (`SubTotal` 450.50). Coupon `EID10`: 10%, no cap.
`DiscountAmount` = 45.05 (20.00 on the pens, 25.05 on the book). Delivery tk 60.
`PayableAmount` = 450.50 − 45.05 + 60 = **465.45**. With a free-shipping coupon and the same cart:
`DiscountAmount` 0, `ShippingDiscount` 60, `ShippingCharge` 0, `PayableAmount` 450.50.

## 8. Product and category eligibility

- `ApplicabilityScope` in the list tells the customer what a coupon covers: `ALL_PRODUCTS`,
  `SPECIFIC_PRODUCTS` (only some products) or `SPECIFIC_CATEGORIES` (only products in some
  categories, subcategories included). The API does **not** return the product or category names;
  show a general hint ("Selected products", "Selected categories").
- **Which cart lines count is decided per line by the server**: `Items[].Eligible` in every
  breakdown. Show the discount against the eligible lines, and make it clear that other lines get
  none. `EligibleSubTotal` is the sum of the eligible lines.
- The minimum order amount is compared with the **whole cart's** merchandise subtotal, and the
  discount is computed on the **eligible** part.
- If no cart line is eligible the coupon is refused with `COUPON_PRODUCT_NOT_ELIGIBLE`.
- A coupon for chosen customers is invisible to everyone else, and typing its code answers
  `COUPON_CUSTOMER_NOT_ELIGIBLE`.

## 9. Integration behavior

### 9.1 Mobile integration workflow

1. **Checkout screen opens.** If the customer is signed in, `GET /storefront/checkout/coupon`
   (with the chosen `ShippingAddressId`) to show a coupon that is already applied, and
   `GET /storefront/coupons/available` for the "available coupons" list.
2. **Customer picks or types a code.** `POST /storefront/checkout/apply-coupon`. Show the success
   message and the breakdown, or the refusal (section 10).
3. **Show the totals from the server.** Read the checkout totals again with
   `POST /checkout/summary` (it uses the applied code on its own) and show the summary's
   `OrderTotal` as the order total. The breakdown's `PayableAmount` and the summary's `OrderTotal`
   describe the same amount.
4. **Cart, address or shipping changes** (9.2, 9.3): re-check with `GET /storefront/checkout/coupon`.
5. **Remove** calls `DELETE /storefront/checkout/coupon`, then read the totals again.
6. **Place the order** with `POST /checkout/confirm`, sending the summary's `OrderTotal` as
   `ExpectedTotal` and a fresh `Idempotency-Key` (9.4).

### 9.2 Cart update behavior

The coupon is kept on the customer's cart. Adding, removing or changing the quantity of a cart line
**does not remove the coupon**, and the cart endpoints themselves do not return coupon data. After
any cart change that the customer can see on the checkout screen, call
`GET /storefront/checkout/coupon`:

- The discount is recomputed from today's prices and quantities; never reuse an old `DiscountAmount`.
- If the cart no longer qualifies (below the minimum, no eligible product), the answer carries
  `CouponError`. Show it and offer Remove.
- If an item's price or the coupon itself changed, the new amounts are in the response.
- The saved coupon is also checked by `POST /checkout/summary` and `POST /checkout/confirm`.

### 9.3 Shipping update behavior

Delivery is priced from the **delivery address's district**; the customer does not choose a method.
When the customer picks another saved address, call `GET /storefront/checkout/coupon` with that
`ShippingAddressId`:

- `ShippingCharge` and `PayableAmount` change with the district's charge.
- A free-shipping coupon discounts whatever the new charge is (`ShippingDiscount`).
- With no address (no default address either), `ShippingPending` is `true`, `ShippingCharge` is
  `null` and `PayableAmount` leaves delivery out. A free-shipping coupon is accepted but shows
  `ShippingDiscount: 0` until an address gives delivery a charge to remove. If delivery is already
  free (charge 0), a free-shipping coupon is refused as `COUPON_NOT_APPLICABLE`.
- A new address that cannot be delivered to is refused by checkout with its own `ErrorCode`.
- An address id that is not in the customer's address book answers `404`,
  `"ErrorCode": "ADDRESS_NOT_FOUND"`.

### 9.4 Checkout synchronization

Checkout reads the coupon from the server every time and never trusts the app:

- `POST /checkout/summary` and `POST /checkout/confirm` take an optional `Data.CouponCode`:
  - **left out:** the code saved by apply is used;
  - **a code:** that code is used for this request;
  - **`""` (empty string):** the saved code is left out for this request.
- The summary shows the coupon in `Data.Discounts` (`Name`, `CouponCode`, `Amount`,
  `FormattedAmount`), the item discount in `SubTotalDiscount`, delivery in `Shipping` and the total
  in `OrderTotal`. Example for the cart of 7.3: `SubTotal` 650, `SubTotalDiscount` 162.5,
  `Shipping` 60, `OrderTotal` 547.5, `Discounts` `[ { "Name": "Eid sale", "CouponCode": "EID25",
"Amount": 162.5, "FormattedAmount": "tk 162.50" } ]`.
- A coupon that no longer works makes the **summary and confirm refuse** with the `COUPON_*`
  `ErrorCode` (section 10). Nothing is placed. Tell the customer, offer Remove, and read the totals
  again.
- `POST /checkout/confirm` accepts `Data.ExpectedTotal` (the `OrderTotal` the customer saw). When
  today's total differs, nothing is placed and the answer is `409` with the new summary in `Data`:
  show the new total and ask the customer to confirm again.
- The coupon use is **reserved when the order is placed** and spent when it is delivered or paid.
  A retry of the same confirm request (same `Idempotency-Key` and body) returns the order already
  placed and takes **one** use, not two.
- If the coupon was edited by an administrator while the customer was checking out, confirm answers
  `COUPON_NOT_APPLICABLE` ("The coupon changed during checkout; review the order again"). Read the
  totals again and let the customer confirm.
- On success the order holds a **snapshot** of the coupon and its discount. Later edits to the coupon
  never change a placed order. The order response (`POST /checkout/confirm`, order details) carries
  `SubTotalDiscount`, `Shipping`, `OrderTotal` and `Discounts` in the same shape as the summary.
  The coupon is removed from the cart once an order spends it.
- A first-order coupon, a limit or the customer's own limit can also be refused at confirm if another
  order took the last use meanwhile: `COUPON_USAGE_LIMIT_REACHED`,
  `COUPON_CUSTOMER_USAGE_LIMIT_REACHED` or `COUPON_ALREADY_USED`. Nothing is placed.

## 10. Coupon error codes

A refused coupon answers with the HTTP status below and `ErrorCode` set. `Message` and
`ErrorList[0]` are customer-ready text; **the codes are the contract, the wording may be improved**.

| HTTP | `ErrorCode`                           | `Message`                                        | Typical `ErrorList[0]`                             | Meaning                                                                                                                                                                      |
| ---- | ------------------------------------- | ------------------------------------------------ | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 404  | `COUPON_NOT_FOUND`                    | `Coupon not found`                               | `Check the code and try again`                     | No such coupon, or it is a draft or archived. Not told apart on purpose.                                                                                                     |
| 422  | `COUPON_INACTIVE`                     | `This coupon is not active`                      | `It has been switched off`                         | Switched off by the store.                                                                                                                                                   |
| 422  | `COUPON_NOT_STARTED`                  | `This coupon cannot be used yet`                 | `Try again once it starts`                         | Its start date has not come.                                                                                                                                                 |
| 422  | `COUPON_EXPIRED`                      | `This coupon has expired`                        |                                                    | Its end date has passed.                                                                                                                                                     |
| 409  | `COUPON_USAGE_LIMIT_REACHED`          | `This coupon has no uses left`                   |                                                    | The total limit is used up.                                                                                                                                                  |
| 409  | `COUPON_CUSTOMER_USAGE_LIMIT_REACHED` | `You have no uses of this coupon left`           |                                                    | The customer used it as often as it allows.                                                                                                                                  |
| 409  | `COUPON_ALREADY_USED`                 | `You have already used this coupon`              | `It can be used once`                              | The customer's one use is taken.                                                                                                                                             |
| 422  | `COUPON_MINIMUM_ORDER_NOT_MET`        | `The order is below this coupon’s minimum`       | `Add tk 50.00 more to reach the tk 300.00 minimum` | The cart is below the minimum order amount.                                                                                                                                  |
| 422  | `COUPON_CUSTOMER_NOT_ELIGIBLE`        | `This coupon is not available to you`            | `This coupon is for other customers`               | Chosen customers only, or a first-order coupon for a returning customer.                                                                                                     |
| 422  | `COUPON_PRODUCT_NOT_ELIGIBLE`         | `No item in your cart qualifies for this coupon` | `This coupon covers other products`                | No cart line is covered.                                                                                                                                                     |
| 422  | `COUPON_NOT_APPLICABLE`               | `This coupon cannot be applied to this order`    |                                                    | Anything else: it would take nothing off (for example free delivery when delivery is already free), two different codes were sent, or the coupon was edited during checkout. |

Other errors on these routes:

| HTTP | `ErrorCode`         | `Message` (example)           | When                                                                                               |
| ---- | ------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------- |
| 400  | none                | `Validation failed`           | Bad body, for example `CouponCode` empty: `ErrorList` = `["Data.CouponCode should not be empty"]`. |
| 400  | none                | `Your shopping cart is empty` | Apply, validate or read with an empty cart. A line that cannot be bought is also a `400`.          |
| 401  | none                | `Unauthorized`                | No or invalid `Token`.                                                                             |
| 404  | `ADDRESS_NOT_FOUND` | `Address not found`           | `ShippingAddressId` is not in the customer's address book.                                         |
| 429  | none                | `Too many requests…`          | Over 20 apply or validate requests a minute. Read `Retry-After`.                                   |

Examples:

```json
{
  "Data": null,
  "Message": "Coupon not found",
  "ErrorList": ["Check the code and try again"],
  "ErrorCode": "COUPON_NOT_FOUND"
}
```

```json
{
  "Data": null,
  "Message": "This coupon cannot be used yet",
  "ErrorList": ["Try again once it starts"],
  "ErrorCode": "COUPON_NOT_STARTED"
}
```

```json
{
  "Data": null,
  "Message": "This coupon is not active",
  "ErrorList": ["It has been switched off"],
  "ErrorCode": "COUPON_INACTIVE"
}
```

```json
{
  "Data": null,
  "Message": "No item in your cart qualifies for this coupon",
  "ErrorList": ["This coupon covers other products"],
  "ErrorCode": "COUPON_PRODUCT_NOT_ELIGIBLE"
}
```

```json
{
  "Data": null,
  "Message": "This coupon is not available to you",
  "ErrorList": ["This coupon is for other customers"],
  "ErrorCode": "COUPON_CUSTOMER_NOT_ELIGIBLE"
}
```

```json
{
  "Data": null,
  "Message": "You have already used this coupon",
  "ErrorList": ["It can be used once"],
  "ErrorCode": "COUPON_ALREADY_USED"
}
```

## 11. HTTP status codes

| Status | Used for                                                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `200`  | Every successful coupon call (apply, validate, read, remove, list).                                                                 |
| `400`  | Invalid request, empty cart, or an unbuyable cart line.                                                                             |
| `401`  | Missing or invalid `Token` (including every guest call).                                                                            |
| `404`  | `COUPON_NOT_FOUND`, `ADDRESS_NOT_FOUND`.                                                                                            |
| `409`  | Usage limits (`COUPON_USAGE_LIMIT_REACHED`, `…CUSTOMER_USAGE_LIMIT_REACHED`, `COUPON_ALREADY_USED`); also checkout's changed total. |
| `422`  | The coupon exists but does not fit this customer, cart or time.                                                                     |
| `429`  | Rate limit. Wait `Retry-After` seconds.                                                                                             |
| `5xx`  | Server problem. Show a general error and let the customer retry.                                                                    |

A dropped connection is not an HTTP status: show "No connection" and let the customer retry. Apply
is safe to repeat; confirm is safe to repeat only with the **same** `Idempotency-Key`.

## 12. Client rules (summary)

1. Never calculate a discount, a total or a shipping charge on the device; show the server's.
2. Never send prices, totals or discounts; send only the code (and the address id).
3. Branch on `ErrorCode`, show `Message` and `ErrorList[0]`.
4. Block repeat taps while a coupon request runs.
5. Re-check with `GET /storefront/checkout/coupon` after a cart or address change; read the checkout
   summary again after apply and remove.
6. Treat `CouponError` as "coupon applied but not working": show why and offer Remove.
7. Treat `ShippingPending: true` as "delivery not priced yet".
8. A guest sees "Sign in to use a coupon" and no coupon calls are made.
