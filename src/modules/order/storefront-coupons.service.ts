import { Injectable } from '@nestjs/common';
import { CouponRepository } from '../coupon/coupon.repository.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import type { AvailableCouponListDto } from './dto/storefront-coupon.dto.js';

/** The coupons of a signed-in customer in the storefront apps. */
@Injectable()
export class StorefrontCouponsService {
  constructor(
    private readonly sessions: CustomerSessionService,
    private readonly coupons: CouponRepository,
  ) {}

  async available(
    session: CustomerTokenClaims,
    now: Date = new Date(),
  ): Promise<AvailableCouponListDto> {
    const { customerId } = await this.sessions.load(session);
    const coupons = await this.coupons.available(customerId, now);
    return {
      Items: coupons.map((coupon) => ({
        CouponCode: coupon.code,
        Name: coupon.name,
        Description: coupon.description,
        DiscountType: coupon.discountType,
        DiscountValue: Number(coupon.discountValue),
        MinimumOrderAmount: Number(coupon.minimumOrderAmount),
        MaximumDiscountAmount:
          coupon.maximumDiscountAmount === null
            ? null
            : Number(coupon.maximumDiscountAmount),
        ExpiresAt: coupon.expiresAt,
        FirstOrderOnly: coupon.firstOrderOnly,
        ApplicabilityScope: coupon.applicabilityScope,
      })),
    };
  }
}
