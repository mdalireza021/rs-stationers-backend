import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { CartStateRepository } from './cart-state.repository.js';
import { DiscountUsageRepository } from './discount-usage.repository.js';
import { DiscountRepository } from './discount.repository.js';
import { DiscountService } from './discount.service.js';

/**
 * Discounts, their usage and the coupon codes of carts, without the admin
 * routes: the catalog, the cart and orders price with it, and the admin
 * module (which needs the catalog) builds on it.
 */
@Module({
  imports: [IdSequenceModule],
  providers: [
    DiscountRepository,
    DiscountUsageRepository,
    CartStateRepository,
    DiscountService,
  ],
  exports: [
    DiscountRepository,
    DiscountUsageRepository,
    DiscountService,
    CartStateRepository,
  ],
})
export class DiscountDataModule {}
