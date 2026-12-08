# Mobile address API

For the storefront app team. Covers the new address model, the address form, the address book,
shipping estimate and checkout addresses. The examples are real responses from the new code, run on a
test database. District and area lists are shortened here.

> **Not live yet.** `https://rs-stationers-api.vercel.app` still uses the old address fields until the
> backend is deployed. Build against this document and test on the live server after the release.

## 1. Basics

Base URL: `https://rs-stationers-api.vercel.app/api/v1`

| Header         | Value                                                                   |
| -------------- | ----------------------------------------------------------------------- |
| `deviceId`     | Every request                                                           |
| `Token`        | The raw customer token (not `Bearer`). Needed for `/customer/addresses` |
| `Content-Type` | `application/json` when there is a body                                 |

Every response is `{ "Data": ..., "Message": "...", "ErrorList": [...] }`. A success has
`ErrorList: [""]`, so **decide success by the HTTP status**, not by the array.

## 2. Endpoints

| Method   | Path                                         | Use                       | Token                                      |
| -------- | -------------------------------------------- | ------------------------- | ------------------------------------------ |
| `GET`    | `/directory/addressform`                     | Blank form (new)          | No                                         |
| `GET`    | `/district/getareasbydistrictid?districtId=` | Areas of a district (new) | No                                         |
| `GET`    | `/customer/addresses`                        | List                      | Required                                   |
| `GET`    | `/customer/addresses/{addressId}`            | One address               | Required                                   |
| `POST`   | `/customer/addresses`                        | Add                       | Required                                   |
| `PUT`    | `/customer/addresses/{addressId}`            | Edit (send every field)   | Required                                   |
| `DELETE` | `/customer/addresses/{addressId}`            | Delete                    | Required                                   |
| `GET`    | `/shoppingcart/estimateshipping`             | Shipping options          | Optional                                   |
| `POST`   | `/checkout/summary`, `/checkout/confirm`     | Checkout                  | Optional (guests only if the store allows) |

## 3. Address model

Returned by the form, get, add and edit endpoints, and for each entry of the list.

| Field                                                                              | Type           | Send it? | Notes                                                            |
| ---------------------------------------------------------------------------------- | -------------- | -------- | ---------------------------------------------------------------- |
| `Id`                                                                               | number         | no       | `0` in the blank form                                            |
| `IsDefaultAddress`                                                                 | bool           | yes      | `true` makes it the default. `false` leaves the default as it is |
| `AddressType`                                                                      | number         | yes      | `1` Home, `2` Office, `3` Other. Left out means `1`              |
| `FullName`                                                                         | string         | yes      | Always required, up to 200 characters                            |
| `Email`                                                                            | string or null | yes      | See flags                                                        |
| `Phone`                                                                            | string or null | yes      | 7 to 15 digits, optional leading `+`                             |
| `CountryId`                                                                        | number         | optional | Only `19` (Bangladesh)                                           |
| `CountryName`                                                                      | string         | no       |                                                                  |
| `DistrictId`                                                                       | number or null | yes      | Always required                                                  |
| `DistrictName`                                                                     | string or null | no       | `null` if no longer offered                                      |
| `AreaId`                                                                           | number or null | yes      | Required when the district has areas                             |
| `AreaName`                                                                         | string or null | no       |                                                                  |
| `StreetAddress`                                                                    | string or null | yes      | See flags, up to 255 characters                                  |
| `ZipPostalCode`                                                                    | string or null | yes      | See flags, up to 20 characters                                   |
| `AvailableCountries`, `AvailableDistricts`, `AvailableAreas`                       | list           | no       | Dropdown entries                                                 |
| `EmailEnabled`, `PhoneEnabled`, `ZipPostalCodeEnabled`, `EnableCountry`            | bool           | no       | Hide the field when `false`                                      |
| `EmailRequired`, `PhoneRequired`, `ZipPostalCodeRequired`, `StreetAddressRequired` | bool           | no       | Mark the field required when `true`                              |

The store admin can change the flags at any time, so read them from the response; do not hard-code them.

Dropdown entry: `{ "Disabled", "Group", "Selected", "Text", "Value" }`. `Value` is a **string**; send ids
as **numbers**. Each list starts with a "Select ..." entry with `Value: "0"`, and exactly one entry is
`Selected`. `0` sent as an id means nothing chosen.

You may post back a model you received; the read-only fields are ignored. Any field not in the model
(for example the old `FirstName`) is refused with a 400.

## 4. Form flow

1. **New address:** `GET /directory/addressform`. **Edit:** `GET /customer/addresses/{addressId}`,
   which already has the areas of its district.
2. When the district changes, clear `AreaId` and call `getareasbydistrictid`.
3. If the area list has only "Select Area", the district has no areas: send `AreaId: null`.
4. Save with `POST` or `PUT`.

### GET /directory/addressform

