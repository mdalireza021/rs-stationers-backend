import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AdminDiscountController } from './admin-discount.controller.js';
import { DiscountAdminService } from './discount-admin.service.js';
import { DiscountDataModule } from './discount-data.module.js';

/**
 * The discount admin API. Kept apart from `DiscountDataModule` because it
 * checks discount targets against the catalog, which itself prices with
 * discounts.
 */
@Module({
  imports: [DiscountDataModule, CatalogModule],
  controllers: [AdminDiscountController],
  providers: [DiscountAdminService],
})
export class DiscountModule {}
