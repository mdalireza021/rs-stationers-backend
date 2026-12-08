# Admin app: editing store settings and the return policy

> **The API is live already**; no server change is needed for these two screens. The cart page effects
> marked "after deployment" need the next server deployment and storefront app release.

For the team working on the admin app (`rs_sta_admin_app`, Flutter).

Base URL `https://rs-stationers-api.vercel.app/api/v1`. Headers: `deviceId`, `Token`. Permission:
`ManageSettings` (administrators have it). Envelope: `{ success, message, data, timestamp }`.

## What to build

| #   | Change                                              | Today in the app                      |
| --- | --------------------------------------------------- | ------------------------------------- |
| 1   | **Settings** screen becomes an edit form (4 values) | Read-only (`features/settings`)       |
| 2   | **Return policy** field next to the store switches  | Sent back unchanged (`mobile_config`) |

Both routes use `PUT` and **replace the whole group**: send every field, including the ones the admin
did not touch. Load with `GET` before showing the form.

## 1. Store settings

`GET /admin/settings` and `PUT /admin/settings`. Request body, and `data` of both responses:

```json
{
  "orderMinimumSubtotal": 300,
  "freeShippingOverAmount": 2000,
  "anonymousCheckoutAllowed": false,
  "codAdditionalFee": 0
}
```

| Field                      | Control | Label                        | Rules                               |
| -------------------------- | ------- | ---------------------------- | ----------------------------------- |
| `orderMinimumSubtotal`     | number  | Minimum order (tk)           | Required. 0 to 10,000,000. 0 = none |
| `freeShippingOverAmount`   | switch  | Free delivery over an amount | Off sends `null`                    |
|                            | number  | Amount (tk)                  | Shown when on. 0 to 10,000,000      |
| `anonymousCheckoutAllowed` | switch  | Allow guest checkout         |                                     |
| `codAdditionalFee`         | number  | Cash on delivery fee (tk)    | Required. 0 to 10,000,000. 0 = none |

- Amounts allow at most 2 decimal places.
- Use a switch for free delivery: an amount of `0` is not "off", it makes **every** delivery free.
- Success message: `Store settings saved`. Reload the form from the response.

What each setting does for customers:

| Setting        | Effect                                                                                 |
| -------------- | -------------------------------------------------------------------------------------- |
| Minimum order  | Cart blocks checkout below it. Progress on the cart page (after deployment)            |
| Free delivery  | Free from this subtotal, after discounts. Progress on the cart page (after deployment) |
| Guest checkout | Off: a guest is asked to sign in at checkout                                           |
| COD fee        | Added to the order total at checkout                                                   |

## 2. Return policy

`GET /admin/settings/storefront` and `PUT /admin/settings/storefront`:

```json
{
  "shoppingCartEnabled": true,
  "wishlistEnabled": true,
  "returnPolicy": "7-day easy return",
  "storeClosed": false
}
```

The configuration screen already saves the three switches with this route. Add:

| Field          | Control | Rules                                                       |
| -------------- | ------- | ----------------------------------------------------------- |
| `returnPolicy` | text    | Up to 200 characters. Helper: "Shown on every product page" |

- An empty field must be sent as `null` (this hides the policy). An empty string is rejected with 400.
- The server trims surrounding spaces.
- Success message: `Storefront settings saved`.

## Errors

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "errors": ["orderMinimumSubtotal must not be less than 0"],
  "path": "/api/v1/admin/settings",
  "timestamp": "..."
}
```

| Status | Meaning                                              |
| ------ | ---------------------------------------------------- |
| 400    | Invalid or unknown field; show `errors` on the field |
| 401    | Not signed in, or the token expired                  |
| 403    | No `ManageSettings` permission; show "no access"     |

## Test checklist

- [ ] Each value saves and is still there after reopening the screen.
- [ ] Free delivery switched off saves `null` and shows as off.
- [ ] Negative amounts and 3 decimal places are refused before saving.
- [ ] Return policy saves, appears on a product page in the storefront app, and clearing it hides it.
- [ ] Saving the return policy leaves the cart, wishlist and store-closed switches unchanged.
