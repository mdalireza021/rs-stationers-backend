import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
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
import { ParsePositiveIntPipe } from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { WorkerCallbackService } from './jobs/worker-callback.service.js';
import {
  JobResponseDto,
  WorkerReportDto,
  type JobDto,
} from './dto/system.dto.js';
import { SystemRoutes } from './system.decorators.js';

/**
 * Where the GitHub Actions workflows report. Not for the admin app: the
 * bearer token is derived per job from SYSTEM_WORKER_SECRET.
 */
@ApiTags(API_TAGS.JOBS)
@Public()
@SkipDeviceId()
@SystemRoutes()
@ApiBearerAuth()
@Controller('internal/system/jobs')
export class SystemWorkerController {
  constructor(private readonly callbacks: WorkerCallbackService) {}

  @Post(':jobId/report')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Report accepted')
  @ApiOperation({
    summary: 'Worker progress report (internal)',
    description:
      'Used by the backup and restore workflows only. `Authorization: Bearer <HMAC(SYSTEM_WORKER_SECRET, "<jobId>:<kind>")>`. Reports are monotonic: a late or repeated report cannot reopen a finished job.',
  })
  @ApiOkResponse({ type: JobResponseDto })
  @ApiUnauthorizedResponse({
    description: '`SYSTEM_WORKER_TOKEN_INVALID`.',
    type: ApiErrorResponseDto,
  })
  report(
    @Param('jobId', ParsePositiveIntPipe) jobId: number,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: WorkerReportDto,
  ): Promise<JobDto> {
    const token = authorization?.match(/^Bearer (.+)$/)?.[1];
    return this.callbacks.report(jobId, token, body);
  }
}
