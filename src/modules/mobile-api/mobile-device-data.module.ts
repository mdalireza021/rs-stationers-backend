import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { DeviceAssociationService } from './device-association.service.js';
import { MobileDeviceRepository } from './mobile-device.repository.js';

/**
 * Device storage without the routes, so the customer module can follow
 * sign-ins: `MobileApiModule` itself imports `CustomerModule`.
 */
@Module({
  imports: [IdSequenceModule],
  providers: [
    MobileDeviceRepository,
    DeviceAssociationService,
    TransactionRunner,
  ],
  exports: [MobileDeviceRepository, DeviceAssociationService],
})
export class MobileDeviceDataModule {}
