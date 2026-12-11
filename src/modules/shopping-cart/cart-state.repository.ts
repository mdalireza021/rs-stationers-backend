import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, lt } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { cartStates } from '../../database/schema/cart.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { CartOwner } from './cart-owner.js';
import { GUEST_CART_TTL_MS } from './shopping-cart.repository.js';

/** PostgreSQL access for cart states: what is kept beside an owner's lines. */
@Injectable()
export class CartStateRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The coupon code applied to the owner's cart, if any. */
  async couponCode(owner: CartOwner): Promise<string | null> {
    const [state] = await this.db
      .select({ code: cartStates.couponCode })
      .from(cartStates)
      .where(eq(cartStates.ownerKey, owner.key));
    return state?.code ?? null;
  }

  /** Keeps a signed-in customer's applied code with their cart. */
  async saveCouponCode(owner: CartOwner, couponCode: string): Promise<void> {
    await this.db
      .insert(cartStates)
      .values({
        ownerKey: owner.key,
        customerId: owner.customerId,
        deviceId: owner.deviceId,
        couponCode,
      })
      .onConflictDoUpdate({
        target: cartStates.ownerKey,
        set: { couponCode, updatedAt: new Date() },
      });
  }

  async clearCouponCode(
    owner: CartOwner,
    executor: Database | Transaction = this.db,
  ): Promise<void> {
    await executor
      .update(cartStates)
      .set({ couponCode: null, updatedAt: new Date() })
      .where(eq(cartStates.ownerKey, owner.key));
  }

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
