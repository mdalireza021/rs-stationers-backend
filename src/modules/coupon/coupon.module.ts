import { Module } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CatalogLinesModule } from '../catalog-lines/catalog-lines.module.js';
import { AdminCouponsController } from './admin-coupons.controller.js';
import { CouponAdminRepository } from './coupon-admin.repository.js';
import { CouponAdminService } from './coupon-admin.service.js';
import { CouponCalculationService } from './coupon-calculation.service.js';
import { CouponEligibilityService } from './coupon-eligibility.service.js';
import { CouponRedemptionService } from './coupon-redemption.service.js';
import { CouponValidationService } from './coupon-validation.service.js';
import { CouponRepository } from './coupon.repository.js';

/** Whether a coupon applies, what it takes off, and each order's use of it. */
@Module({
  imports: [CatalogLinesModule],
  controllers: [AdminCouponsController],
  providers: [
    CouponAdminService,
    CouponAdminRepository,
    TransactionRunner,
    CouponRepository,
    CouponCalculationService,
    CouponEligibilityService,
    CouponValidationService,
    CouponRedemptionService,
  ],
  exports: [
    CouponRepository,
    CouponCalculationService,
    CouponEligibilityService,
    CouponValidationService,
    CouponRedemptionService,
  ],
})
export class CouponModule {}
