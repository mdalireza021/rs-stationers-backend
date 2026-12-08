import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Product, ProductSchema } from '../catalog/schemas/product.schema.js';
import { CustomerModule } from '../customer/customer.module.js';
import {
  Customer,
  CustomerSchema,
} from '../customer/schemas/customer.schema.js';
import { Order, OrderSchema } from '../order/schemas/order.schema.js';
import { AdminReportController } from './admin-report.controller.js';
import { ReportRepository } from './report.repository.js';
import { ReportService } from './report.service.js';

@Module({
  imports: [
    // Reads only; the feature modules own these collections and their writes.
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Product.name, schema: ProductSchema },
    ]),
    // Who the top customers are.
    CustomerModule,
  ],
  controllers: [AdminReportController],
  providers: [ReportService, ReportRepository],
})
export class ReportModule {}
