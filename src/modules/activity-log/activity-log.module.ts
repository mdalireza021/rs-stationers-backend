import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { ActivityLogInterceptor } from './activity-log.interceptor.js';
import { ActivityLogRepository } from './activity-log.repository.js';
import { ActivityLogService } from './activity-log.service.js';
import { AdminActivityLogController } from './admin-activity-log.controller.js';
import {
  ActivityLog,
  ActivityLogSchema,
} from './schemas/activity-log.schema.js';

/**
 * The admin activity log. Its interceptor is global: it records changes made
 * through any route that requires an admin permission.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ActivityLog.name, schema: ActivityLogSchema },
    ]),
    IdSequenceModule,
  ],
  controllers: [AdminActivityLogController],
  providers: [
    ActivityLogService,
    ActivityLogRepository,
    { provide: APP_INTERCEPTOR, useClass: ActivityLogInterceptor },
  ],
})
export class ActivityLogModule {}
