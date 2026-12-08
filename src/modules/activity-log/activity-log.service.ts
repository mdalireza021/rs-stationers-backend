import { Injectable } from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import type { Permission } from '../security/permissions.js';
import {
  type ActivityLogInput,
  ActivityLogRepository,
} from './activity-log.repository.js';
import type {
  AdminActivityLogEntryDto,
  AdminActivityLogPageDto,
  AdminActivityLogQueryDto,
} from './dto/admin-activity-log.dto.js';
import type { ActivityLog } from './schemas/activity-log.schema.js';

/** Records and lists the changes administrators made. */
@Injectable()
export class ActivityLogService {
  constructor(
    private readonly entries: ActivityLogRepository,
    private readonly ids: IdSequenceService,
  ) {}

  async record(entry: Omit<ActivityLogInput, 'activityLogId'>): Promise<void> {
    const activityLogId = await this.ids.next(ID_SEQUENCES.ACTIVITY_LOG);
    await this.entries.insert({ activityLogId, ...entry });
  }

  async list(
    query: AdminActivityLogQueryDto,
  ): Promise<AdminActivityLogPageDto> {
    const { pageNumber, pageSize, customerId, permission, createdFrom } = query;
    const page = await this.entries.findPage(
      {
        customerId,
        permission,
        createdFrom,
        createdTo: query.createdTo,
        q: query.q || undefined,
      },
      { pageNumber, pageSize },
    );
    return {
      items: page.items.map(toEntryDto),
      pageNumber,
      pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, pageSize),
    };
  }
}

function toEntryDto(entry: ActivityLog): AdminActivityLogEntryDto {
  return {
    activityLogId: entry.activityLogId,
    customerId: entry.customerId,
    permission: entry.permission as Permission,
    summary: entry.summary,
    method: entry.method,
    route: entry.route,
    params: entry.params ?? {},
    query: entry.query ?? {},
    ipAddress: entry.ipAddress,
    createdAt: entry.createdAt!,
  };
}
