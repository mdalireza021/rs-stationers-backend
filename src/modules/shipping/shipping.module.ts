import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { DirectoryModule } from '../directory/directory.module.js';
import { AdminShippingController } from './admin-shipping.controller.js';
import { ShippingAdminService } from './shipping-admin.service.js';
import { ShippingMethodRepository } from './shipping-method.repository.js';
import { ShippingResolverService } from './shipping-resolver.service.js';

/**
 * Shipping methods with one charge each, the districts they deliver to, and
 * their admin routes.
 */
@Module({
  imports: [
    IdSequenceModule,
    // Districts and areas.
    DirectoryModule,
  ],
  controllers: [AdminShippingController],
  providers: [
    ShippingResolverService,
    ShippingAdminService,
    ShippingMethodRepository,
    TransactionRunner,
  ],
  // Checkout and order editing resolve shipping. The directory admin checks
  // for a district's method before deleting it.
  exports: [ShippingResolverService, ShippingMethodRepository],
})
export class ShippingModule {}
