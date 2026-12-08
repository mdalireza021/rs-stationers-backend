import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { DeviceAssociationService } from './device-association.service.js';
import { MobileDeviceRepository } from './mobile-device.repository.js';
import {
  MobileDevice,
  MobileDeviceSchema,
} from './schemas/mobile-device.schema.js';

/**
 * Device storage without the routes, so the customer module can follow
 * sign-ins: `MobileApiModule` itself imports `CustomerModule`.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MobileDevice.name, schema: MobileDeviceSchema },
    ]),
    IdSequenceModule,
  ],
  providers: [
    MobileDeviceRepository,
    DeviceAssociationService,
    TransactionRunner,
  ],
  exports: [MobileDeviceRepository, DeviceAssociationService],
})
export class MobileDeviceDataModule {}
