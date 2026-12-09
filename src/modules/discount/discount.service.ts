import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Transaction } from '../../database/transaction-runner.js';
import type { CartOwner, Shopper } from '../shopping-cart/cart-owner.js';
import {
  CartStateRepository,
  CouponCodeAdded,
} from './cart-state.repository.js';
import {
  MAX_APPLIED_COUPON_CODES,
  normalizeCouponCode,
} from './coupon-code.js';
import {
  ANYONE,
  DISCOUNT_EXPIRED,
  DISCOUNT_NOT_ACTIVE,
  DISCOUNT_NOT_STARTED,
  DiscountCalculator,
  type DiscountShopper,
  ineligibility,
} from './discount-engine.js';
import { DiscountLimitation } from './discount-type.js';
import { DiscountUsageRepository } from './discount-usage.repository.js';
import { DiscountRepository } from './discount.repository.js';
import type { Discount } from './schemas/discount.schema.js';

export const COUPON_CANNOT_BE_USED_MESSAGE = 'The coupon code cannot be used';
export const COUPON_NOT_APPLIED_MESSAGE = 'Coupon code not applied';
export const COUPON_NO_LONGER_EXISTS = 'The coupon code no longer exists';
export const COUPON_NOT_VALID = 'The coupon code is not valid';

/**
 * Problems that applying a code answers with `COUPON_NOT_VALID` instead, so
 * guessing codes tells nothing about which exist, e.g. one not started yet.
 */
const HIDDEN_PROBLEMS: ReadonlySet<string> = new Set([
  DISCOUNT_NOT_ACTIVE,
  DISCOUNT_NOT_STARTED,
  DISCOUNT_EXPIRED,
]);

/** A coupon code the shopper applied; `problem` says why it does not count now. */
export interface AppliedCoupon {
  couponCode: string;
  /** Null when no discount has the code any more. */
  discount: Discount | null;
  problem: string | null;
}

/** The discounts a shopper gets, and the state of their coupon codes. */
export interface ShopperDiscounts {
  calculator: DiscountCalculator;
  coupons: AppliedCoupon[];
}

/** What a discount took off an order. */
export interface DiscountUse {
  discountId: number;
  amount: number;
}

/** The order the uses belong to. */
export interface DiscountedOrder {
  orderId: number;
  customOrderNumber: string;
  customerId: number | null;
}

/** A discount the order used is gone, inactive or used up. */
export class DiscountUnavailableError extends Error {
  constructor(readonly discountId: number) {
    super(`Discount ${discountId} can no longer be used`);
  }
}

const cannotUse = (...errors: string[]): BadRequestException =>
  new BadRequestException({ message: COUPON_CANNOT_BE_USED_MESSAGE, errors });

/**
 * Which discounts a shopper gets, their coupon codes, and the usage that
 * enforces discount limits, as nopCommerce's discount service. Discounts are
 * read from PostgreSQL on every request (no in-memory cache), so an
 * administrator's change applies at once.
 */
@Injectable()
export class DiscountService {
  constructor(
    private readonly discounts: DiscountRepository,
    private readonly usages: DiscountUsageRepository,
    private readonly cartStates: CartStateRepository,
  ) {}

  /**
   * The discounts anyone gets, without a coupon code, a role or an account,
   * for product lists.
   */
  async forAnyone(now: Date = new Date()): Promise<DiscountCalculator> {
    const current = await this.discounts.findCurrent(now);
    return new DiscountCalculator(
      current.filter(
        (discount) => ineligibility(discount, ANYONE, now) === null,
      ),
    );
  }

  /**
   * The product discounts an administrator's order edit gives new lines: the
   * customer's current discounts, without coupon codes, and only unlimited
   * ones, since an edit records no discount use.
   */
  async forOrderEdit(
    customer: { customerId: number | null; roles: readonly string[] },
    now: Date = new Date(),
  ): Promise<DiscountCalculator> {
    const current = await this.discounts.findCurrent(now);
    const shopper: DiscountShopper = {
      customerId: customer.customerId,
      roles: customer.roles,
      couponCodes: [],
      customerUses: new Map(),
    };
    return new DiscountCalculator(
      current.filter(
        (discount) =>
          discount.discountLimitation === DiscountLimitation.Unlimited &&
          ineligibility(discount, shopper, now) === null,
      ),
    );
  }

