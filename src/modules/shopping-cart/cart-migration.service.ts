import { Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { DiscountService } from '../discount/discount.service.js';
import type { CartOwner } from './cart-owner.js';
import { ShoppingCartRepository } from './shopping-cart.repository.js';
import { ShoppingCartType } from './shopping-cart-type.js';

/**
 * Moves a guest's cart, wishlist and coupon codes into the customer's when
 * they sign in or register, as nopCommerce's `MigrateShoppingCart`.
 */
@Injectable()
export class CartMigrationService {
  constructor(
    private readonly cart: ShoppingCartRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountService,
    private readonly transactions: TransactionRunner,
    private readonly catalog: CatalogLineRepository,
  ) {}

  /**
   * Adds each line of the `guest`'s cart and wishlist to the same list of the
   * `customer`: the same product and values add up into one line, never
   * above the product's maximum quantity. Stock is not capped here: the cart
   * warns about it. Lines of products no longer sold are dropped. Each guest
   * line is taken from the guest's list and merged in one transaction, so a
   * line is moved exactly once even when the customer signs in twice at
   * once, and a failure part-way loses nothing: the rest is merged at the
   * next sign-in. The guest's coupon codes join the customer's, up to the
   * limit. Returns how many guest lines this call moved.
   */
  async migrate(
    guest: CartOwner,
    customer: CartOwner,
    now: Date = new Date(),
  ): Promise<number> {
    if (guest.key === customer.key) return 0;
    let moved = 0;
    for (const type of Object.values(ShoppingCartType)) {
      moved += await this.migrateList(guest, customer, type, now);
    }
    await this.discounts.mergeCoupons(guest, customer, now);
    return moved;
  }

  private async migrateList(
    guest: CartOwner,
    customer: CartOwner,
    type: ShoppingCartType,
    now: Date,
  ): Promise<number> {
    const lines = await this.cart.findByOwner(guest, type);
    if (lines.length === 0) return 0;

    const products = new Map(
      (
        await this.products.findPublishedByIds(
          lines.map((line) => line.productId),
        )
      ).map((product) => [product.productId, product]),
    );

    const variants = new Map(
      (
        await this.catalog.byRowIds(
          lines.flatMap((line) => line.variantRowId ?? []),
        )
      ).map((variant) => [variant.variantRowId, variant]),
    );

    let moved = 0;
    for (const line of lines) {
      const variant = line.variantRowId
        ? variants.get(line.variantRowId)
        : undefined;
      const maximum = line.variantRowId
        ? variant?.onSale
          ? variant.maxQuantity
          : undefined
        : products.get(line.productId)?.orderMaximumQuantity;
      const merged = await this.transactions.run(async (session) => {
        // Null when a concurrent sign-in took the line first.
        const taken = await this.cart.takeLine(guest, type, line.id, session);
        if (!taken || maximum === undefined) return false;
        await this.cart.mergeLine(
          customer,
          type,
          taken,
          taken.quantity,
          maximum,
          now,
          session,
        );
        return true;
      });
      if (merged) moved++;
    }
    return moved;
  }
}
