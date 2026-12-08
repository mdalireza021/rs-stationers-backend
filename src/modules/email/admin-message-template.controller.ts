import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { SkipActivityLog } from '../activity-log/activity-log.decorators.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminMessageTemplateDto,
  AdminMessageTemplateListResponseDto,
  AdminMessageTemplateResponseDto,
  AdminMessageTemplateSummaryDto,
  MessageTemplateFormDto,
  MessageTemplatePreviewDto,
  MessageTemplatePreviewFormDto,
  MessageTemplatePreviewResponseDto,
} from './dto/admin-message-template.dto.js';
import { EmailTemplate } from './email-message.js';
import { MessageTemplateAdminService } from './message-template-admin.service.js';

const NAME = 'name';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageMessageTemplates` permission.';

const NAME_PARAM = ApiParam({
  name: NAME,
  enum: EmailTemplate,
  example: EmailTemplate.OrderPlacedCustomer,
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'The store sends no email of that name.',
  type: ApiErrorResponseDto,
});

const INVALID_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the body are invalid, a token is not one of the email, a body-only token is in the subject, a required token is missing from the body, or nothing is left of the body once sanitized. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

const TEMPLATE_DOCS = applyDecorators(
  NAME_PARAM,
  ApiOkResponse({ type: AdminMessageTemplateResponseDto }),
  NOT_FOUND_DOCS,
);

@ApiTags(API_TAGS.ADMIN_MESSAGE_TEMPLATES)
@RequirePermission(Permission.ManageMessageTemplates)
@Controller('admin/message-templates')
export class AdminMessageTemplateController {
  constructor(private readonly templates: MessageTemplateAdminService) {}

  @Get()
  @ResponseMessage('Message templates')
  @ApiOperation({
    summary: 'List message templates',
    description: `${ADMIN_NOTE} Every email the store sends, and whether a saved, active template words it. Without one, the coded email is sent.`,
  })
  @ApiOkResponse({ type: AdminMessageTemplateListResponseDto })
  list(): Promise<AdminMessageTemplateSummaryDto[]> {
    return this.templates.list();
  }

  @Get(':name')
  @ResponseMessage('Message template')
  @ApiOperation({
    summary: 'Get a message template',
    description: `${ADMIN_NOTE} The saved template, if any; the starter (the coded email written with tokens); and the tokens the email may show, with examples.`,
  })
  @TEMPLATE_DOCS
  get(@Param(NAME) name: string): Promise<AdminMessageTemplateDto> {
    return this.templates.get(name);
  }

  @Put(':name')
  @ResponseMessage('Message template saved')
  @ApiOperation({
    summary: 'Save a message template',
    description: `${ADMIN_NOTE} Words the email from now on, while \`isActive\`. The body is sanitized and put inside the store's layout and signature; the plain-text part is made from it. Tokens are written \`%Order.OrderNumber%\`; text values are escaped. If the template cannot be read or filled in when an email is sent, the coded email goes instead.`,
  })
  @TEMPLATE_DOCS
  @INVALID_DOCS
  save(
    @Param(NAME) name: string,
    @Body() form: MessageTemplateFormDto,
  ): Promise<AdminMessageTemplateDto> {
    return this.templates.save(name, form);
  }

  @Delete(':name')
  @ResponseMessage('Message template reverted')
  @ApiOperation({
    summary: 'Revert a message template',
    description: `${ADMIN_NOTE} Deletes the saved template, so the coded email is sent again. Reverting an email without one changes nothing.`,
  })
  @TEMPLATE_DOCS
  revert(@Param(NAME) name: string): Promise<AdminMessageTemplateDto> {
    return this.templates.revert(name);
  }

  @Post(':name/preview')
  @HttpCode(HttpStatus.OK)
  @SkipActivityLog()
  @ResponseMessage('Message template preview')
  @ApiOperation({
    summary: 'Preview a message template',
    description: `${ADMIN_NOTE} The email a template would make, filled in with the tokens' examples and the store's name. Checked as saving would, and saves nothing.`,
  })
  @NAME_PARAM
  @ApiOkResponse({ type: MessageTemplatePreviewResponseDto })
  @NOT_FOUND_DOCS
  @INVALID_DOCS
  preview(
    @Param(NAME) name: string,
    @Body() form: MessageTemplatePreviewFormDto,
  ): MessageTemplatePreviewDto {
    return this.templates.preview(name, form);
  }
}
