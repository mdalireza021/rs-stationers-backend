import { Module } from '@nestjs/common';
import { CustomerModule } from '../customer/customer.module.js';
import { AdminReportController } from './admin-report.controller.js';
import { ReportRepository } from './report.repository.js';
import { ReportService } from './report.service.js';

@Module({
  imports: [
    // Who the top customers are.
    CustomerModule,
  ],
  controllers: [AdminReportController],
  providers: [ReportService, ReportRepository],
})
export class ReportModule {}