```json
{
  "Data": {
    "Id": 0,
    "IsDefaultAddress": false,
    "AddressType": 1,
    "FullName": null,
    "Email": null,
    "EmailEnabled": true,
    "EmailRequired": false,
    "Phone": null,
    "PhoneEnabled": true,
    "PhoneRequired": true,
    "CountryId": 19,
    "CountryName": "Bangladesh",
    "EnableCountry": true,
    "AvailableCountries": [
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Select Country",
        "Value": "0"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": true,
        "Text": "Bangladesh",
        "Value": "19"
      }
    ],
    "DistrictId": null,
    "DistrictName": null,
    "AvailableDistricts": [
      {
        "Disabled": false,
        "Group": null,
        "Selected": true,
        "Text": "Select District",
        "Value": "0"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Bagerhat",
        "Value": "1"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Bandarban",
        "Value": "2"
      }
    ],
    "AreaId": null,
    "AreaName": null,
    "AvailableAreas": [
      {
        "Disabled": false,
        "Group": null,
        "Selected": true,
        "Text": "Select Area",
        "Value": "0"
      }
    ],
    "StreetAddress": null,
    "StreetAddressRequired": true,
    "ZipPostalCode": null,
    "ZipPostalCodeEnabled": true,
    "ZipPostalCodeRequired": false
  },
  "Message": "",
  "ErrorList": [""]
}
```