  /** The discounts this shopper gets, with their roles and coupon codes. */
  async forShopper(
    { owner, roles }: Shopper,
    now: Date = new Date(),
  ): Promise<ShopperDiscounts> {
    const [current, couponCodes] = await Promise.all([
      this.discounts.findCurrent(now),
      this.cartStates.couponCodes(owner),
    ]);
    const shopper = await this.discountShopper(
      owner,
      roles,
      couponCodes,
      current,
    );
    return {
      calculator: new DiscountCalculator(
        current.filter(
          (discount) => ineligibility(discount, shopper, now) === null,
        ),
      ),
      coupons: await this.couponsOf(couponCodes, current, shopper, now),
    };
  }

  /**
   * Applies a coupon code to the shopper's cart. Applying it again changes
   * nothing. A minimum subtotal is not required yet: the cart says how much
   * more it needs.
   * @throws BadRequestException when no discount has the code, the shopper
   *   cannot use it now, or the cart has the most codes it may have. A code
   *   that is unknown, inactive, not started or expired gets the same
   *   `COUPON_NOT_VALID`.
   */
  async applyCoupon(
    { owner, roles }: Shopper,
    couponCode: string,
    now: Date = new Date(),
  ): Promise<void> {
    const code = normalizeCouponCode(couponCode);
    const [discount] = await this.discounts.findByCouponCodes([code]);
    const notValid = cannotUse(`${code}: ${COUPON_NOT_VALID}`);
    if (!discount) throw notValid;

    const shopper = await this.discountShopper(
      owner,
      roles,
      [code],
      [discount],
    );
    const problem = ineligibility(discount, shopper, now);
    if (problem && HIDDEN_PROBLEMS.has(problem)) throw notValid;
    if (problem) throw cannotUse(`${code}: ${problem}`);

    const added = await this.cartStates.addCouponCode(
      owner,
      code,
      MAX_APPLIED_COUPON_CODES,
      now,
    );
    if (added === CouponCodeAdded.Full) {
      throw cannotUse(
        `You can apply at most ${MAX_APPLIED_COUPON_CODES} coupon codes`,
      );
    }
  }

  /** @throws NotFoundException when the cart does not have the code applied. */
  async removeCoupon(
    owner: CartOwner,
    couponCode: string,
    now: Date = new Date(),
  ): Promise<void> {
    const code = normalizeCouponCode(couponCode);
    if (!(await this.cartStates.removeCouponCode(owner, code, now))) {
      throw new NotFoundException({
        message: COUPON_NOT_APPLIED_MESSAGE,
        errors: [`Coupon code ${code} is not applied to your cart`],
      });
    }
  }

  /**
   * Moves a guest's coupon codes to the customer they signed in as, with
   * their cart; codes past the limit are dropped.
   */
  async mergeCoupons(
    guest: CartOwner,
    customer: CartOwner,
    now: Date = new Date(),
  ): Promise<void> {
    if (guest.key === customer.key) return;
    const codes = await this.cartStates.couponCodes(guest);
    if (codes.length === 0) return;
    for (const code of codes) {
      await this.cartStates.addCouponCode(
        customer,
        code,
        MAX_APPLIED_COUPON_CODES,
        now,
      );
    }
    await this.cartStates.deleteByOwner(guest);
  }

  /** Forgets the owner's coupon codes, in the order's transaction. */
  clearCoupons(owner: CartOwner, session: Transaction): Promise<void> {
    return this.cartStates.clearCouponCodes(owner, session);
  }

