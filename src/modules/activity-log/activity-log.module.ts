import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { CustomerModule } from '../customer/customer.module.js';
import { ActivityLogInterceptor } from './activity-log.interceptor.js';
import { ActivityLogRepository } from './activity-log.repository.js';
import { ActivityLogService } from './activity-log.service.js';
import { AdminActivityLogController } from './admin-activity-log.controller.js';

/**
 * The admin activity log. Its interceptor is global: it records changes made
 * through any route that requires an admin permission.
 */
@Module({
  // The detail view names the administrator.
  imports: [IdSequenceModule, CustomerModule],
  controllers: [AdminActivityLogController],
  providers: [
    ActivityLogService,
    ActivityLogRepository,
    { provide: APP_INTERCEPTOR, useClass: ActivityLogInterceptor },
  ],
})
export class ActivityLogModule {}
