import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  ItemTypeDto,
  ItemTypeListResponseDto,
  PushAudienceDto,
  PushAudienceQueryDto,
  PushAudienceResponseDto,
  PushHistoryQueryDto,
  PushNotificationDto,
  PushNotificationPageDto,
  PushNotificationPageResponseDto,
  PushNotificationResponseDto,
  SendCampaignDto,
} from './dto/push.dto.js';
import {
  NOTIFICATION_TYPES,
  needsItemId,
  notificationTypeLabel,
} from './notification-type.js';
import { PushService } from './push.service.js';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManagePush` permission.';

const MAX_IDEMPOTENCY_KEY = 100;

@ApiTags(API_TAGS.ADMIN_PUSH)
@RequirePermission(Permission.ManagePush)
@Controller('admin/push')
export class AdminPushController {
  constructor(private readonly push: PushService) {}

  @Get('item-types')
  @ResponseMessage('Item types')
  @ApiOperation({
    summary: 'List the item types',
    description: `${ADMIN_NOTE} What tapping a push can open, for a dropdown. The numbers are the apps' \`NotificationType\`. Types that need an item need \`itemId\`.`,
  })
  @ApiOkResponse({ type: ItemTypeListResponseDto })
  itemTypes(): ItemTypeDto[] {
    return NOTIFICATION_TYPES.map((type) => ({
      value: type,
      label: notificationTypeLabel(type),
      needsItemId: needsItemId(type),
    }));
  }

  @Get('audience')
  @ResponseMessage('Audience')
  @ApiOperation({
    summary: 'Count the devices a campaign would reach',
    description: `${ADMIN_NOTE} Android devices only. Show it before sending to everyone.`,
  })
  @ApiOkResponse({ type: PushAudienceResponseDto })
  @ApiBadRequestResponse({
    description: 'The query is invalid. `errors` lists every problem.',
    type: ApiErrorResponseDto,
  })
  async audience(
    @Query() query: PushAudienceQueryDto,
  ): Promise<PushAudienceDto> {
    return { devices: await this.push.audience(query) };
  }

  @Post('send')
  @ResponseMessage('Push sent')
  @ApiOperation({
    summary: 'Send a campaign push',
    description: `${ADMIN_NOTE} Sends to all Android devices, one device by \`subscriptionId\`, or one customer's devices. The message is a saved template, inline \`title\` and \`body\`, or a template with fields overriding it. A large send goes out in batches: while the result's \`status\` is \`sending\`, call \`POST /admin/push/{pushNotificationId}/continue\` until it is not. Send an \`Idempotency-Key\` header so a retry never sends twice.`,
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Up to 100 characters; a repeat returns the first send.',
  })
  @ApiCreatedResponse({ type: PushNotificationResponseDto })
  @ApiBadRequestResponse({
    description:
      'The body is invalid, the template or item does not exist, or the device is not registered. `errors` lists every problem.',
    type: ApiErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'Push notifications are turned off.',
    type: ApiErrorResponseDto,
  })
  send(
    @Body() request: SendCampaignDto,
    @CurrentUser() user: AuthenticatedCustomer,
    @Headers('idempotency-key') key?: string,
  ): Promise<PushNotificationDto> {
    return this.push.sendCampaign(
      request,
      user.customerId,
      key?.trim().slice(0, MAX_IDEMPOTENCY_KEY) || null,
    );
  }

  @Post(':pushNotificationId/continue')
  @ResponseMessage('Push sent')
  @ApiOperation({
    summary: 'Send the next batch of a campaign',
    description: `${ADMIN_NOTE} Does nothing, and returns the send as it is, when it is not \`sending\`.`,
  })
  @ApiParam({
    name: 'pushNotificationId',
    schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
    example: 12,
  })
  @ApiCreatedResponse({ type: PushNotificationResponseDto })
  @ApiNotFoundResponse({
    description: 'There is no such send.',
    type: ApiErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Push is turned off, or another request is sending the next batch.',
    type: ApiErrorResponseDto,
  })
  continue(
    @Param('pushNotificationId', ParsePositiveIntPipe) id: number,
  ): Promise<PushNotificationDto> {
    return this.push.continueCampaign(id);
  }

  @Get('history')
  @ResponseMessage('Push history')
  @ApiOperation({
    summary: 'List the pushes sent',
    description: `${ADMIN_NOTE} Campaigns and order updates, newest first. Filter by \`status\` (\`failed\` shows what did not go out, with its \`error\`) or \`kind\`.`,
  })
  @ApiOkResponse({ type: PushNotificationPageResponseDto })
  @ApiBadRequestResponse({
    description: 'The query is invalid. `errors` lists every problem.',
    type: ApiErrorResponseDto,
  })
  history(
    @Query() query: PushHistoryQueryDto,
  ): Promise<PushNotificationPageDto> {
    return this.push.list(query);
  }
}
