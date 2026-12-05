import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import type { CartOwner } from '../shopping-cart/cart-owner.js';
import { GUEST_CART_TTL_MS } from '../shopping-cart/shopping-cart.repository.js';
import { CartState } from './schemas/cart-state.schema.js';

/** What applying a coupon code did. */
export enum CouponCodeAdded {
  Added = 'Added',
  /** It was applied already; nothing changed. */
  AlreadyApplied = 'AlreadyApplied',
  /** The cart has the most coupon codes it may have. */
  Full = 'Full',
}

/** MongoDB access for cart states: the coupon codes a cart owner applied. */
@Injectable()
export class CartStateRepository {
  constructor(
    @InjectModel(CartState.name) private readonly states: Model<CartState>,
  ) {}

  /** The owner's coupon codes, in the order applied. */
  async couponCodes(owner: CartOwner): Promise<string[]> {
    const state = await this.states
      .findOne({ ownerKey: owner.key }, { couponCodes: 1 })
      .lean<Pick<CartState, 'couponCodes'>>()
      .exec();
    return state?.couponCodes ?? [];
  }

  /**
   * Adds a coupon code (upper case) unless the owner has `max` already. A
   * guest's state expires with their cart.
   */
  async addCouponCode(
    owner: CartOwner,
    couponCode: string,
    max: number,
    now: Date,
  ): Promise<CouponCodeAdded> {
    // A first coupon of two concurrent requests may lose the upsert race;
    // the second attempt then finds the state the other one created.
    for (let attempt = 0; attempt < 2; attempt++) {
      const codes = await this.couponCodes(owner);
      if (codes.includes(couponCode)) return CouponCodeAdded.AlreadyApplied;
      if (codes.length >= max) return CouponCodeAdded.Full;
      try {
        await this.states
          .updateOne(
            {
              ownerKey: owner.key,
              [`couponCodes.${max - 1}`]: { $exists: false },
            },
            {
              $addToSet: { couponCodes: couponCode },
              $set: {
                customerId: owner.customerId,
                deviceId: owner.deviceId,
                expiresAt: this.expiryOf(owner, now),
              },
            },
            { upsert: true },
          )
          .exec();
        return CouponCodeAdded.Added;
      } catch (error) {
        if (!isDuplicateKeyOn(error, 'ownerKey')) throw error;
      }
    }
    return CouponCodeAdded.Full;
  }

  /** Removes a coupon code; false when the owner had not applied it. */
  async removeCouponCode(
    owner: CartOwner,
    couponCode: string,
    now: Date,
  ): Promise<boolean> {
    const result = await this.states
      .updateOne(
        { ownerKey: owner.key, couponCodes: couponCode },
        {
          $pull: { couponCodes: couponCode },
          $set: { expiresAt: this.expiryOf(owner, now) },
        },
      )
      .exec();
    return result.modifiedCount > 0;
  }

  /** Forgets every coupon code, e.g. once an order used them. */
  async clearCouponCodes(
    owner: CartOwner,
    session?: ClientSession,
  ): Promise<void> {
    await this.states
      .updateOne(
        { ownerKey: owner.key },
        { $set: { couponCodes: [] } },
        { session },
      )
      .exec();
  }

  /**
   * Deletes the guest states untouched since `before` (their expiry is
   * pushed back by `GUEST_CART_TTL_MS` on every change) and returns how many.
   */
  async deleteGuestStatesBefore(before: Date): Promise<number> {
    const result = await this.states
      .deleteMany({
        customerId: null,
        expiresAt: { $lt: new Date(before.getTime() + GUEST_CART_TTL_MS) },
      })
      .exec();
    return result.deletedCount;
  }

  /** Deletes the owner's state, e.g. a guest's once merged into an account. */
  async deleteByOwner(owner: CartOwner): Promise<void> {
    await this.states.deleteOne({ ownerKey: owner.key }).exec();
  }

  private expiryOf(owner: CartOwner, now: Date): Date | null {
    return owner.customerId === null
      ? new Date(now.getTime() + GUEST_CART_TTL_MS)
      : null;
  }
}
