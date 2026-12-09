import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CronSecretGuard } from '../../common/guards/cron-secret.guard.js';
import { DiscountDataModule } from '../discount/discount-data.module.js';
import { ShoppingCartDataModule } from '../shopping-cart/shopping-cart-data.module.js';
import { AdminMaintenanceController } from './admin-maintenance.controller.js';
import { PurgeJobsController } from './purge-jobs.controller.js';
import { DatabaseInfoReader } from './database-info.reader.js';
import { ExpiredDataPurger } from './expired-data-purger.service.js';
import { MaintenanceService } from './maintenance.service.js';

@Module({
  imports: [
    // Guests' cart and wishlist lines.
    ShoppingCartDataModule,
    // Guests' applied coupon codes.
    DiscountDataModule,
    // Revoked tokens expire with the token.
    AuthModule,
  ],
  controllers: [AdminMaintenanceController, PurgeJobsController],
  providers: [
    MaintenanceService,
    DatabaseInfoReader,
    ExpiredDataPurger,
    CronSecretGuard,
  ],
})
export class MaintenanceModule {}
