import { Module } from '@nestjs/common';
import { CatalogLinesModule } from '../catalog-lines/catalog-lines.module.js';
import { CouponCalculationService } from './coupon-calculation.service.js';
import { CouponEligibilityService } from './coupon-eligibility.service.js';
import { CouponRedemptionService } from './coupon-redemption.service.js';
import { CouponValidationService } from './coupon-validation.service.js';
import { CouponRepository } from './coupon.repository.js';

/** Whether a coupon applies, what it takes off, and each order's use of it. */
@Module({
  imports: [CatalogLinesModule],
  providers: [
    CouponRepository,
    CouponCalculationService,
    CouponEligibilityService,
    CouponValidationService,
    CouponRedemptionService,
  ],
  exports: [
    CouponCalculationService,
    CouponEligibilityService,
    CouponValidationService,
    CouponRedemptionService,
  ],
})
export class CouponModule {}
