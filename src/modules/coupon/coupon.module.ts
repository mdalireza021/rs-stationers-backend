import { Module } from '@nestjs/common';
import { CatalogLinesModule } from '../catalog-lines/catalog-lines.module.js';
import { CouponCalculationService } from './coupon-calculation.service.js';
import { CouponEligibilityService } from './coupon-eligibility.service.js';
import { CouponValidationService } from './coupon-validation.service.js';
import { CouponRepository } from './coupon.repository.js';

/** Whether a coupon applies to a cart and what it takes off. */
@Module({
  imports: [CatalogLinesModule],
  providers: [
    CouponRepository,
    CouponCalculationService,
    CouponEligibilityService,
    CouponValidationService,
  ],
  exports: [
    CouponCalculationService,
    CouponEligibilityService,
    CouponValidationService,
  ],
})
export class CouponModule {}
