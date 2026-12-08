# Admin address API changes

For the admin app team: everything needed to implement the new address model and the address
settings. The examples are real responses from the new code, run on a test database.

> **Not live yet.** `https://rs-stationers-api.vercel.app` behaves the old way until the backend is
> deployed. Build against this document and release the app together with the backend.

## Before you start

Base URL: `https://rs-stationers-api.vercel.app/api/v1`

| Header         | Value                                                        |
| -------------- | ------------------------------------------------------------ |
| `deviceId`     | Every request                                                |
| `Token`        | The signed-in administrator's token, as today (not `Bearer`) |
| `Content-Type` | `application/json` when there is a body                      |

Admin responses are `{ "success", "message", "data", "timestamp" }`. Errors have `success: false`,
`statusCode`, `path` and an `errors` list. A missing or expired token is a `401`; an account without
the permission is a `403`.

## 1. New: address settings screen

`GET` and `PUT /admin/settings/address` (permission `ManageSettings`).

`GET` response:

```json
{
  "success": true,
  "message": "Address settings",
  "data": {
    "addressEmailEnabled": true,
    "addressEmailRequired": false,
    "addressPhoneEnabled": true,
    "addressPhoneRequired": true,
    "addressCountryEnabled": true,
    "addressZipEnabled": true,
    "addressZipRequired": false,
    "addressStreetRequired": true,
    "addressMaxPerCustomer": 10
  },
  "timestamp": "2026-12-08T07:19:58.866Z"
}
```

The `PUT` body is the `data` object above with **all nine** settings. It returns the saved values in
the same shape, with `message: "Address settings saved"`. The values shown are the defaults.

A bad value is refused:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-08T07:19:58.918Z",
  "path": "/api/v1/admin/settings/address",
  "errors": ["addressMaxPerCustomer must not be less than 1"]
}
```

| Setting                                       | What it does                                          |
| --------------------------------------------- | ----------------------------------------------------- |
| `addressEmailEnabled`, `addressEmailRequired` | Show the email field; require it                      |
| `addressPhoneEnabled`, `addressPhoneRequired` | Show the phone field; require it                      |
| `addressCountryEnabled`                       | Show the country in the storefront app's address form |
| `addressZipEnabled`, `addressZipRequired`     | Show the zip code field; require it                   |
| `addressStreetRequired`                       | Require the street address                            |
| `addressMaxPerCustomer`                       | Addresses a customer can keep, 1 to 50                |

- A field that is not shown is never required, and its value is not saved. In the screen, disable the
  "required" switch while its "enabled" switch is off.
- Lowering the limit keeps existing addresses and only blocks new ones.
- Changes apply to the next request. They also apply to the admin's own address forms below, so read
  these settings to decide which fields those forms show and require.

## 2. Changed: customer addresses

`GET|POST /admin/customers/{customerId}/addresses` and
`GET|PUT|DELETE /admin/customers/{customerId}/addresses/{addressId}` (permission `ManageCustomers`).
`GET /admin/customers/{customerId}` returns the same objects in `addresses`.

| Before                              | Now                                            |
| ----------------------------------- | ---------------------------------------------- |
| `firstName`, `lastName`             | `fullName` (required)                          |
| `area` (typed text)                 | removed; use `streetAddress`                   |
| none                                | `addressType`: `1` Home, `2` Office, `3` Other |
| none                                | `isDefaultAddress`                             |
| `phone`, `streetAddress` always set | may be `null`, depending on the settings       |

`cityId` keeps its name here (the storefront app calls it `AreaId`).

Request body for `POST` and `PUT` (`PUT` replaces the whole address):

```json
{
  "isDefaultAddress": true,
  "addressType": 2,
  "fullName": "Jane Doe",
  "email": "jane@example.com",
  "phone": "+8801700000000",
  "districtId": 14,
  "cityId": 6,
  "streetAddress": "House 12, Road 5",
  "zipPostalCode": "1216"
}
```

- `fullName` and `districtId` are required; `cityId` too when the district has cities, otherwise send
  `null` (not `0`).
- `isDefaultAddress: true` makes it the customer's default. `false` leaves the default as it is.
- Do not send `countryId`, `firstName`, `lastName` or `area`: unknown fields are a 400.
- District and city lists: `GET /admin/directory/districts` and
  `GET /admin/directory/districts/{districtId}/cities`. Offer only published entries.

`POST` response (`201`). `PUT` returns the same shape with `200`:

```json
{
  "success": true,
  "message": "Address added",
  "data": {
    "addressId": 2,
    "isDefaultAddress": true,
    "addressType": 2,
    "fullName": "Jane Doe",
    "streetAddress": "House 12, Road 5",
    "email": "jane@example.com",
    "phone": "+8801700000000",
    "districtId": 14,
    "cityId": 6,
    "zipPostalCode": "1216",
    "createdAt": "2026-12-08T07:19:58.927Z"
  },
  "timestamp": "2026-12-08T07:19:58.963Z"
}
```

The list (`GET .../addresses`) returns an array of these objects in `data`, oldest first.

Validation error (`400`); show each entry of `errors`:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-08T07:19:58.990Z",
  "path": "/api/v1/admin/customers/1/addresses/2",
  "errors": [
    "addressType must be 1 (Home), 2 (Office) or 3 (Other)",
    "phone must be 7 to 15 digits, optionally starting with +",
    "cityId is required"
  ]
}
```

| Status | When                                                  |
| ------ | ----------------------------------------------------- |
| `201`  | Added (`POST`)                                        |
| `200`  | Read, saved or deleted                                |
| `400`  | A rule is broken; `errors` lists each problem         |
| `404`  | No such customer or address                           |
| `409`  | The address book is full, or the customer was deleted |

## 3. Changed: orders

- **Order details:** `shippingAddress` and `billingAddress` have `addressType`, `fullName`, `email`,
  `phone`, `districtId`, `districtName`, `cityId`, `cityName`, `streetAddress`, `zipPostalCode`.

```json
{
  "shippingAddress": {
    "addressType": 1,
    "fullName": "Test Customer 1",
    "streetAddress": "House 12, Road 5",
    "email": null,
    "phone": "+8801700000001",
    "districtId": 14,
    "districtName": "Dhaka",
    "cityId": 6,
    "cityName": "Mirpur",
    "zipPostalCode": "1216"
  }
}
```

- **Order list and dashboard latest orders:** `phone` may be `null`. `customerName` is unchanged.
- **Edit addresses** (`PUT /admin/orders/{orderId}/addresses`): `shippingAddress` and
  `billingAddress` take the body from section 2. `isDefaultAddress` has no effect on an order.

Example. Send the order's current `updatedAt`; add `recalculateShipping: true` to price shipping for
the new address:

```json
{
  "updatedAt": "2026-12-08T07:19:59.144Z",
  "shippingAddress": {
    "addressType": 1,
    "fullName": "Jane Doe",
    "phone": "+8801700000000",
    "districtId": 14,
    "cityId": 6,
    "streetAddress": "House 12, Road 5"
  },
  "recalculateShipping": true
}
```

- **CSV export:** the `shippingArea` column is gone.

Old addresses and orders need no conversion: the API returns the two old names joined as `fullName`,
and the old typed area at the end of `streetAddress`.

## 4. Email templates

`%Order.CustomerFirstName%` keeps its name but now gives the full name.

## 5. Checklist

- [ ] Address settings screen
- [ ] Customer address screens: full name, type, default; remove the area text
- [ ] Handle a missing phone or street address
- [ ] Order details and order address edit
