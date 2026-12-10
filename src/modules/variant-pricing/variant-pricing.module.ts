import { Module } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { VariantsModule } from '../variants/variants.module.js';
import { AdminPricingController } from './admin-pricing.controller.js';
import { AdminPricingService } from './admin-pricing.service.js';
import { PricingRepository } from './pricing.repository.js';
import { PricingService } from './pricing.service.js';

/** The prices of variants. Stock and promotions are not handled here. */
@Module({
  imports: [VariantsModule],
  controllers: [AdminPricingController],
  providers: [
    AdminPricingService,
    PricingService,
    PricingRepository,
    TransactionRunner,
  ],
  exports: [PricingService, PricingRepository],
})
export class VariantPricingModule {}
