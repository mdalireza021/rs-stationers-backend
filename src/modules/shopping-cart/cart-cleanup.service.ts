import { Injectable } from '@nestjs/common';
import { CartStateRepository } from '../discount/cart-state.repository.js';
import type { CartOwner } from './cart-owner.js';
import { ShoppingCartType } from './shopping-cart-type.js';
import { ShoppingCartRepository } from './shopping-cart.repository.js';

/** Throws away what an owner left in their cart, e.g. a deleted account's. */
@Injectable()
export class CartCleanupService {
  constructor(
    private readonly cart: ShoppingCartRepository,
    private readonly states: CartStateRepository,
  ) {}

  /**
   * Empties the owner's cart and wishlist and forgets their coupon codes.
   * Returns how many lines were deleted.
   */
  async discard(owner: CartOwner): Promise<number> {
    let deleted = 0;
    for (const type of Object.values(ShoppingCartType)) {
      deleted += await this.cart.deleteByOwner(owner, type);
    }
    await this.states.deleteByOwner(owner);
    return deleted;
  }
}
