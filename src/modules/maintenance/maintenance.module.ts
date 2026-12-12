import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CouponModule } from '../coupon/coupon.module.js';
import { CronSecretGuard } from '../../common/guards/cron-secret.guard.js';
import { ShoppingCartDataModule } from '../shopping-cart/shopping-cart-data.module.js';
import { AdminMaintenanceController } from './admin-maintenance.controller.js';
import { PurgeJobsController } from './purge-jobs.controller.js';
import { DatabaseInfoReader } from './database-info.reader.js';
import { ExpiredDataPurger } from './expired-data-purger.service.js';
import { MaintenanceService } from './maintenance.service.js';

@Module({
  imports: [
    // Guests' cart and wishlist lines, and their cart states.
    ShoppingCartDataModule,
    // Revoked tokens expire with the token.
    AuthModule,
    // Lapsed coupon reservations.
    CouponModule,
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
