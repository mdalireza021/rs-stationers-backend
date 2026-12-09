import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import {
  AdminEmptyResponseDto,
  ApiErrorResponseDto,
} from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  PushEventTemplateDto,
  PushEventTemplateFormDto,
  PushEventTemplateListResponseDto,
  PushEventTemplateResponseDto,
  PushTemplateDto,
  PushTemplateFormDto,
  PushTemplateListResponseDto,
  PushTemplateResponseDto,
} from './dto/push.dto.js';
import { OrderPushEvent } from './order-push.js';
import { PushTemplateAdminService } from './push-template-admin.service.js';

const TEMPLATE_ID = 'templateId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManagePush` permission.';

const TEMPLATE_ID_PARAM = ApiParam({
  name: TEMPLATE_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
});

const TEMPLATE_NOT_FOUND = ApiNotFoundResponse({
  description: 'There is no such template.',
  type: ApiErrorResponseDto,
});

const INVALID = ApiBadRequestResponse({
  description:
    'The body is invalid, or the item does not fit its type or does not exist. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

const EVENT_PARAM = ApiParam({
  name: 'event',
  enum: OrderPushEvent,
  example: OrderPushEvent.Shipped,
});

const EVENT_NOT_FOUND = ApiNotFoundResponse({
  description: 'There is no such order event.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_PUSH)
@RequirePermission(Permission.ManagePush)
@Controller('admin/push')
export class AdminPushTemplateController {
  constructor(private readonly templates: PushTemplateAdminService) {}

  @Get('templates')
  @ResponseMessage('Push templates')
  @ApiOperation({
    summary: 'List the campaign templates',
    description: `${ADMIN_NOTE} Saved campaign messages, by name.`,
  })
  @ApiOkResponse({ type: PushTemplateListResponseDto })
  list(): Promise<PushTemplateDto[]> {
    return this.templates.list();
  }

  @Get('templates/:templateId')
  @ResponseMessage('Push template')
  @ApiOperation({ summary: 'Get a campaign template', description: ADMIN_NOTE })
  @TEMPLATE_ID_PARAM
  @ApiOkResponse({ type: PushTemplateResponseDto })
  @TEMPLATE_NOT_FOUND
  get(
    @Param(TEMPLATE_ID, ParsePositiveIntPipe) templateId: number,
  ): Promise<PushTemplateDto> {
    return this.templates.get(templateId);
  }

  @Post('templates')
  @ResponseMessage('Push template created')
  @ApiOperation({
    summary: 'Create a campaign template',
    description: `${ADMIN_NOTE} \`itemType\` and \`itemId\` say what tapping the push opens: Product, Category, Manufacturer and Order need an existing \`itemId\`; None and Account take none.`,
  })
  @ApiCreatedResponse({ type: PushTemplateResponseDto })
  @INVALID
  create(@Body() form: PushTemplateFormDto): Promise<PushTemplateDto> {
    return this.templates.create(form);
  }

  @Put('templates/:templateId')
  @ResponseMessage('Push template saved')
  @ApiOperation({
    summary: 'Replace a campaign template',
    description: `${ADMIN_NOTE} Anything left out takes its default.`,
  })
  @TEMPLATE_ID_PARAM
  @ApiOkResponse({ type: PushTemplateResponseDto })
  @INVALID
  @TEMPLATE_NOT_FOUND
  update(
    @Param(TEMPLATE_ID, ParsePositiveIntPipe) templateId: number,
    @Body() form: PushTemplateFormDto,
  ): Promise<PushTemplateDto> {
    return this.templates.update(templateId, form);
  }

  @Delete('templates/:templateId')
  @ResponseMessage('Push template deleted')
  @ApiOperation({
    summary: 'Delete a campaign template',
    description: ADMIN_NOTE,
  })
  @TEMPLATE_ID_PARAM
  @ApiOkResponse({ type: AdminEmptyResponseDto })
  @TEMPLATE_NOT_FOUND
  async delete(
    @Param(TEMPLATE_ID, ParsePositiveIntPipe) templateId: number,
  ): Promise<null> {
    await this.templates.delete(templateId);
    return null;
  }

  @Get('event-templates')
  @ResponseMessage('Order pushes')
  @ApiOperation({
    summary: 'List the order pushes',
    description: `${ADMIN_NOTE} The push each order event sends (placed, confirmed, processing, shipped, delivered, cancelled, returned), with its wording: the one saved, else the default. They always open the order: \`itemType\` Order, \`itemId\` the order id.`,
  })
  @ApiOkResponse({ type: PushEventTemplateListResponseDto })
  listEvents(): Promise<PushEventTemplateDto[]> {
    return this.templates.listEvents();
  }

  @Put('event-templates/:event')
  @ResponseMessage('Order push saved')
  @ApiOperation({
    summary: 'Reword an order push',
    description: `${ADMIN_NOTE} \`title\` and \`body\` may use \`{{orderNumber}}\`, \`{{customerName}}\` and \`{{total}}\`; anything else in braces is sent as written. \`enabled: false\` stops this event's push. Push text shows on a locked phone: think before including \`{{total}}\`.`,
  })
  @EVENT_PARAM
  @ApiOkResponse({ type: PushEventTemplateResponseDto })
  @INVALID
  @EVENT_NOT_FOUND
  updateEvent(
    @Param('event') event: string,
    @Body() form: PushEventTemplateFormDto,
  ): Promise<PushEventTemplateDto> {
    return this.templates.updateEvent(event, form);
  }

  @Delete('event-templates/:event')
  @ResponseMessage('Order push reset')
  @ApiOperation({
    summary: 'Reset an order push',
    description: `${ADMIN_NOTE} Back to the default wording, switched on. Returns it.`,
  })
  @EVENT_PARAM
  @ApiOkResponse({ type: PushEventTemplateResponseDto })
  @EVENT_NOT_FOUND
  resetEvent(@Param('event') event: string): Promise<PushEventTemplateDto> {
    return this.templates.resetEvent(event);
  }
}
