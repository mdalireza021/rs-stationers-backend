import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseFilters,
} from '@nestjs/common';
import { Authenticate, CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiClientHeaders,
  Client,
} from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { RATE_LIMITS, RateLimit } from '../rate-limit/rate-limit.decorator.js';
import { AppStartService } from './app-start.service.js';
import {
  AppStartRequestDto,
  AppStartResponseDto,
} from './dto/app-start.dto.js';

@ApiTags(API_TAGS.APP_START)
// Guests and signed-in customers alike; a Token that is sent must be valid.
@Authenticate({ optional: true })
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('appstart')
export class AppStartController {
  constructor(private readonly appStart: AppStartService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @SkipResponseWrap()
  @RateLimit(RATE_LIMITS.appStart, { errorType: MobileErrorResponseDto })
  @ApiOperation({
    summary: 'Register the device when the app starts',
    description:
      'Open to guests and signed-in customers. Requires the `deviceId` header, which identifies the phone; send the same one for the life of the install. Saves the Firebase Cloud Messaging token under that device, as the signed-in customer’s with a `Token` and as a guest’s without one. Calling it again updates the record: the same token or the same device is never saved twice. Call it on every start and whenever the token changes. With an expired `Token` it answers 401: drop the token and call again.',
  })
  @ApiOkResponse({ type: AppStartResponseDto })
  register(
    @Body() request: AppStartRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<AppStartResponseDto> {
    return this.appStart.register(request, session, client);
  }
}
