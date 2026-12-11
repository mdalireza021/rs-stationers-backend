import { Injectable } from '@nestjs/common';
import { type Coupon, CouponRepository } from './coupon.repository.js';
import { CouponErrorCode, CouponException } from './coupon.errors.js';

/** Which customers and which products a coupon is for. */
@Injectable()
export class CouponEligibilityService {
  constructor(private readonly coupons: CouponRepository) {}

  /**
   * The customer's id, once they are known to qualify.
   * @throws CouponException COUPON_CUSTOMER_NOT_ELIGIBLE for a guest, a
   *   customer not on the coupon's list, or a first-order coupon of someone
   *   who has ordered before.
   */
  async assertCustomer(
    coupon: Coupon,
    customerId: number | null,
  ): Promise<number> {
    const refuse = (detail: string) =>
      new CouponException(CouponErrorCode.CustomerNotEligible, detail);
    if (customerId === null) throw refuse('Sign in to use a coupon');
    if (
      (await this.coupons.isListedCustomer(coupon.id, customerId)) === false
    ) {
      throw refuse('This coupon is for other customers');
    }
    if (coupon.firstOrderOnly && (await this.coupons.hasOrder(customerId))) {
      throw refuse('This coupon is for a first order only');
    }
    return customerId;
  }

  /**
   * Which of the products (row ids) the coupon takes money off. A coupon for
   * specific products or categories with none listed matches nothing.
   */
  async eligibleProducts(
    coupon: Coupon,
    productIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    switch (coupon.applicabilityScope) {
      case 'ALL_PRODUCTS':
        return new Set(productIds);
      case 'SPECIFIC_PRODUCTS':
        return this.coupons.listedProducts(coupon.id, productIds);
      case 'SPECIFIC_CATEGORIES':
        return this.coupons.productsInListedCategories(coupon.id, productIds);
    }
  }
}
