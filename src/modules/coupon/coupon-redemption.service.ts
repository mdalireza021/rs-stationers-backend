import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import {
  couponRedemptionItems,
  couponRedemptions,
  coupons,
} from '../../database/schema/coupon.js';
import { customers } from '../../database/schema/customer.js';
import { orders } from '../../database/schema/order.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import type { Transaction } from '../../database/transaction-runner.js';
import { OrderStatus } from '../order/order-status.js';
import type { CouponPreview } from './coupon-validation.service.js';
import { CouponErrorCode, CouponException } from './coupon.errors.js';

/** The order that takes a coupon's use. */
export interface CouponReservation {
  /** What checkout showed, and the coupon as it then was. */
  coupon: CouponPreview;
  orderId: number;
  customerId: number;
  /** The order's, so a retried checkout is one use. */
  idempotencyKey: string;
  now: Date;
}

/** The constraint a database error broke, however deeply it is wrapped. */
function constraintOf(error: unknown): string | undefined {
  for (let e = error; e && typeof e === 'object';) {
    const { constraint, cause } = e as {
      constraint?: unknown;
      cause?: unknown;
    };
    if (typeof constraint === 'string') return constraint;
    e = cause;
  }
  return undefined;
}

const open = (orderId: number) =>
  and(
    eq(couponRedemptions.orderId, orderId),
    eq(couponRedemptions.status, 'RESERVED'),
  );

/**
 * The life of an order's coupon use: reserved with the order, redeemed once it
 * is paid, released if it is cancelled. Each step runs in the transaction that
 * changes the order, touches only a `RESERVED` row, and so may be repeated.
 */
@Injectable()
export class CouponRedemptionService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Takes one use for an order already saved in `tx`. The coupon is locked, so
   * the trigger of migration `0018` counts every earlier use.
   * @throws CouponException when the coupon changed or ended since checkout
   *   read it, no use is left, or a first-order coupon meets a second order.
   *   The transaction must then be rolled back.
   */
  async reserve(
    tx: Transaction,
    { coupon, orderId, customerId, idempotencyKey, now }: CouponReservation,
  ): Promise<void> {
    if (coupon.firstOrderOnly) {
      await this.assertFirstOrder(tx, customerId, orderId);
    }
    await this.assertUnchanged(tx, coupon, now);

    let redemptionId: string;
    try {
      const [row] = await tx
        .insert(couponRedemptions)
        .values({
          couponId: coupon.couponId,
          customerId,
          orderId,
          idempotencyKey,
          couponCodeSnapshot: coupon.code,
          discountTypeSnapshot: coupon.discountType,
          discountAmount: coupon.discountAmount,
          shippingDiscountAmount: coupon.shippingDiscountAmount,
          currency: coupon.currency,
          reservedAt: now,
        })
        .returning({ id: couponRedemptions.id });
      redemptionId = row.id;
    } catch (error) {
      const constraint = constraintOf(error);
      if (constraint === 'coupon_total_usage_limit') {
        throw new CouponException(
          CouponErrorCode.UsageLimitReached,
          'All its uses have been taken',
        );
      }
      if (constraint === 'coupon_customer_usage_limit') {
        throw new CouponException(
          CouponErrorCode.CustomerUsageLimitReached,
          'You have used it as often as it allows',
        );
      }
      throw error;
    }

    const lines = coupon.lines.filter((line) => line.eligible);
    await tx.insert(couponRedemptionItems).values(
      lines.map((line) => ({
        redemptionId,
        lineNumber: line.lineNumber,
        productId: line.productId,
        variantId: line.variantId,
        quantity: line.quantity,
        lineSubtotal: line.lineSubtotal,
        discountAmount: line.discountAmount,
      })),
    );
  }

  /** The order has been paid: its use is spent. A lapsed one is not. */
  async redeem(tx: Transaction, orderId: number, now: Date): Promise<void> {
    await tx
      .update(couponRedemptions)
      .set({ status: 'REDEEMED', redeemedAt: now })
      .where(
        and(
          open(orderId),
          or(
            isNull(couponRedemptions.expiresAt),
            sql`${couponRedemptions.expiresAt} > clock_timestamp()`,
          ),
        ),
      );
  }

  /** The order will not be paid: its use is free again. */
  async release(tx: Transaction, orderId: number): Promise<void> {
    await tx
      .update(couponRedemptions)
      .set({ status: 'RELEASED' })
      .where(open(orderId));
  }

  /**
   * Marks lapsed reservations. They stopped counting when they lapsed, so a
   * late run takes no use from anyone.
   * @returns how many were marked.
   */
  async expireOverdue(now: Date = new Date()): Promise<number> {
    const rows = await this.db
      .update(couponRedemptions)
      .set({ status: 'EXPIRED' })
      .where(
        and(
          eq(couponRedemptions.status, 'RESERVED'),
          isNotNull(couponRedemptions.expiresAt),
          lte(couponRedemptions.expiresAt, now),
        ),
      )
      .returning({ id: couponRedemptions.id });
    return rows.length;
  }

  /** Locks the customer, so two "first" orders cannot both pass. */
  private async assertFirstOrder(
    tx: Transaction,
    customerId: number,
    orderId: number,
  ): Promise<void> {
    await tx
      .select({ id: customers.customerId })
      .from(customers)
      .where(eq(customers.customerId, customerId))
      .for('no key update');
    const earlier = await tx
      .select({ id: orders.orderId })
      .from(orders)
      .where(
        and(
          eq(orders.customerId, customerId),
          ne(orders.orderId, orderId),
          ne(orders.orderStatus, OrderStatus.Cancelled),
        ),
      )
      .limit(1);
    if (earlier.length > 0) {
      throw new CouponException(
        CouponErrorCode.CustomerNotEligible,
        'This coupon is for a first order only',
      );
    }
  }

  private async assertUnchanged(
    tx: Transaction,
    preview: CouponPreview,
    now: Date,
  ): Promise<void> {
    const [coupon] = await tx
      .select()
      .from(coupons)
      .where(eq(coupons.id, preview.couponId))
      .for('no key update');
    if (!coupon || coupon.deletedAt || coupon.status !== 'ACTIVE') {
      throw new CouponException(
        CouponErrorCode.Inactive,
        'It has been switched off',
      );
    }
    if (coupon.expiresAt && now >= coupon.expiresAt) {
      throw new CouponException(CouponErrorCode.Expired, 'Its time is over');
    }
    if (coupon.updatedAt.getTime() !== preview.couponUpdatedAt.getTime()) {
      throw new CouponException(
        CouponErrorCode.NotApplicable,
        'The coupon changed during checkout; review the order again',
      );
    }
  }
}
