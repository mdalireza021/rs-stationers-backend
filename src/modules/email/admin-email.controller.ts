import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminEmailDto,
  AdminEmailListQueryDto,
  AdminEmailPageDto,
  AdminEmailPageResponseDto,
  AdminEmailResponseDto,
} from './dto/admin-email.dto.js';
import { EmailAdminService } from './email-admin.service.js';

const EMAIL_ID = 'queuedEmailId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageMessageQueue` permission.';

const ID_PARAM = ApiParam({
  name: EMAIL_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 12,
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such email.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_MESSAGE_QUEUE)
@RequirePermission(Permission.ManageMessageQueue)
@Controller('admin/emails')
export class AdminEmailController {
  constructor(private readonly emails: EmailAdminService) {}

  @Get()
  @ResponseMessage('Emails')
  @ApiOperation({
    summary: 'List emails',
    description: `${ADMIN_NOTE} The outbox, newest first, without the bodies. An email is \`Queued\` until sent, \`Sent\`, or \`Failed\` after 3 failed attempts. Sent emails are removed after 30 days.`,
  })
  @ApiOkResponse({ type: AdminEmailPageResponseDto })
  list(@Query() query: AdminEmailListQueryDto): Promise<AdminEmailPageDto> {
    return this.emails.list(query);
  }

  @Get(':queuedEmailId')
  @ResponseMessage('Email')
  @ApiOperation({
    summary: 'Get an email',
    description: `${ADMIN_NOTE} With its HTML and plain-text bodies.`,
  })
  @ID_PARAM
  @ApiOkResponse({ type: AdminEmailResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(EMAIL_ID, ParsePositiveIntPipe) queuedEmailId: number,
  ): Promise<AdminEmailDto> {
    return this.emails.get(queuedEmailId);
  }

  @Post(':queuedEmailId/requeue')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Email queued again')
  @ApiOperation({
    summary: 'Send an email again',
    description: `${ADMIN_NOTE} Queues a copy and sends it right after the response, e.g. for an email that failed or that the customer did not get; if that fails, the send-emails job tries again. Returns the copy. A redacted email (a password recovery link) cannot be sent again: the customer asks for a new link.`,
  })
  @ID_PARAM
  @ApiOkResponse({ type: AdminEmailResponseDto })
  @NOT_FOUND_DOCS
  @ApiConflictResponse({
    description:
      'The email is redacted: its body, a password recovery link, was never stored.',
    type: ApiErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'Email is not configured (no SMTP_HOST).',
    type: ApiErrorResponseDto,
  })
  requeue(
    @Param(EMAIL_ID, ParsePositiveIntPipe) queuedEmailId: number,
  ): Promise<AdminEmailDto> {
    return this.emails.requeue(queuedEmailId);
  }
}
