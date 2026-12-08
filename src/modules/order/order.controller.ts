import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseFilters,
  type StreamableFile,
} from '@nestjs/common';
import { CurrentSession } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  ApiClientHeaders,
  Client,
} from '../../common/decorators/client-headers.decorators.js';
import { SkipResponseWrap } from '../../common/decorators/response.decorators.js';
import { MobileErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { MobileEnvelopeExceptionFilter } from '../../common/filters/mobile-envelope-exception.filter.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import {
  OrderDetailsResponseDto,
  OrderHistoryQueryDto,
  OrderListResponseDto,
  ReorderResponseDto,
} from './dto/order.dto.js';
import { InvoiceRoute } from './invoice/invoice-route.decorator.js';
import { OrderService } from './order.service.js';

const ORDER_ID = 'orderId';

const ORDER_ID_PARAM = ApiParam({
  name: ORDER_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
  description: 'The order id (`OrderId`).',
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'The signed-in customer has no such order.',
  type: MobileErrorResponseDto,
});

const OWNER_NOTE =
  "Requires the `deviceId` header and a valid customer `Token`: the signed-in customer's own orders only.";

@ApiTags(API_TAGS.ORDER)
// No @Public(): the global authentication guard requires a valid Token.
@Can.Anyone()
@ApiClientHeaders('required', MobileErrorResponseDto)
// The mobile app expects its own Data/Message/ErrorList envelope.
@SkipResponseWrap()
@UseFilters(MobileEnvelopeExceptionFilter)
@Controller('order')
export class OrderController {
  constructor(private readonly orders: OrderService) {}

  // Before ':orderId', which would otherwise take it.
  @Get('history')
  @ApiOperation({
    summary: 'Order history',
    description: `${OWNER_NOTE} A page of the customer's orders, newest first.`,
  })
  @ApiOkResponse({ description: 'The orders.', type: OrderListResponseDto })
  history(
    @Query() query: OrderHistoryQueryDto,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<OrderListResponseDto> {
    return this.orders.history(session, query);
  }

  @Get(':orderId')
  @ApiOperation({
    summary: 'Order details',
    description: `${OWNER_NOTE} The order as it was placed, its statuses, and the notes the store wrote for the customer.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ description: 'The order.', type: OrderDetailsResponseDto })
  @NOT_FOUND_DOCS
  details(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<OrderDetailsResponseDto> {
    return this.orders.details(session, orderId);
  }

  @Get(':orderId/invoice')
  @InvoiceRoute()
  @ApiOperation({
    summary: 'Download the invoice (PDF)',
    description: `${OWNER_NOTE} The response is the file itself, not the JSON envelope; errors keep the envelope.`,
  })
  @ORDER_ID_PARAM
  @ApiBadRequestResponse({
    description: 'The order is cancelled.',
    type: MobileErrorResponseDto,
  })
  @NOT_FOUND_DOCS
  invoice(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<StreamableFile> {
    return this.orders.invoice(session, orderId);
  }

  @Post(':orderId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel an order',
    description: `${OWNER_NOTE} Only while the order is Pending: not yet processed, shipped or paid (\`IsCancellable\`). The products go back into stock. Returns the cancelled order.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({
    description: 'The order was cancelled.',
    type: OrderDetailsResponseDto,
  })
  @NOT_FOUND_DOCS
  @ApiConflictResponse({
    description: 'The order can no longer be cancelled. `ErrorList` says why.',
    type: MobileErrorResponseDto,
  })
  cancel(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
    @CurrentSession() session: CustomerTokenClaims,
  ): Promise<OrderDetailsResponseDto> {
    return this.orders.cancel(session, orderId);
  }

  @Post(':orderId/reorder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reorder',
    description: `${OWNER_NOTE} Adds the order's products, with the same values and quantities, to the cart at today's prices, with every check of adding to the cart. A product that cannot be added is skipped; \`Warnings\` says why.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({
    description: 'What was added to the cart.',
    type: ReorderResponseDto,
  })
  @NOT_FOUND_DOCS
  reorder(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
    @CurrentSession() session: CustomerTokenClaims,
    @Client() client: ClientInfo | undefined,
  ): Promise<ReorderResponseDto> {
    return this.orders.reorder(session, client, orderId);
  }
}
