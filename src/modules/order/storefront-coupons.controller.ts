import { Controller, Get, UseFilters } from '@nestjs/common';
import { Authenticate, CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiClientHeaders } from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { respond } from '../storefront/storefront-docs.js';
import { AvailableCouponsResponseDto } from './dto/storefront-coupon.dto.js';
import { StorefrontCouponsService } from './storefront-coupons.service.js';

const CALLER_NOTE =
  'Requires the `deviceId` header and the `Token` of a signed-in customer.';

@ApiTags(API_TAGS.STOREFRONT)
@Authenticate()
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@ApiUnauthorizedResponse({
  description: 'No `Token`, or the `Token` is not valid.',
  type: MobileErrorResponseDto,
})
@Controller('storefront')
export class StorefrontCouponsController {
  constructor(private readonly coupons: StorefrontCouponsService) {}

  @Get('coupons/available')
  @ApiOperation({
    summary: 'Coupons available to the customer',
    description: `${CALLER_NOTE} Public coupons that are running, open to this customer and not used up, soonest ending first, at most 50. A listed coupon can still be refused for what is in the cart.`,
  })
  @ApiOkResponse({ type: AvailableCouponsResponseDto })
  async available(@CurrentSession() session: CustomerTokenClaims) {
    return respond(await this.coupons.available(session));
  }
}
