# Storefront app: add to cart from the product card

For the team working on the storefront app (`rs_stationers`, Flutter).

Base URL `https://rs-stationers-api.vercel.app/api/v1`. Headers: `deviceId`, and `Token` when signed
in. Envelope: `{ Data, Message, ErrorList }`.

Everything here is new; current app builds keep working.

## What to build

Each product card (home, category, brand, search) has a cart control:

| The product                                    | Card shows               | On tap                                       |
| ---------------------------------------------- | ------------------------ | -------------------------------------------- |
| Is not in the cart                             | **+**                    | Set the quantity to `OrderMinimumQuantity`   |
| Is in the cart                                 | **−** quantity **+**     | Set the new quantity                         |
| Has attributes (size, colour, pages...)        | **+**, or the count      | Open the product details page                |
| `DisableBuyButton` true or `InStock` false     | **+** disabled or hidden | Nothing. Keep **−** if it is already in cart |
| `ShoppingCartEnabled` false (landing settings) | No control               |                                              |

## Calls

| When                   | Call                                     |
| ---------------------- | ---------------------------------------- |
| Draw the cards         | `GET /shoppingcart/products`             |
| Any tap on **+**/**−** | `PUT /shoppingcart/products/{productId}` |

### 1. What is in the cart

`GET /shoppingcart/products`

```json
{
  "Data": {
    "Items": [
      { "ProductId": 1003, "Quantity": 2, "RedirectToProductDetails": false },
      { "ProductId": 1001, "Quantity": 3, "RedirectToProductDetails": true }
    ],
    "TotalShoppingCartProducts": 5
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

Keep it in one app-wide store, as a map by `ProductId`. A card whose product is not in the map has
quantity 0. `TotalShoppingCartProducts` is the cart badge.

Reload it on app start, after sign-in and sign-out, after an order, and after anything that changes
the cart elsewhere (cart page, product page, wishlist "move to cart", reorder).

### 2. Set the quantity

`PUT /shoppingcart/products/{productId}`

```json
{ "Data": { "Quantity": 3 } }
```

`Quantity` is the **new total**, not an amount to add. `0` removes the product. Sending the same
request twice is harmless, so it is safe to retry.

A product with a **minimum quantity** above 1 steps in jumps: **+** from less than the minimum
adds the minimum (send `Quantity: 1`, read the returned `Quantity`), and **−** from the minimum
removes the product. Always show the returned `Quantity`, not the one you sent. This route and
`POST /shoppingcart/items` are limited to 240 requests a minute per customer, or per IP address for
guests (429 with `Retry-After`).

```json
{
  "Data": {
    "ProductId": 1003,
    "Quantity": 3,
    "RedirectToProductDetails": false,
    "TotalShoppingCartProducts": 6
  },
  "Message": "The shopping cart has been updated",
  "ErrorList": [""]
}
```

After every response, set the card from `Data.Quantity` and the badge from
`Data.TotalShoppingCartProducts`. Do not add up the badge in the app.

### Products with attributes

The server does not add them from a card. It answers **200**, changes nothing, and says so:

```json
{
  "Data": {
    "ProductId": 1001,
    "Quantity": 0,
    "RedirectToProductDetails": true,
    "TotalShoppingCartProducts": 6
  },
  "Message": "Please choose the product options",
  "ErrorList": [""]
}
```

When `RedirectToProductDetails` is true, open the product details page. The customer picks the
attributes there and adds with the existing `POST /shoppingcart/items`; changing or removing such a
line stays on the cart page.

**Always check this flag.** The list field `RequiresAttributes` is true only for _required_
attributes (you may open the details page straight away for those). A product with only optional
attributes has `RequiresAttributes` false and still answers `RedirectToProductDetails: true`.

## Quantity rules

New fields on every product in a list: `OrderMinimumQuantity` and `OrderMaximumQuantity`.

- First **+**: send `OrderMinimumQuantity` (usually 1, sometimes more).
- **−** at the minimum: send `0`.
- Disable **+** at `OrderMaximumQuantity`.
- Stock is not in the list. When there is not enough, the server refuses and says how many are left.

## Fast taps

- Update the number at once, then send the request.
- Keep **one request in flight per product**. While it runs, remember only the latest quantity and
  send that when it returns. Five quick taps then become one or two requests.
- If a request fails, go back to the last quantity the server confirmed.

## Errors

| Status | When                                                                             | App                                         |
| ------ | -------------------------------------------------------------------------------- | ------------------------------------------- |
| 400    | Not enough stock, outside the minimum or maximum, buying disabled, cart disabled | Show `ErrorList[0]`, restore the quantity   |
| 401    | The `Token` sent is invalid or expired                                           | As other cart calls                         |
| 404    | The product is no longer sold                                                    | Show `ErrorList`, refresh the list and cart |
| Other  | Network or server problem                                                        | Restore the quantity, offer to retry        |

```json
{
  "Data": null,
  "Message": "The cart item could not be updated",
  "ErrorList": ["Only 4 left in stock"]
}
```

If stock dropped below what the cart already holds, **−** one step can still be refused. `0` always
removes the product.

## Test checklist

- [ ] **+** adds one, the control becomes **−** 1 **+**, the badge goes up.
- [ ] **+** and **−** change the quantity and the badge.
- [ ] **−** at the minimum removes the product and **+** returns.
- [ ] A product with a minimum of 2 starts at 2.
- [ ] A product with required attributes opens the details page; nothing is added.
- [ ] A product with only optional attributes also opens the details page.
- [ ] More than the stock: the message shows and the old quantity returns.
- [ ] Fast tapping ends on the number last shown, in the app and on the cart page.
- [ ] Changes on the cart page show on the cards afterwards.
- [ ] Works as a guest and signed in.
