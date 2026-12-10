import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CustomerModule } from '../customer/customer.module.js';
import { ShippingModule } from '../shipping/shipping.module.js';
import { AdminDirectoryController } from './admin-directory.controller.js';
import { DirectoryAdminService } from './directory-admin.service.js';
import { DirectoryModule } from './directory.module.js';

/**
 * The directory admin routes. A module of its own because deleting a place
 * checks customers and shipping mappings, whose modules import DirectoryModule.
 */
@Module({
  imports: [DirectoryModule, CustomerModule, ShippingModule, IdSequenceModule],
  controllers: [AdminDirectoryController],
  providers: [DirectoryAdminService, TransactionRunner],
})
export class DirectoryAdminModule {}
