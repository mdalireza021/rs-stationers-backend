# Checkout and order integration report

The new product variants can now be put in the cart, ordered and managed. Checkout was extended, not
rebuilt: same routes, same plan, quote and confirm steps, same shipping, payment and coupons.

**Not deployed, not committed. Production was not touched.** Apply migration `0015` before this code
is deployed: the cart reads the new column.

## Changes

| Area                       | Change                                                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database                   | Migration `0015_cart_variants`: `shopping_cart_items.product_variant_id` (foreign key), `product_id` now nullable, exactly one of the two, one line per variant per cart. Additive; existing rows stay valid. |
| New module `catalog-lines` | Reads a variant's price, status, stock, names, options and picture from PostgreSQL, and locks them at checkout.                                                                                               |
| Inventory                  | `OrderStockService`: hold, release, ship and return the stock of an order inside the order's transaction. The admin reservation screen cannot release an order's hold.                                        |
| Cart                       | `POST /shoppingcart/items` accepts `VariantId` or `ProductId`. Update, remove, guest-to-customer merge and the admin cart list handle both. The wishlist is unchanged.                                        |
| Checkout                   | Variant lines are validated and priced from the database. The confirm transaction locks and re-reads them, then holds the stock; any change or shortage means 409 and no order.                               |
| Order snapshot             | `orders.items` keeps product name, variant title, SKU, selected attributes, unit and regular price, quantity, discount and line total.                                                                        |
| Orders                     | Cancel releases; ship deducts; return puts back; admin item edits and reorder work with variants.                                                                                                             |
| Reports                    | Best sellers lists new-catalog products apart, by `catalogProductId`.                                                                                                                                         |

Existing tests needed two kinds of change: unit specs got an empty fake for the two new
dependencies (`test/fixtures/catalog-line.fixtures.ts`). No assertion was changed.

## Test results

| Check                                        | Result                                     |
| -------------------------------------------- | ------------------------------------------ |
| Format, lint, build                          | pass                                       |
| Unit                                         | 1260 passed (150 files)                    |
| End-to-end (mocked database)                 | 298 passed                                 |
| Integration (real PostgreSQL 17)             | 249 passed (29 files)                      |
| `db:generate`                                | no schema changes                          |
| Boot with `--no-experimental-require-module` | health, job and storefront routes answered |

The 19 tests in `test/integration/variant-checkout.int-spec.ts` run the real application over HTTP:

| Asked for                            | Covered by                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| End-to-end checkout                  | variant order and mixed old and new order, with totals and stock                              |
| Concurrent stock reservation         | 8 buyers, 3 units: exactly 3 orders; shipping and returning twice at once act once            |
| Duplicate stock deduction            | triple confirmation with one key places and holds once                                        |
| Order cancellation and stock release | double cancel releases once; return puts stock back once; overdue holds freed                 |
| Product price change                 | confirm answers 409 with a stale total; old orders unchanged after price, name and SKU change |
| Frontend prices                      | a submitted price field is rejected                                                           |

## Not done

- **Payment webhooks.** There is no online payment gateway or webhook; cash on delivery is the only
  method, and webhooks were left out by decision. So there are **no webhook idempotency tests**. A
  repeated confirmation is safe through the `Idempotency-Key`; a repeated mark-as-paid or ship is
  refused with 409 and changes nothing. A future gateway needs its own signed, de-duplicated webhook.
- Discounts aimed at particular old products, categories or brands do not apply to variant lines.
- The wishlist takes old-catalog products only.
- Adding to the cart does not free overdue checkout holds; checkout and the expiry job do.
- No load test beyond the concurrency cases above.

## To deploy

1. Commit.
2. Back up production and run the migration (see [deployment.md](deployment.md#migrations-after-any-schema-change)).
3. Deploy, tag and record it in [deployment-log.md](deployment-log.md).
4. The apps need to handle `ProductId` `0` and `VariantId` before they add variants
   ([storefront-catalog-api.md](storefront-catalog-api.md#buying-a-variant)).
