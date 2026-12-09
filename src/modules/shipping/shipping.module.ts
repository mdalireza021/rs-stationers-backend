import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { DirectoryModule } from '../directory/directory.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AdminShippingController } from './admin-shipping.controller.js';
import { ShippingAdminService } from './shipping-admin.service.js';
import { ShippingMethodRepository } from './shipping-method.repository.js';
import { ShippingRateRepository } from './shipping-rate.repository.js';
import { ShippingService } from './shipping.service.js';

/**
 * Shipping methods and their rates by district and city, as nopCommerce's
 * shipping methods with a rate-by-place provider, and their admin routes.
 */
@Module({
  imports: [
    IdSequenceModule,
    // Places must be published districts and cities.
    DirectoryModule,
    // For the free-shipping amount.
    SettingsModule,
  ],
  controllers: [AdminShippingController],
  providers: [
    ShippingService,
    ShippingAdminService,
    ShippingMethodRepository,
    ShippingRateRepository,
  ],
  // Checkout prices shipping. The directory admin counts rates for a place
  // before deleting it.
  exports: [ShippingService, ShippingRateRepository],
})
export class ShippingModule {}
