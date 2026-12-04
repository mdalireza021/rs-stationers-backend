import { Injectable } from '@nestjs/common';
import { ProductRepository } from '../catalog/product.repository.js';
import type { CartOwner } from './cart-owner.js';
import { ShoppingCartRepository } from './shopping-cart.repository.js';

/**
 * Moves a guest's cart into the customer's when they sign in or register, as
 * nopCommerce's `MigrateShoppingCart`.
 */
@Injectable()
export class CartMigrationService {
  constructor(
    private readonly cart: ShoppingCartRepository,
    private readonly products: ProductRepository,
  ) {}

  /**
   * Adds each line of the `guest` cart to the `customer` cart: the same
   * product and values add up into one line, never above the product's
   * maximum quantity. Stock is not capped here: the cart warns about it.
   * Lines of products no longer sold are dropped. Each guest line is deleted
   * once merged, so a failure part-way loses nothing and the rest is merged
   * at the next sign-in. Returns how many guest lines were moved.
   */
  async migrate(
    guest: CartOwner,
    customer: CartOwner,
    now: Date = new Date(),
  ): Promise<number> {
    if (guest.key === customer.key) return 0;
    const lines = await this.cart.findByOwner(guest);
    if (lines.length === 0) return 0;

    const products = new Map(
      (
        await this.products.findPublishedByIds(
          lines.map((line) => line.productId),
        )
      ).map((product) => [product.productId, product]),
    );

    let moved = 0;
    for (const line of lines) {
      const product = products.get(line.productId);
      if (product) {
        await this.cart.mergeLine(
          customer,
          line,
          line.quantity,
          product.orderMaximumQuantity,
          now,
        );
        moved++;
      }
      await this.cart.deleteLine(guest, line.id, now);
    }
    return moved;
  }
}
