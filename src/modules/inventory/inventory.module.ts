import { Module } from '@nestjs/common';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { AdminInventoryController } from './admin-inventory.controller.js';
import { AdminReservationsController } from './admin-reservations.controller.js';
import { InventoryRepository } from './inventory.repository.js';
import { InventoryService } from './inventory.service.js';
import { OrderStockService } from './order-stock.service.js';
import { ReservationJobsController } from './reservation-jobs.controller.js';
import { ReservationRepository } from './reservation.repository.js';
import { ReservationsService } from './reservations.service.js';

/**
 * Stock levels, their history and reservations. Orders hold and dispatch
 * their variant lines through `OrderStockService`.
 */
@Module({
  imports: [IdSequenceModule],
  controllers: [
    AdminInventoryController,
    AdminReservationsController,
    ReservationJobsController,
  ],
  providers: [
    InventoryService,
    ReservationsService,
    OrderStockService,
    InventoryRepository,
    ReservationRepository,
    TransactionRunner,
  ],
  exports: [InventoryService, ReservationsService, OrderStockService],
})
export class InventoryModule {}
