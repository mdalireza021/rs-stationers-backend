import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UseFilters,
} from '@nestjs/common';
import { Authenticate, CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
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
import { CASH_ON_DELIVERY } from '../payment/cash-on-delivery.payment-method.js';
import { CheckoutService } from './checkout.service.js';
import {
  CheckoutConflictResponseDto,
  CheckoutRequestDto,
  CheckoutSummaryResponseDto,
  ShippingQuoteRequestDto,
  ShippingQuoteResponseDto,
} from './dto/checkout.dto.js';
import { OrderDetailsResponseDto } from './dto/order.dto.js';
import { RATE_LIMITS, RateLimit } from '../rate-limit/rate-limit.decorator.js';

const CALLER_NOTE =
  "Requires the `deviceId` header and a customer `Token`; guests (no Token) may check out only while the store's `anonymousCheckoutAllowed` setting is on, and must send whole addresses. Checks out the caller's cart.";

const FORM_RULES =
  "Send `ShippingAddressId` (from the address book) or a whole `ShippingAddress`; billing defaults to the delivery address. The delivery address's district decides the shipping method and its charge; customers do not choose one (`ShippingMethodId` is ignored). Every cart line must be buyable as it is (no cart `Warnings`), and the subtotal must reach the store's minimum.";

const CHECKOUT_EXAMPLE = {
  Data: {
    ShippingAddressId: 1,
    PaymentMethod: CASH_ON_DELIVERY,
    CustomerNote: 'Please call before delivery',
  },
};

const GUEST_CHECKOUT_EXAMPLE = {
  Data: {
    ShippingAddress: {
      AddressType: 1,
      FullName: 'Jane Doe',
      Email: 'jane@example.com',
      Phone: '+8801700000000',
      DistrictId: 14,
      AreaId: 6,
      StreetAddress: 'House 12, Road 5',
      ZipPostalCode: '1216',
    },
    PaymentMethod: CASH_ON_DELIVERY,
  },
};

const BODY_DOCS = ApiBody({
  type: CheckoutRequestDto,
  examples: {
    addressBook: { summary: 'From the address book', value: CHECKOUT_EXAMPLE },
    wholeAddress: {
      summary: 'With a whole address (guests)',
      value: GUEST_CHECKOUT_EXAMPLE,
    },
  },
});

const BAD_REQUEST_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the form are invalid, the cart is empty, or a cart line cannot be bought as it is. `ErrorList` names each problem.',
  type: MobileErrorResponseDto,
});

const GUEST_DOCS = ApiUnauthorizedResponse({
  description:
    'No `Token` while guest checkout is off, or the `Token` is not valid.',
  type: MobileErrorResponseDto,
});

const ADDRESS_NOT_FOUND_DOCS = ApiNotFoundResponse({
  description:
    '`ADDRESS_NOT_FOUND`. A guest sending an address id gets 403 `ADDRESS_ACCESS_DENIED`.',
  type: MobileErrorResponseDto,
});

const SHIPPING_PLACE_DOCS = ApiUnprocessableEntityResponse({
  description:
    '`INVALID_DISTRICT_AREA`, `DISTRICT_INACTIVE`, `AREA_INACTIVE`, `SHIPPING_NOT_CONFIGURED` or `SHIPPING_METHOD_INACTIVE`.',
  type: MobileErrorResponseDto,
});

@ApiTags(API_TAGS.CHECKOUT)
// Guests may check out when the store allows it; a Token sent must be valid.
@Authenticate({ optional: true })
@Can.Anyone()
@ApiClientHeaders('optional', MobileErrorResponseDto)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post('shipping-quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Shipping quote',
    description: `${CALLER_NOTE.replace(" Checks out the caller's cart.", '')} How the delivery address would be delivered, at what charge, with a quote valid 15 minutes. Needs no cart.`,
  })
  @ApiBody({
    type: ShippingQuoteRequestDto,
    examples: { addressBook: { value: { Data: { ShippingAddressId: 1 } } } },
  })
  @ApiOkResponse({ type: ShippingQuoteResponseDto })
  @BAD_REQUEST_DOCS
  @GUEST_DOCS
  @ADDRESS_NOT_FOUND_DOCS
  @SHIPPING_PLACE_DOCS
  shippingQuote(
    @Body() request: ShippingQuoteRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<ShippingQuoteResponseDto> {
    return this.checkout.shippingQuote({ session, client }, request);
  }

  @Post('summary')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Checkout summary',
    description: `${CALLER_NOTE} ${FORM_RULES} Returns what confirming this form would order now: the items at today's prices, the addresses, shipping, the payment method's fee and the total. Changes nothing.`,
  })
  @BODY_DOCS
  @ApiOkResponse({
    description: 'The order this form would place.',
    type: CheckoutSummaryResponseDto,
  })
  @BAD_REQUEST_DOCS
  @GUEST_DOCS
  @ADDRESS_NOT_FOUND_DOCS
  @SHIPPING_PLACE_DOCS
  summary(
    @Body() request: CheckoutRequestDto,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<CheckoutSummaryResponseDto> {
    return this.checkout.summary({ session, client }, request);
  }

  @Post('confirm')
  @RateLimit(RATE_LIMITS.placeOrder, { errorType: MobileErrorResponseDto })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Place the order',
    description: `${CALLER_NOTE} ${FORM_RULES} Places the order the summary shows: takes the stock, empties the purchased lines from the cart and saves the order, all or nothing. Cash on delivery: the payment stays Pending until delivery. Send a new \`Idempotency-Key\` for each order and the same one, with the same body, when retrying: a retry returns the order already placed instead of placing another. Send \`ExpectedTotal\` (the summary's \`OrderTotal\`) to place it only at that total.`,
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Unique per order: 8 to 100 letters, digits, `-`, `_`, `:` or `.`, e.g. a UUID.',
    example: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  })
  @BODY_DOCS
  @ApiOkResponse({
    description: 'The order was placed (or had been, by an earlier attempt).',
    type: OrderDetailsResponseDto,
  })
  @BAD_REQUEST_DOCS
  @GUEST_DOCS
  @ApiConflictResponse({
    description:
      'The shipping quote expired or the method or charge changed (`ErrorCode`), or the total is not `ExpectedTotal` any more (`Data` holds the new summary for both), or stock ran out or the cart changed while the order was being placed. Nothing was ordered.',
    type: CheckoutConflictResponseDto,
  })
  @ADDRESS_NOT_FOUND_DOCS
  @ApiUnprocessableEntityResponse({
    description:
      'The address cannot be delivered to (`ErrorCode`), or the `Idempotency-Key` already placed an order with another body. Nothing was ordered.',
    type: MobileErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description:
      'The database cannot take orders right now, or the order kept conflicting with others placed at the same moment ("The store is busy right now", with Retry-After): send it again with the same Idempotency-Key.',
    type: MobileErrorResponseDto,
  })
  confirm(
    @Body() request: CheckoutRequestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentSession() session: CustomerTokenClaims | null,
    @Client() client: ClientInfo | undefined,
  ): Promise<OrderDetailsResponseDto> {
    return this.checkout.confirm({ session, client }, request, idempotencyKey);
  }
}
