import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { ActivityLogService } from './activity-log.service.js';
import {
  AdminActivityLogPageDto,
  AdminActivityLogPageResponseDto,
  AdminActivityLogQueryDto,
} from './dto/admin-activity-log.dto.js';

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
}
