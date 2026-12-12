import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { ProductManagementModule } from '../product-management/product-management.module.js';
import { AdminWidgetZonesController } from './admin-widget-zones.controller.js';
import { WidgetZoneAdminService } from './widget-zone-admin.service.js';
import { WidgetZoneRepository } from './widget-zone.repository.js';

/** Widget zones: hand-picked, ordered product lists an administrator manages. */
@Module({
  imports: [
    // Ids of new zones.
    IdSequenceModule,
    // The product list and search that zones reuse.
    ProductManagementModule,
  ],
  controllers: [AdminWidgetZonesController],
  providers: [WidgetZoneAdminService, WidgetZoneRepository, TransactionRunner],
  exports: [WidgetZoneRepository],
})
export class WidgetZoneModule {}
