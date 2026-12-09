import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipDeviceId } from '../../common/decorators/client-headers.decorators.js';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { HealthDataDto, HealthResponseDto } from './dto/health-response.dto.js';
import { HealthService } from './health.service.js';

@ApiTags(API_TAGS.HEALTH)
// Uptime monitors and load balancers call this without client headers.
@Public()
@SkipDeviceId()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Rs Stationers API is running')
  @ApiOperation({
    summary: 'Check API health',
    description:
      'Reports whether the API is running and whether the database is reachable. Suitable for uptime monitors and readiness probes.',
  })
  @ApiOkResponse({
    description: 'The API and its database are healthy.',
    type: HealthResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'The API is running but the database is not reachable.',
    type: ApiErrorResponseDto,
  })
  check(): Promise<HealthDataDto> {
    return this.healthService.check();
  }
}