  /**
   * Records the order's discounts in its transaction, enforcing their
   * limits: a limited discount counts one more use, and a per-customer one
   * checks the customer's uses first.
   * @throws DiscountUnavailableError when one is gone, inactive or used up:
   *   the transaction then places nothing.
   */
  async recordUses(
    order: DiscountedOrder,
    uses: readonly DiscountUse[],
    now: Date,
    session: Transaction,
  ): Promise<void> {
    if (uses.length === 0) return;
    const discounts = new Map(
      (
        await this.discounts.findByIds(
          uses.map((use) => use.discountId),
          session,
        )
      ).map((discount) => [discount.discountId, discount]),
    );
    const perCustomer = [...discounts.values()]
      .filter(
        (discount) =>
          discount.discountLimitation === DiscountLimitation.NTimesPerCustomer,
      )
      .map((discount) => discount.discountId);
    const customerUses =
      order.customerId !== null && perCustomer.length > 0
        ? await this.usages.countByCustomer(
            perCustomer,
            order.customerId,
            session,
          )
        : new Map<number, number>();

    for (const { discountId } of uses) {
      const discount = discounts.get(discountId);
      if (!discount?.active) throw new DiscountUnavailableError(discountId);
      if (discount.discountLimitation === DiscountLimitation.Unlimited) {
        continue;
      }
      if (
        discount.discountLimitation === DiscountLimitation.NTimesPerCustomer &&
        (order.customerId === null ||
          (customerUses.get(discountId) ?? 0) >= discount.limitationTimes)
      ) {
        throw new DiscountUnavailableError(discountId);
      }
      if (!(await this.discounts.takeUse(discountId, session))) {
        throw new DiscountUnavailableError(discountId);
      }
    }
    await this.usages.create(
      uses.map(({ discountId, amount }) => ({
        discountId,
        amount,
        orderId: order.orderId,
        customOrderNumber: order.customOrderNumber,
        customerId: order.customerId,
        createdAt: now,
        // Every limited discount took a use above, or the order failed.
        counted:
          discounts.get(discountId)?.discountLimitation !==
          DiscountLimitation.Unlimited,
      })),
      session,
    );
  }

  /**
   * Gives back the order's discount uses, in the transaction cancelling or
   * returning it: deletes them, and gives back to each discount the use the
   * order took from it, if it took one. Deleting makes a second call give
   * back nothing.
   */
  async giveBackUses(orderId: number, session: Transaction): Promise<void> {
    const usages = await this.usages.deleteByOrder(orderId, session);
    const idsWhere = (counted: boolean | undefined) =>
      usages
        .filter((usage) => usage.counted === counted)
        .map((usage) => usage.discountId);
    await this.discounts.giveBackUses(idsWhere(true), session);
    // Saved before `counted`: limited discounts took a use, as now.
    await this.discounts.giveBackUses(idsWhere(undefined), session, {
      onlyIfLimited: true,
    });
  }

  private async discountShopper(
    owner: CartOwner,
    roles: readonly string[],
    couponCodes: readonly string[],
    discounts: readonly Discount[],
  ): Promise<DiscountShopper> {
    const perCustomer = discounts
      .filter(
        (discount) =>
          discount.discountLimitation === DiscountLimitation.NTimesPerCustomer,
      )
      .map((discount) => discount.discountId);
    const customerUses =
      owner.customerId !== null && perCustomer.length > 0
        ? await this.usages.countByCustomer(perCustomer, owner.customerId)
        : new Map<number, number>();
    return { customerId: owner.customerId, roles, couponCodes, customerUses };
  }

  /** Each applied code with its discount and why it does not count, if so. */
  private async couponsOf(
    couponCodes: readonly string[],
    current: readonly Discount[],
    shopper: DiscountShopper,
    now: Date,
  ): Promise<AppliedCoupon[]> {
    if (couponCodes.length === 0) return [];
    const byCode = new Map<string, Discount>();
    for (const discount of current) {
      if (discount.couponCode !== null)
        byCode.set(discount.couponCode, discount);
    }
    // Codes of discounts that ended or were turned off since being applied.
    const others = await this.discounts.findByCouponCodes(
      couponCodes.filter((code) => !byCode.has(code)),
    );
    for (const discount of others) {
      if (discount.couponCode !== null)
        byCode.set(discount.couponCode, discount);
    }
    return couponCodes.map((couponCode) => {
      const discount = byCode.get(couponCode) ?? null;
      return {
        couponCode,
        discount,
        problem: discount
          ? ineligibility(discount, shopper, now)
          : COUPON_NO_LONGER_EXISTS,
      };
    });
  }
}
