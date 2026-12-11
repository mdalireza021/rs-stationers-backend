import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, lt } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { cartStates } from '../../database/schema/cart.js';
import type { CartOwner } from './cart-owner.js';
import { GUEST_CART_TTL_MS } from './shopping-cart.repository.js';

/** PostgreSQL access for cart states: what is kept beside an owner's lines. */
@Injectable()
export class CartStateRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Deletes the guest states that expire as if untouched since `before`. */
  async deleteGuestStatesBefore(before: Date): Promise<number> {
    const deleted = await this.db
      .delete(cartStates)
      .where(
        and(
          isNull(cartStates.customerId),
          lt(
            cartStates.expiresAt,
            new Date(before.getTime() + GUEST_CART_TTL_MS),
          ),
        ),
      )
      .returning({ id: cartStates.id });
    return deleted.length;
  }

  /** Deletes the owner's state, e.g. a deleted account's. */
  async deleteByOwner(owner: CartOwner): Promise<void> {
    await this.db.delete(cartStates).where(eq(cartStates.ownerKey, owner.key));
  }
}
