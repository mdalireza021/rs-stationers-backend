import { Controller, Delete, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { ApiIdParam, ApiNotFound } from '../catalog/admin-docs.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { ActivityLogService } from './activity-log.service.js';
import {
  AdminActivityLogClearedDto,
  AdminActivityLogClearedResponseDto,
  AdminActivityLogDetailDto,
  AdminActivityLogDetailResponseDto,
  AdminActivityLogPageDto,
  AdminActivityLogPageResponseDto,
  AdminActivityLogQueryDto,
} from './dto/admin-activity-log.dto.js';

const ACTIVITY_LOG_ID = 'activityLogId';

@ApiTags(API_TAGS.ADMIN_ACTIVITY_LOG)
@RequirePermission(Permission.ManageActivityLog)
@Controller('admin/activity-log')
export class AdminActivityLogController {
  constructor(private readonly activityLog: ActivityLogService) {}

  @Get()
  @ResponseMessage('Activity log')
  @ApiOperation({
    summary: 'List the activity log',
    description:
      'Requires the `deviceId` header and the `Token` of a customer with the `ManageActivityLog` permission. Every successful change made through the admin API, newest first: who made it, the route and its parameters, and when. Request bodies are not kept, and entries are removed after a year.',
  })
  @ApiOkResponse({ type: AdminActivityLogPageResponseDto })
  list(
    @Query() query: AdminActivityLogQueryDto,
  ): Promise<AdminActivityLogPageDto> {
    return this.activityLog.list(query);
  }

  @Delete()
  @ResponseMessage('Activity log cleared')
  @ApiOperation({
    summary: 'Clear the activity log',
    description:
      'Requires the `deviceId` header and the `Token` of a customer with the `ManageActivityLog` permission. Permanently deletes every entry; it cannot be undone, so ask the administrator to confirm first. The request itself is then logged, so the log is never left without a trace of who cleared it.',
  })
  @ApiOkResponse({ type: AdminActivityLogClearedResponseDto })
  clear(): Promise<AdminActivityLogClearedDto> {
    return this.activityLog.clear();
  }

  @Get(`:${ACTIVITY_LOG_ID}`)
  @ResponseMessage('Activity log entry')
  @ApiOperation({
    summary: 'Get an activity log entry',
    description:
      'Requires the `deviceId` header and the `Token` of a customer with the `ManageActivityLog` permission. One entry with the administrator who made the change (`admin` is null if that account was deleted). Request bodies are never kept.',
  })
  @ApiIdParam(ACTIVITY_LOG_ID, 31)
  @ApiOkResponse({ type: AdminActivityLogDetailResponseDto })
  @ApiNotFound('activity log entry')
  get(
    @Param(ACTIVITY_LOG_ID, ParsePositiveIntPipe) activityLogId: number,
  ): Promise<AdminActivityLogDetailDto> {
    return this.activityLog.get(activityLogId);
  }
}
