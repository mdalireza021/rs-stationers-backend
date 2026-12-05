import { Module } from '@nestjs/common';
import { CustomerModule } from '../customer/customer.module.js';
import { ShippingModule } from '../shipping/shipping.module.js';
import { AdminDirectoryController } from './admin-directory.controller.js';
import { DirectoryAdminService } from './directory-admin.service.js';
import { DirectoryModule } from './directory.module.js';

/**
 * The directory admin routes. A module of its own because deleting a place
 * checks customers and shipping rates, whose modules import DirectoryModule.
 */
@Module({
  imports: [DirectoryModule, CustomerModule, ShippingModule],
  controllers: [AdminDirectoryController],
  providers: [DirectoryAdminService],
})
export class DirectoryAdminModule {}
