# Storefront app: cart page changes

For the team working on the storefront app (`rs_stationers`, Flutter).

Base URL `https://rs-stationers-api.vercel.app/api/v1`. Headers: `deviceId`, and `Token` when signed
in. Envelope: `{ Data, Message, ErrorList }`. Amounts are in Taka.

Nothing existing changes: current app builds keep working.

> **Variant lines:** the cart can also hold new-catalog variants. Their lines have `VariantId` and
> `ProductId` `0`; see [Buying a variant](storefront-catalog-api.md#buying-a-variant). "Move to
> wishlist" does not apply to them.

## What to build

| #   | Cart page change                  | Server work     |
| --- | --------------------------------- | --------------- |
| 1   | "Add tk X more for free delivery" | New cart fields |
| 2   | Minimum order progress            | New cart fields |
| 3   | Total before delivery             | New cart field  |
| 4   | "Move to wishlist" on each line   | New route       |
| 5   | "Undo" after removing a line      | None (app only) |

## New cart fields

Every route that returns the cart has them: `GET /shoppingcart`, changing or removing a line, emptying
the cart, and moving a line to the wishlist.

```json
{
  "Data": {
    "Items": [],
    "SubTotal": 3100,
    "FormattedSubTotal": "tk 3,100.00",
    "TotalBeforeShipping": 3100,
    "FormattedTotalBeforeShipping": "tk 3,100.00",
    "OrderMinimumSubTotal": 500,
    "FormattedOrderMinimumSubTotal": "tk 500.00",
    "AmountToOrderMinimum": 0,
    "FormattedAmountToOrderMinimum": null,
    "FreeShippingOverAmount": 5000,
    "FormattedFreeShippingOverAmount": "tk 5,000.00",
    "AmountToFreeShipping": 1900,
    "FormattedAmountToFreeShipping": "tk 1,900.00",
    "IsFreeShipping": false,
    "TotalShoppingCartProducts": 2,
    "Warnings": [],
    "SignInRequiredToCheckOut": false,
    "IsCheckoutAllowed": true
  },
  "Message": "Request completed successfully",
  "ErrorList": [""]
}
```

(`Items` is left empty here to keep the example short.)

| Field                    | Type           | Meaning                                                                 |
| ------------------------ | -------------- | ----------------------------------------------------------------------- |
| `TotalBeforeShipping`    | number         | Same as `SubTotal`                                                      |
| `OrderMinimumSubTotal`   | number         | The store's minimum order, compared with `SubTotal`. `0` means none     |
| `AmountToOrderMinimum`   | number         | Still needed to reach the minimum. `0` when reached or there is none    |
| `FreeShippingOverAmount` | number or null | Free delivery from this `TotalBeforeShipping` on. `null` means no offer |
| `AmountToFreeShipping`   | number or null | Still needed for free delivery. `0` when already free. `null` as above  |
| `IsFreeShipping`         | boolean        | Delivery is free: the amount is reached, or every product ships free    |

Each `Formatted...` twin is a ready-to-show string, and `null` when there is nothing to show
(`FormattedTotalBeforeShipping` is never `null`).

The app does no money arithmetic: show the server's values.

## What the cart page shows

Check in this order for the delivery line:

| Condition                                | Show                                                         |
| ---------------------------------------- | ------------------------------------------------------------ |
| `IsFreeShipping` is true                 | "You get free delivery"                                      |
| `AmountToFreeShipping` is greater than 0 | "Add {FormattedAmountToFreeShipping} more for free delivery" |
| Otherwise                                | "Delivery charges are shown at checkout." (as today)         |

A progress bar, if wanted, is `TotalBeforeShipping / FreeShippingOverAmount`, capped at 1. Only draw
it when `FreeShippingOverAmount` is greater than 0.

**Minimum order:** when `AmountToOrderMinimum` is greater than 0, show "Add
{FormattedAmountToOrderMinimum} more to place an order". `Warnings` still carries the existing
minimum order message and `IsCheckoutAllowed` is false, so show one of the two messages, not both.

**Store closed and guests:** while the store is closed, `Warnings` says so and `IsCheckoutAllowed` is
false (checkout answers 503). `SignInRequiredToCheckOut` is true for a guest cart while the store
requires signing in to check out: keep the checkout button on and send the guest to sign in first
(checkout answers 401 for a guest). It does not change `IsCheckoutAllowed`.

**Totals card:** Subtotal, then **Total** =
`FormattedTotalBeforeShipping`, with the note that delivery is added at checkout. The bottom bar
should show `FormattedTotalBeforeShipping` instead of `FormattedSubTotal`.

## Move to wishlist

`POST /shoppingcart/items/{itemId}/movetowishlist` (no body). `itemId` is `Items[].Id`.

The line goes to the wishlist with its quantity and options and leaves the cart, in one step. The
response is the **cart** (same shape as above), with `Message`:
`"The product has been moved to your wishlist"`. Refresh the wishlist and its badge afterwards.

| Status | When                                                                                                               | App                              |
| ------ | ------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| 200    | Moved. Out-of-stock lines can be moved                                                                             | Replace the cart with `Data`     |
| 400    | Wishlist switched off, product no longer sold, options changed, or the wishlist would exceed the product's maximum | Show `ErrorList`. The line stays |
| 401    | The `Token` sent is invalid or expired                                                                             | As other cart calls              |
| 404    | The line is no longer in the cart                                                                                  | Reload the cart                  |

Hide the button when `WishlistEnabled` from `GET /home/applandingsettings` is false.

## Undo after remove (app only)

After `DELETE /shoppingcart/items/{itemId}` succeeds, show a snackbar with **Undo** for a few seconds.
Undo calls `POST /shoppingcart/items` with the removed line's values, then reloads the cart:

```json
{
  "Data": {
    "ProductId": 1001,
    "Quantity": 2,
    "Attributes": [{ "AttributeId": 1, "ValueIds": [12] }]
  }
}
```

- The restored line has a new `Id`.
- Undo can be refused (for example, the stock is gone). Show `ErrorList`.

## Test checklist

- [ ] No free delivery amount set: no progress, the old delivery note shows.
- [ ] Below the amount: the remaining amount updates when the quantity changes.
- [ ] At or above the amount: "You get free delivery", and checkout charges no delivery.
- [ ] Below the minimum order: one message, Checkout disabled.
- [ ] Move to wishlist as a guest and signed in; the wishlist shows the same quantity and options.
- [ ] Wishlist switched off in the admin app: no move button.
- [ ] Remove then Undo restores the quantity and options.
