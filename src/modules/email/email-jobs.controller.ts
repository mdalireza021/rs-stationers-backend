import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipDeviceId } from '../../common/decorators/client-headers.decorators.js';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { CronSecretGuard } from '../../common/guards/cron-secret.guard.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import {
  SendEmailsResponseDto,
  SendEmailsResultDto,
} from './dto/admin-email.dto.js';
import { EmailDispatcher } from './email-dispatcher.service.js';

const DESCRIPTION =
  'Sends the queued emails that are due, oldest first: at most 25, for about 20 seconds; `more` says whether to call again. A failed email is tried again later, 3 attempts in all. Requires `Authorization: Bearer <CRON_SECRET>`; Vercel Cron sends it, with GET.';

/**
 * The send-emails job. Called by Vercel Cron (`vercel.json`), which sends
 * GET with `Authorization: Bearer <CRON_SECRET>`; POST is there for other
 * schedulers. Customers' tokens and the `deviceId` header play no part.
 */
@ApiTags(API_TAGS.JOBS)
@Public()
@SkipDeviceId()
@UseGuards(CronSecretGuard)
@ApiBearerAuth(SECURITY_SCHEMES.CRON_SECRET)
@Controller('internal/jobs')
export class EmailJobsController {
  constructor(private readonly dispatcher: EmailDispatcher) {}

  @Get('send-emails')
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Emails sent')
  @ApiOperation({ summary: 'Send queued emails', description: DESCRIPTION })
  @ApiOkResponse({ type: SendEmailsResponseDto })
  @ApiUnauthorizedResponse({
    description: 'The CRON_SECRET is missing or wrong, or not set.',
    type: ApiErrorResponseDto,
  })
  sendEmails(): Promise<SendEmailsResultDto> {
    return this.dispatcher.sendDue();
  }

  @Post('send-emails')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Emails sent')
  @ApiOperation({
    summary: 'Send queued emails (POST)',
    description: `${DESCRIPTION} The same as GET, for schedulers that POST.`,
  })
  @ApiOkResponse({ type: SendEmailsResponseDto })
  @ApiUnauthorizedResponse({
    description: 'The CRON_SECRET is missing or wrong, or not set.',
    type: ApiErrorResponseDto,
  })
  sendEmailsPost(): Promise<SendEmailsResultDto> {
    return this.dispatcher.sendDue();
  }
}
