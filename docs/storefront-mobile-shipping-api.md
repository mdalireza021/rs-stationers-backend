# Storefront app: district-based shipping

For the storefront (customer) app team. It covers districts and areas, saved addresses, the shipping
quote, the checkout summary and placing the order. The examples are responses from this code, run on
a scratch database; lists and tokens are shortened.

> **Not live yet.** It goes live with a backend deployment that must be released together with the
> new app version (see [deployment.md](deployment.md#releasing-district-based-shipping)).

## 1. What changes for the app

**Breaking:** once the backend is deployed, an app build that does not send `ShippingQuote` cannot
place orders.

| #   | Change                                                          | What the app must do                                             |
| --- | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1   | `POST /checkout/confirm` requires `Data.ShippingQuote`          | Take it from the summary (or the quote) and send it back         |
| 2   | The district decides the shipping method and charge             | Remove any shipping method picker. `ShippingMethodId` is ignored |
| 3   | New `POST /checkout/shipping-quote`                             | Optional: show the delivery charge before the cart summary       |
| 4   | New field `ErrorCode` in some errors                            | Branch on `ErrorCode`, never on message text                     |
| 5   | Some address problems now answer 403, 404 or 422 instead of 400 | Handle the codes in [section 9](#9-errors)                       |
| 6   | A 400 or 409 from confirm can carry a new summary in `Data`     | Show it and let the customer confirm again                       |

The charge is one fixed amount per shipping method (for example Inside Dhaka tk 80, Outside Dhaka
tk 150). The area does not change it, and neither does the weight or the courier. Free delivery and
shipping discounts still apply on top. Placed orders never change when the store changes a charge.

## 2. Basics

Base URL: `https://rs-stationers-api.vercel.app/api/v1`

| Header            | Value                                                                       |
| ----------------- | --------------------------------------------------------------------------- |
| `deviceId`        | Every request. A guest's cart and quote belong to it                        |
| `Token`           | The raw customer token (not `Bearer`)                                       |
| `Content-Type`    | `application/json` when there is a body                                     |
| `Idempotency-Key` | Confirm only: 8 to 100 letters, digits, `-`, `_`, `:` or `.` (a UUID works) |

Every response is `{ "Data": ..., "Message": "...", "ErrorList": [...] }`, plus `ErrorCode` on the
errors that have one. A success has `ErrorList: [""]`, so **decide success by the HTTP status**.

| Method   | Path                                         | Use                                       | Auth                                |
| -------- | -------------------------------------------- | ----------------------------------------- | ----------------------------------- |
| `GET`    | `/directory/districts`                       | Districts                                 | none                                |
| `GET`    | `/directory/districts/{districtId}/cities`   | Areas of a district                       | none                                |
| `GET`    | `/directory/addressform`                     | Blank address form with the district list | none                                |
| `GET`    | `/district/getareasbydistrictid?districtId=` | Areas as dropdown entries                 | none                                |
| `GET`    | `/customer/addresses`                        | Saved addresses                           | `Token`                             |
| `GET`    | `/customer/addresses/{addressId}`            | One address                               | `Token`                             |
| `POST`   | `/customer/addresses`                        | Add                                       | `Token`                             |
| `PUT`    | `/customer/addresses/{addressId}`            | Edit                                      | `Token`                             |
| `DELETE` | `/customer/addresses/{addressId}`            | Delete                                    | `Token`                             |
| `POST`   | `/checkout/shipping-quote`                   | Delivery charge for an address (new)      | `Token`; guests if the store allows |
| `POST`   | `/checkout/summary`                          | Price the order                           | same                                |
| `POST`   | `/checkout/confirm`                          | Place the order                           | same                                |

A guest is a request without a `Token`. When the store does not allow guest checkout, all three
checkout calls answer 401.

## 3. Districts and areas

"Area" in the app is called `city` in some paths. Only places the store delivers to are listed.

### GET /directory/districts

```json
{
  "Data": [
    { "Id": 1, "Name": "Bagerhat" },
    { "Id": 14, "Name": "Dhaka" }
  ],
  "Message": "",
  "ErrorList": [""]
}
```

### GET /directory/districts/{districtId}/cities

```json
{
  "Data": [
    { "Id": 1, "Name": "Badda" },
    { "Id": 3, "Name": "Dhanmondi" }
  ],
  "Message": "",
  "ErrorList": [""]
}
```

An empty list means the district has no areas: send `AreaId: null`.

### GET /district/getareasbydistrictid?districtId=14

The same areas in dropdown shape. `Value` is a string; send ids as numbers.

```json
{
  "Data": {
    "AvailableAreas": [
      {
        "Disabled": false,
        "Group": null,
        "Selected": true,
        "Text": "Select Area",
        "Value": "0"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Badda",
        "Value": "1"
      }
    ]
  },
  "Message": "",
  "ErrorList": [""]
}
```

`districtId=0` returns only "Select Area".

| Status | `Message`          | When                                 |
| ------ | ------------------ | ------------------------------------ |
| 400    | Validation failed  | `districtId` missing or not a number |
| 404    | District not found | Unknown district                     |

## 4. Customer addresses

These endpoints did not change. Every field, the form flags and full examples are in
[mobile-address-api.md](mobile-address-api.md).

Request body of `POST` and `PUT` (`PUT` sends every field):

```json
{
  "Data": {
    "IsDefaultAddress": true,
    "AddressType": 1,
    "FullName": "Test Customer",
    "Email": null,
    "Phone": "+8801710000001",
    "CountryId": 19,
    "DistrictId": 14,
    "AreaId": 3,
    "StreetAddress": "House 12, Road 5",
    "ZipPostalCode": "1216"
  }
}
```

| Field                             | Type           | Notes                                        |
| --------------------------------- | -------------- | -------------------------------------------- |
| `IsDefaultAddress`                | bool           | `true` makes it the default                  |
| `AddressType`                     | number         | `1` Home, `2` Office, `3` Other              |
| `FullName`                        | string         | Required                                     |
| `Email`, `Phone`, `ZipPostalCode` | string or null | Required or hidden by the store's form flags |
| `CountryId`                       | number         | Only `19`                                    |
| `DistrictId`                      | number         | Required. Decides the delivery charge        |
| `AreaId`                          | number or null | Required when the district has areas         |
| `StreetAddress`                   | string or null | See the form flags                           |

The success response is the address model in `Data`, with `Id`, `DistrictName` and `AreaName`.
`GET /customer/addresses` returns `{ "Addresses": [...], "MaxAddresses": 10 }`; `DELETE` returns the
remaining list in the same shape.

```json
{
  "Data": null,
  "Message": "Validation failed",
  "ErrorList": [
    "Data.FullName is required",
    "Data.Phone is required",
    "Data.AreaId is required",
    "Data.StreetAddress is required"
  ]
}
```

| Status | When                                                          |
| ------ | ------------------------------------------------------------- |
| 400    | Invalid fields (one entry each)                               |
| 401    | `Token` missing or invalid                                    |
| 404    | No such address in this customer's book (no `ErrorCode` here) |

## 5. Shipping quote

### POST /checkout/shipping-quote

Says how an address would be delivered and at what charge. It needs no cart. Send **one** of:

| Field                    | Type   | Notes                                                               |
| ------------------------ | ------ | ------------------------------------------------------------------- |
| `Data.ShippingAddressId` | number | A saved address (signed-in customers only)                          |
| `Data.ShippingAddress`   | object | A whole, complete address, with the address book's fields and rules |

```json
{ "Data": { "ShippingAddressId": 1 } }
```

Success (200):

```json
{
  "Data": {
    "ShippingQuote": "eyJvIjoiY3VzdG9tZXI6MSIs...",
    "ExpiresAt": "2026-12-10T04:37:05.963Z",
    "ShippingMethodId": 1,
    "ShippingMethodName": "Inside Dhaka",
    "Description": null,
    "ShippingCharge": 80,
    "FormattedShippingCharge": "tk 80.00"
  },
  "Message": "",
  "ErrorList": [""]
}
```

| Field                                    | Notes                                                                                                                   |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `ShippingQuote`                          | Opaque signed text. Store it as it is; do not decode it                                                                 |
| `ExpiresAt`                              | UTC. The quote works for 15 minutes                                                                                     |
| `ShippingMethodId`, `ShippingMethodName` | The method of the address's district                                                                                    |
| `Description`                            | The store's text for the method, for example a delivery time. May be `null`                                             |
| `ShippingCharge`                         | The method's charge **before** free delivery and shipping discounts. The summary's `Shipping` is what the customer pays |

Errors: 400, 401, 403, 404, 422 and 503, as in [section 9](#9-errors).

```json
{
  "Data": null,
  "Message": "Delivery is not available for this district",
  "ErrorList": ["No shipping method is set for this district"],
  "ErrorCode": "SHIPPING_NOT_CONFIGURED"
}
```

## 6. Checkout summary

### POST /checkout/summary

Prices the caller's cart. Changes nothing.

```json
{
  "Data": {
    "ShippingAddressId": 1,
    "PaymentMethod": "Payments.CashOnDelivery"
  }
}
```

| Field                                    | Required | Notes                            |
| ---------------------------------------- | -------- | -------------------------------- |
| `ShippingAddressId` or `ShippingAddress` | yes, one | As in the quote                  |
| `BillingAddressId` or `BillingAddress`   | no       | Defaults to the delivery address |
| `PaymentMethod`                          | yes      | `Payments.CashOnDelivery`        |
| `CustomerNote`                           | no       | Up to 1,000 characters           |

Success (200):

```json
{
  "Data": {
    "Items": [
      {
        "ProductId": 1003,
        "ProductName": "Dust-Free Eraser",
        "ProductSeName": "dust-free-eraser",
        "Sku": "ER-DF",
        "PictureUrl": "https://placehold.co/150x150/fff9c4/333.png?text=Eraser",
        "AttributeInfo": "",
        "Attributes": [],
        "Quantity": 2,
        "UnitPrice": 15,
        "FormattedUnitPrice": "tk 15.00",
        "SubTotal": 30,
        "FormattedSubTotal": "tk 30.00",
        "Discount": 0,
        "FormattedDiscount": "tk 0.00"
      }
    ],
    "ShippingAddress": {
      "AddressType": 1,
      "FullName": "Test Customer",
      "Email": null,
      "Phone": "+8801710000001",
      "CountryId": 19,
      "CountryName": "Bangladesh",
      "DistrictId": 14,
      "DistrictName": "Dhaka",
      "AreaId": 3,
      "AreaName": "Dhanmondi",
      "StreetAddress": "House 12, Road 5",
      "ZipPostalCode": "1216"
    },
    "BillingAddress": { "...": "same fields" },
    "ShippingMethodId": 1,
    "ShippingMethodName": "Inside Dhaka",
    "IsFreeShipping": false,
    "PaymentMethod": "Payments.CashOnDelivery",
    "PaymentMethodName": "Cash on delivery",
    "CustomerNote": null,
    "SubTotal": 30,
    "FormattedSubTotal": "tk 30.00",
    "SubTotalDiscount": 0,
    "FormattedSubTotalDiscount": "tk 0.00",
    "Shipping": 80,
    "FormattedShipping": "tk 80.00",
    "PaymentMethodAdditionalFee": 0,
    "FormattedPaymentMethodAdditionalFee": "tk 0.00",
    "Discount": 0,
    "FormattedDiscount": "tk 0.00",
    "OrderTotal": 110,
    "FormattedOrderTotal": "tk 110.00",
    "Discounts": [],
    "ShippingQuote": "eyJvIjoiY3VzdG9tZXI6MSIs...",
    "ShippingQuoteExpiresAt": "2026-12-10T04:37:06.000Z"
  },
  "Message": "",
  "ErrorList": [""]
}
```

New fields: `ShippingQuote` and `ShippingQuoteExpiresAt`. Each summary returns a fresh quote, so
the app does not need the quote endpoint to place an order.

Errors: as the quote, plus 400 for an empty cart or a cart line that cannot be bought.

## 7. Placing the order

### POST /checkout/confirm

Headers: `deviceId`, `Token`, `Idempotency-Key`.

The summary's body, plus:

| Field           | Required    | Notes                                       |
| --------------- | ----------- | ------------------------------------------- |
| `ShippingQuote` | **yes**     | From the last summary                       |
| `ExpectedTotal` | recommended | The summary's `OrderTotal` the customer saw |

```json
{
  "Data": {
    "ShippingAddressId": 1,
    "PaymentMethod": "Payments.CashOnDelivery",
    "ShippingQuote": "eyJvIjoiY3VzdG9tZXI6MSIs...",
    "ExpectedTotal": 120
  }
}
```

Success (200), `Message: "Your order has been placed"`:

```json
{
  "Data": {
    "OrderId": 1,
    "CustomOrderNumber": "RS-000001",
    "CreatedOn": "2026-12-10T04:22:06.143Z",
    "OrderStatus": "Pending",
    "PaymentStatus": "Pending",
    "ShippingStatus": "NotYetShipped",
    "ShippingMethodName": "Inside Dhaka",
    "Shipping": 90,
    "FormattedShipping": "tk 90.00",
    "OrderTotal": 120,
    "FormattedOrderTotal": "tk 120.00",
    "...": "items, addresses, status history and the other totals, as GET /order/{orderId}"
  },
  "Message": "Your order has been placed",
  "ErrorList": [""]
}
```

If the quote does not hold, nothing is ordered:

```json
{
  "Data": { "...": "a new summary, with a new ShippingQuote" },
  "Message": "The shipping charge has changed",
  "ErrorList": ["Review the new shipping charge and confirm the order again"],
  "ErrorCode": "SHIPPING_PRICE_CHANGED"
}
```

- **`Data` has a new summary:** show it, tell the customer what changed, and confirm again with its
  `ShippingQuote` and `OrderTotal` when they tap again. Never confirm again automatically.
- **`Data` is `null`:** call the summary again first. This happens when the change lands while the
  order is being saved.

### Retrying and duplicate orders

- Create one `Idempotency-Key` when the customer starts placing an order, and keep it for retries
  after a timeout or a lost connection.
- A retry with the same key returns the order already placed. A newer `ShippingQuote` is allowed;
  every other field must be the same, including `ExpectedTotal`.
- The same key with a different body, after an order was placed, is a 422 (no `ErrorCode`). Use a new
  key for a new order.
- Limit: 10 confirms a minute per customer (429 with `Retry-After`).

## 8. Workflow

1. **Address:** load saved addresses. For a new one, load districts, then the district's areas;
   clear the area when the district changes.
2. **Auto selection:** the app chooses nothing. The district of the delivery address picks the method.
3. **Show the charge:** call the summary and show `ShippingMethodName` and `FormattedShipping`
   (`IsFreeShipping: true` means free). Before there is a cart, use the quote endpoint.
4. **Address changed** (another address, or an edit of its district or area): drop the old quote and
   call the summary again. Do the same when the cart or a coupon changes.
5. **Quote expiry:** the quote lasts 15 minutes. If the customer comes back after
   `ShippingQuoteExpiresAt`, call the summary again before showing "Place order". If confirm answers
   `SHIPPING_QUOTE_EXPIRED`, show the summary in `Data`.
6. **Sign-in:** a guest's quote belongs to the device. After signing in, call the summary again.
7. **Place the order** with the quote, `ExpectedTotal` and the `Idempotency-Key`.
8. **Delivery blocked** (422): show `Message`, keep the cart, and offer to change the address.

## 9. Errors

| `ErrorCode`                | HTTP | Meaning                                                     | App action                          |
| -------------------------- | ---- | ----------------------------------------------------------- | ----------------------------------- |
| `ADDRESS_NOT_FOUND`        | 404  | The saved address id is not in this customer's book         | Reload addresses and ask again      |
| `ADDRESS_ACCESS_DENIED`    | 403  | A guest sent a saved address id                             | Sign in, or send the whole address  |
| `INVALID_DISTRICT_AREA`    | 422  | Unknown district, or the area is not in it                  | Ask for district and area again     |
| `DISTRICT_INACTIVE`        | 422  | The store stopped delivering to the district                | Choose another address              |
| `AREA_INACTIVE`            | 422  | The store stopped delivering to the area                    | Choose another address              |
| `SHIPPING_NOT_CONFIGURED`  | 422  | No delivery method for the district                         | Block checkout, show `Message`      |
| `SHIPPING_METHOD_INACTIVE` | 422  | Delivery to the district is paused                          | Block checkout, show `Message`      |
| `SHIPPING_QUOTE_REQUIRED`  | 400  | Confirm without a quote                                     | Use the quote in `Data`             |
| `SHIPPING_QUOTE_INVALID`   | 400  | The quote is damaged or another customer's or device's      | Use the quote in `Data`             |
| `SHIPPING_QUOTE_EXPIRED`   | 409  | Older than 15 minutes                                       | Show the new summary, confirm again |
| `SHIPPING_PRICE_CHANGED`   | 409  | The charge changed                                          | Show the new charge, confirm again  |
| `SHIPPING_METHOD_CHANGED`  | 409  | The district has another method now, or the address changed | Show the new summary, confirm again |

Errors without `ErrorCode`:

| HTTP | When                                                                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------- |
| 400  | Invalid headers or form, empty cart, unbuyable cart line, order below the minimum                          |
| 401  | Invalid `Token`, or no `Token` while guest checkout is off                                                 |
| 409  | `ExpectedTotal` differs (new summary in `Data`), stock ran out, the cart changed, or a discount is used up |
| 422  | `Idempotency-Key` already used for another order                                                           |
| 429  | Too many confirms; wait `Retry-After` seconds                                                              |
| 503  | The store is closed or busy; retry with the same `Idempotency-Key`                                         |
