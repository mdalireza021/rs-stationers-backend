import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminAppLandingController } from './admin-app-landing.controller.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import {
  StoreSettingsRecord,
  StoreSettingsRecordSchema,
} from './schemas/store-settings.schema.js';
import { SettingsRepository } from './settings.repository.js';
import { SettingsService } from './settings.service.js';

/** Store settings, as nopCommerce's settings, with their admin routes. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: StoreSettingsRecord.name, schema: StoreSettingsRecordSchema },
    ]),
  ],
  controllers: [AdminSettingsController, AdminAppLandingController],
  providers: [SettingsService, SettingsRepository],
  // Shipping and checkout read the settings.
  exports: [SettingsService],
})
export class SettingsModule {}
