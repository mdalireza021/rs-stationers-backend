import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseFilters,
} from '@nestjs/common';
import { Authenticate, CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ApiClientHeaders,
  Client,
} from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { respond } from '../storefront/storefront-docs.js';
import { RATE_LIMITS, RateLimit } from '../rate-limit/rate-limit.decorator.js';
import {
  AvailableCouponsResponseDto,
  CouponAddressQueryDto,
  CouponBreakdownResponseDto,
  CouponRequestDto,
} from './dto/storefront-coupon.dto.js';
import { StorefrontCouponsService } from './storefront-coupons.service.js';

const CALLER_NOTE =
  'Requires the `deviceId` header and the `Token` of a signed-in customer.';

const AMOUNTS_NOTE =
  'Every amount is worked out by the server from the cart, the address and the store settings.';

const REFUSED_DOCS = ApiBadRequestResponse({
  description:
    'The request is invalid, the cart is empty or a line cannot be bought (400); a refused coupon answers 404, 409 or 422 with its `COUPON_*` code in `ErrorCode`.',
  type: MobileErrorResponseDto,
});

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

  @Post('checkout/apply-coupon')
  @HttpCode(HttpStatus.OK)
  @RateLimit(RATE_LIMITS.couponCode, { errorType: MobileErrorResponseDto })
  @ApiOperation({
    summary: 'Apply a coupon',
    description: `${CALLER_NOTE} ${AMOUNTS_NOTE} Keeps the code with the cart: the checkout summary and confirm use it when they send no \`CouponCode\`, until it is removed or an order spends it.`,
  })
  @ApiOkResponse({ type: CouponBreakdownResponseDto })
  @REFUSED_DOCS
  async apply(
    @Body() request: CouponRequestDto,
    @CurrentSession() session: CustomerTokenClaims,
    @Client() client: ClientInfo | undefined,
  ) {
    return respond(await this.coupons.apply({ session, client }, request.Data));
  }

  @Post('checkout/validate-coupon')
  @HttpCode(HttpStatus.OK)
  @RateLimit(RATE_LIMITS.couponCode, { errorType: MobileErrorResponseDto })
  @ApiOperation({
    summary: 'Check a coupon against the cart',
    description: `${CALLER_NOTE} ${AMOUNTS_NOTE} Saves nothing.`,
  })
  @ApiOkResponse({ type: CouponBreakdownResponseDto })
  @REFUSED_DOCS
  async validate(
    @Body() request: CouponRequestDto,
    @CurrentSession() session: CustomerTokenClaims,
    @Client() client: ClientInfo | undefined,
  ) {
    return respond(
      await this.coupons.validate({ session, client }, request.Data),
    );
  }

  @Get('checkout/coupon')
  @ApiOperation({
    summary: 'The applied coupon, checked again',
    description: `${CALLER_NOTE} ${AMOUNTS_NOTE} Ask after the cart or the address changes. A coupon that no longer works is named in \`CouponError\` and stays until removed.`,
  })
  @ApiOkResponse({ type: CouponBreakdownResponseDto })
  async applied(
    @Query() query: CouponAddressQueryDto,
    @CurrentSession() session: CustomerTokenClaims,
    @Client() client: ClientInfo | undefined,
  ) {
    return respond(
      await this.coupons.applied({ session, client }, query.ShippingAddressId),
    );
  }

  @Delete('checkout/coupon')
  @ApiOperation({
    summary: 'Remove the applied coupon',
    description: `${CALLER_NOTE} Returns the amounts without it, or null \`Data\` when the cart cannot be priced as it is. Fine when none is applied.`,
  })
  @ApiOkResponse({ type: CouponBreakdownResponseDto })
  async remove(
    @Query() query: CouponAddressQueryDto,
    @CurrentSession() session: CustomerTokenClaims,
    @Client() client: ClientInfo | undefined,
  ) {
    return respond(
      await this.coupons.remove({ session, client }, query.ShippingAddressId),
    );
  }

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