### GET /district/getareasbydistrictid?districtId=14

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
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Banani",
        "Value": "2"
      }
    ]
  },
  "Message": "",
  "ErrorList": [""]
}
```

`districtId=0` returns only "Select Area". An unknown district is a 404; a missing or non-numeric
`districtId` is a 400.

## 5. Address book

### POST /customer/addresses

Request:

```json
{
  "Data": {
    "IsDefaultAddress": true,
    "AddressType": 2,
    "FullName": "Jane Doe",
    "Email": "jane@example.com",
    "Phone": "+8801700000000",
    "CountryId": 19,
    "DistrictId": 14,
    "AreaId": 6,
    "StreetAddress": "House 12, Road 5",
    "ZipPostalCode": "1216"
  }
}
```

Response `200`:

```json
{
  "Data": {
    "Id": 2,
    "IsDefaultAddress": true,
    "AddressType": 2,
    "FullName": "Jane Doe",
    "Email": "jane@example.com",
    "EmailEnabled": true,
    "EmailRequired": false,
    "Phone": "+8801700000000",
    "PhoneEnabled": true,
    "PhoneRequired": true,
    "CountryId": 19,
    "CountryName": "Bangladesh",
    "EnableCountry": true,
    "AvailableCountries": [
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Select Country",
        "Value": "0"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": true,
        "Text": "Bangladesh",
        "Value": "19"
      }
    ],
    "DistrictId": 14,
    "DistrictName": "Dhaka",
    "AvailableDistricts": [
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Select District",
        "Value": "0"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Bagerhat",
        "Value": "1"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": true,
        "Text": "Dhaka",
        "Value": "14"
      }
    ],
    "AreaId": 6,
    "AreaName": "Mirpur",
    "AvailableAreas": [
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Select Area",
        "Value": "0"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": false,
        "Text": "Badda",
        "Value": "1"
      },
      {
        "Disabled": false,
        "Group": null,
        "Selected": true,
        "Text": "Mirpur",
        "Value": "6"
      }
    ],
    "StreetAddress": "House 12, Road 5",
    "StreetAddressRequired": true,
    "ZipPostalCode": "1216",
    "ZipPostalCodeEnabled": true,
    "ZipPostalCodeRequired": false
  },
  "Message": "The address has been added",
  "ErrorList": [""]
}
```

### PUT /customer/addresses/{addressId}

Same body as `POST`. The response is the same model, with `Message: "The address has been updated"`.

### GET /customer/addresses

Oldest first. `MaxAddresses` is the most a customer can keep; hide "Add" when the list is that long.
(Only one address is shown here.)

```json
{
  "Data": {
    "Addresses": [
      {
        "Id": 2,
        "IsDefaultAddress": true,
        "AddressType": 3,
        "FullName": "Jane Doe",
        "Email": "jane@example.com",
        "EmailEnabled": true,
        "EmailRequired": false,
        "Phone": "+8801700000000",
        "PhoneEnabled": true,
        "PhoneRequired": true,
        "CountryId": 19,
        "CountryName": "Bangladesh",
        "EnableCountry": true,
        "AvailableCountries": [
          {
            "Disabled": false,
            "Group": null,
            "Selected": false,
            "Text": "Select Country",
            "Value": "0"
          },
          {
            "Disabled": false,
            "Group": null,
            "Selected": true,
            "Text": "Bangladesh",
            "Value": "19"
          }
        ],
        "DistrictId": 14,
        "DistrictName": "Dhaka",
        "AvailableDistricts": [
          {
            "Disabled": false,
            "Group": null,
            "Selected": false,
            "Text": "Select District",
            "Value": "0"
          },
          {
            "Disabled": false,
            "Group": null,
            "Selected": false,
            "Text": "Bagerhat",
            "Value": "1"
          },
          {
            "Disabled": false,
            "Group": null,
            "Selected": true,
            "Text": "Dhaka",
            "Value": "14"
          }
        ],
        "AreaId": 6,
        "AreaName": "Mirpur",
        "AvailableAreas": [
          {
            "Disabled": false,
            "Group": null,
            "Selected": false,
            "Text": "Select Area",
            "Value": "0"
          },
          {
            "Disabled": false,
            "Group": null,
            "Selected": false,
            "Text": "Badda",
            "Value": "1"
          },
          {
            "Disabled": false,
            "Group": null,
            "Selected": true,
            "Text": "Mirpur",
            "Value": "6"
          }
        ],
        "StreetAddress": "House 12, Road 5",
        "StreetAddressRequired": true,
        "ZipPostalCode": "1216",
        "ZipPostalCodeEnabled": true,
        "ZipPostalCodeRequired": false
      }
    ],
    "MaxAddresses": 10
  },
  "Message": "",
  "ErrorList": [""]
}
```

`GET /customer/addresses/{addressId}` returns one model in `Data`.
`DELETE /customer/addresses/{addressId}` returns the remaining list, shaped as above. If the default
is deleted, the oldest address becomes the default.

## 6. Errors

Show `ErrorList` to the user; each entry is one problem.

`400` validation:

```json
{
  "Data": null,
  "Message": "Validation failed",
  "ErrorList": [
    "Data.AddressType must be 1 (Home), 2 (Office) or 3 (Other)",
    "Data.FullName is required",
    "Data.Phone is required",
    "Data.AreaId is required",
    "Data.StreetAddress is required"
  ]
}
```

`404` unknown address:

```json
{
  "Data": null,
  "Message": "Address not found",
  "ErrorList": ["There is no address 99 in your address book"]
}
```

`401` missing, invalid or expired token (sign the user out):

```json
{
  "Data": null,
  "Message": "Invalid or expired token",
  "ErrorList": ["Invalid or expired token"]
}
```

A full address book is a `400` with `Message: "Your address book is full"`.

## 7. Shipping estimate

`GET /shoppingcart/estimateshipping?DistrictId=14&AreaId=6` (`CityId` is gone).

```json
{
  "Data": {
    "ShippingOptions": [
      {
        "ShippingMethodId": 1,
        "Name": "Standard delivery",
        "Description": null,
        "Rate": 60,
        "FormattedRate": "tk 60.00"
      }
    ],
    "IsFreeShipping": false,
    "AmountToFreeShipping": null,
    "FormattedAmountToFreeShipping": null,
    "Warnings": []
  },
  "Message": "",
  "ErrorList": [""]
}
```

## 8. Checkout and orders

Send **either** `ShippingAddressId` (from the address book) **or** a whole `ShippingAddress` (guests),
never both. `ShippingAddress` takes the same fields as `POST /customer/addresses`. Billing works the
same way and defaults to the shipping address.

```json
{
  "Data": {
    "ShippingAddress": {
      "AddressType": 2,
      "FullName": "Jane Doe",
      "Email": "jane@example.com",
      "Phone": "+8801700000000",
      "CountryId": 19,
      "DistrictId": 14,
      "AreaId": 6,
      "StreetAddress": "House 12, Road 5",
      "ZipPostalCode": "1216"
    },
    "ShippingMethodId": 1,
    "PaymentMethod": "Payments.CashOnDelivery"
  }
}
```

`POST /checkout/confirm` also needs an `Idempotency-Key` header; see the storefront developer guide.

Errors name the field as `Data.ShippingAddress.<Field>`. A saved address that no longer meets the
store's rules is refused: ask the customer to edit it.

Addresses in the checkout summary and order details have these fields only (no `Id`, flags or lists):

```json
{
  "ShippingAddress": {
    "AddressType": 2,
    "FullName": "Jane Doe",
    "Email": "jane@example.com",
    "Phone": "+8801700000000",
    "CountryId": 19,
    "CountryName": "Bangladesh",
    "DistrictId": 14,
    "DistrictName": "Dhaka",
    "AreaId": 6,
    "AreaName": "Mirpur",
    "StreetAddress": "House 12, Road 5",
    "ZipPostalCode": "1216"
  }
}
```

## 9. Migration checklist

- [ ] `FirstName` + `LastName` → `FullName`
- [ ] `CityId` / `CityName` → `AreaId` / `AreaName`
- [ ] Remove the typed `Area` text field
- [ ] Add address type and default address
- [ ] Use the form flags and dropdown lists
- [ ] Load areas with `getareasbydistrictid`
- [ ] Send `AreaId` to the shipping estimate
- [ ] Update checkout and order screens

`/customer/info` and `/customer/register` are unchanged and still use `FirstName`, `LastName`,
`CityId` and `Area`.
