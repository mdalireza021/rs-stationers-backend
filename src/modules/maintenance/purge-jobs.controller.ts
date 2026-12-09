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
  PurgeResponseDto,
  type PurgeResultDto,
} from './dto/admin-maintenance.dto.js';
import { ExpiredDataPurger } from './expired-data-purger.service.js';

const DESCRIPTION =
  'Deletes what has outlived its use: expired rate limit counters and revoked tokens, expired guest carts and wishlists, activity log entries past a year and sent emails past 30 days. Replaces the time-to-live indexes of the old database. Requires `Authorization: Bearer <CRON_SECRET>`; Vercel Cron sends it, with GET.';

/**
 * The purge-expired job. Called by Vercel Cron (`vercel.json`), which sends
 * GET with `Authorization: Bearer <CRON_SECRET>`; POST is there for other
 * schedulers.
 */
@ApiTags(API_TAGS.JOBS)
@Public()
@SkipDeviceId()
@UseGuards(CronSecretGuard)
@ApiBearerAuth(SECURITY_SCHEMES.CRON_SECRET)
@Controller('internal/jobs')
export class PurgeJobsController {
  constructor(private readonly purger: ExpiredDataPurger) {}

  @Get('purge-expired')
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Expired data purged')
  @ApiOperation({ summary: 'Purge expired data', description: DESCRIPTION })
  @ApiOkResponse({ type: PurgeResponseDto })
  @ApiUnauthorizedResponse({
    description: 'The CRON_SECRET is missing or wrong, or not set.',
    type: ApiErrorResponseDto,
  })
  purge(): Promise<PurgeResultDto> {
    return this.purger.purge();
  }

  @Post('purge-expired')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Expired data purged')
  @ApiOperation({
    summary: 'Purge expired data (POST)',
    description: `${DESCRIPTION} The same as GET, for schedulers that POST.`,
  })
  @ApiOkResponse({ type: PurgeResponseDto })
  @ApiUnauthorizedResponse({
    description: 'The CRON_SECRET is missing or wrong, or not set.',
    type: ApiErrorResponseDto,
  })
  purgePost(): Promise<PurgeResultDto> {
    return this.purger.purge();
  }
}
