import { Module } from '@nestjs/common';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { ShoppingCartDataModule } from '../shopping-cart/shopping-cart-data.module.js';
import { AdminMaintenanceController } from './admin-maintenance.controller.js';
import { DatabaseInfoReader } from './database-info.reader.js';
import { MaintenanceService } from './maintenance.service.js';

@Module({
  imports: [
    // Guests' cart and wishlist lines.
    ShoppingCartDataModule,
    // Guests' applied coupon codes.
    DiscountDataModule,
  ],
  controllers: [AdminMaintenanceController],
  providers: [MaintenanceService, DatabaseInfoReader],
})
export class MaintenanceModule {}
