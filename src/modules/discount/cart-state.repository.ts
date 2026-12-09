import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { cartStates } from '../../database/schema/cart.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { CartOwner } from '../shopping-cart/cart-owner.js';
import { GUEST_CART_TTL_MS } from '../shopping-cart/shopping-cart.repository.js';

/** What applying a coupon code did. */
export enum CouponCodeAdded {
  Added = 'Added',
  /** It was applied already; nothing changed. */
  AlreadyApplied = 'AlreadyApplied',
  /** The cart has the most coupon codes it may have. */
  Full = 'Full',
}

/** PostgreSQL access for cart states: the coupon codes a cart owner applied. */
@Injectable()
export class CartStateRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The owner's coupon codes, in the order applied. */
  async couponCodes(owner: CartOwner): Promise<string[]> {
    const [state] = await this.db
      .select({ couponCodes: cartStates.couponCodes })
      .from(cartStates)
      .where(eq(cartStates.ownerKey, owner.key));
    return state?.couponCodes ?? [];
  }

  /**
   * Adds a coupon code (upper case) unless the owner has `max` already. A
   * guest's state expires with their cart. One statement, so two concurrent
   * requests cannot both take the last place.
   */
  async addCouponCode(
    owner: CartOwner,
    couponCode: string,
    max: number,
    now: Date,
  ): Promise<CouponCodeAdded> {
    const codes = await this.couponCodes(owner);
    if (codes.includes(couponCode)) return CouponCodeAdded.AlreadyApplied;
    if (codes.length >= max) return CouponCodeAdded.Full;
    const expiresAt = this.expiryOf(owner, now);
    const written = await this.db
      .insert(cartStates)
      .values({
        ownerKey: owner.key,
        customerId: owner.customerId,
        deviceId: owner.deviceId,
        couponCodes: [couponCode],
        expiresAt,
      })
      .onConflictDoUpdate({
        target: cartStates.ownerKey,
        set: {
          couponCodes: sql`case when ${couponCode} = any(${cartStates.couponCodes})
            then ${cartStates.couponCodes}
            else array_append(${cartStates.couponCodes}, ${couponCode}) end`,
          customerId: owner.customerId,
          deviceId: owner.deviceId,
          expiresAt,
        },
        setWhere: sql`cardinality(${cartStates.couponCodes}) < ${max}`,
      })
      .returning({ id: cartStates.id });
    return written.length > 0 ? CouponCodeAdded.Added : CouponCodeAdded.Full;
  }

  /** Removes a coupon code; false when the owner had not applied it. */
  async removeCouponCode(
    owner: CartOwner,
    couponCode: string,
    now: Date,
  ): Promise<boolean> {
    const updated = await this.db
      .update(cartStates)
      .set({
        couponCodes: sql`array_remove(${cartStates.couponCodes}, ${couponCode})`,
        expiresAt: this.expiryOf(owner, now),
      })
      .where(
        and(
          eq(cartStates.ownerKey, owner.key),
          sql`${couponCode} = any(${cartStates.couponCodes})`,
        ),
      )
      .returning({ id: cartStates.id });
    return updated.length > 0;
  }

  /** Forgets every coupon code, e.g. once an order used them. */
  async clearCouponCodes(
    owner: CartOwner,
    executor: Database | Transaction = this.db,
  ): Promise<void> {
    await executor
      .update(cartStates)
      .set({ couponCodes: [] })
      .where(eq(cartStates.ownerKey, owner.key));
  }

  /**
   * Deletes the guest states untouched since `before` (their expiry is
   * pushed back by `GUEST_CART_TTL_MS` on every change) and returns how many.
   */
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

  /** Deletes the owner's state, e.g. a guest's once merged into an account. */
  async deleteByOwner(owner: CartOwner): Promise<void> {
    await this.db.delete(cartStates).where(eq(cartStates.ownerKey, owner.key));
  }

  private expiryOf(owner: CartOwner, now: Date): Date | null {
    return owner.customerId === null
      ? new Date(now.getTime() + GUEST_CART_TTL_MS)
      : null;
  }
}
