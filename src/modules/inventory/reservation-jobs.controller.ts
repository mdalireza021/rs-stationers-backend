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
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SkipDeviceId } from '../../common/decorators/client-headers.decorators.js';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import {
  ApiErrorResponseDto,
  ApiSuccessResponseDto,
} from '../../common/dto/api-response.dto.js';
import { CronSecretGuard } from '../../common/guards/cron-secret.guard.js';
import {
  API_TAGS,
  SECURITY_SCHEMES,
} from '../../shared/constants/app.constants.js';
import {
  ReservationsService,
  type ExpiryResult,
} from './reservations.service.js';

class ExpiryResultDto implements ExpiryResult {
  @ApiProperty()
  expired: number;

  @ApiProperty({ description: 'Call again: more are due.' })
  more: boolean;
}

class ExpiryResponseDto extends ApiSuccessResponseDto<ExpiryResultDto> {
  @ApiProperty({ type: () => ExpiryResultDto })
  data: ExpiryResultDto;
}

const DESCRIPTION =
  'Releases the stock of pending reservations whose time has passed. Requires `Authorization: Bearer <CRON_SECRET>`.';

/**
 * The expire-reservations job: daily from Vercel Cron (`vercel.json`, GET) and
 * every 5 minutes from `.github/workflows/expire-reservations.yml` (POST).
 * Reserving also expires what is in its way, so a late run blocks no sale.
 */
@ApiTags(API_TAGS.JOBS)
@Public()
@SkipDeviceId()
@UseGuards(CronSecretGuard)
@ApiBearerAuth(SECURITY_SCHEMES.CRON_SECRET)
@Controller('internal/jobs')
export class ReservationJobsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Get('expire-reservations')
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Reservations expired')
  @ApiOperation({ summary: 'Expire reservations', description: DESCRIPTION })
  @ApiOkResponse({ type: ExpiryResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  expire(): Promise<ExpiryResult> {
    return this.reservations.expireOverdue();
  }

  @Post('expire-reservations')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Reservations expired')
  @ApiOperation({
    summary: 'Expire reservations (POST)',
    description: `${DESCRIPTION} The same as GET, for schedulers that POST.`,
  })
  @ApiOkResponse({ type: ExpiryResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  expirePost(): Promise<ExpiryResult> {
    return this.reservations.expireOverdue();
  }
}
