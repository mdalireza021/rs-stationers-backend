import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  type StreamableFile,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  CSV_EXPORT_NOTE,
  CsvExportRoute,
} from '../../common/csv/csv-export.decorator.js';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import {
  MAX_ID,
  ParsePositiveIntPipe,
} from '../../common/pipes/parse-positive-int.pipe.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { AuditRead } from '../activity-log/activity-log.decorators.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminOrderAddressesFormDto,
  AdminOrderDto,
  AdminOrderFilterQueryDto,
  AdminOrderItemsFormDto,
  AdminOrderListQueryDto,
  AdminOrderNoteFormDto,
  AdminOrderPageDto,
  AdminOrderPageResponseDto,
  AdminOrderResponseDto,
} from './dto/admin-order.dto.js';
import { InvoiceRoute } from './invoice/invoice-route.decorator.js';
import { OrderAdminService } from './order-admin.service.js';
import { OrderEditService } from './order-edit.service.js';
import { OrderAction } from './order-state.js';
import { MAX_ORDER_NOTES } from './order.repository.js';

const ORDER_ID = 'orderId';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ManageOrders` permission.';

const ORDER_ID_PARAM = ApiParam({
  name: ORDER_ID,
  schema: { type: 'integer', minimum: 1, maximum: MAX_ID },
  example: 1,
});

const NOT_FOUND_DOCS = ApiNotFoundResponse({
  description: 'There is no such order.',
  type: ApiErrorResponseDto,
});

const EDIT_RULES =
  "Only while the order is Pending, Confirmed or Processing, not shipped and not paid (`editable`). Send the order's `updatedAt` as read: if anyone changed the order since, nothing is saved (409). The placed subtotal and order discounts are kept, never more than what they come off. Shipping stays as it is unless `recalculateShipping` (the order's shipping method, priced for the address and items now) or `orderShipping` says otherwise. A note says what changed; `note` adds one of the administrator's. The customer is not emailed.";

const EDIT_CONFLICT_DOCS = ApiConflictResponse({
  description:
    'The order cannot be edited (shipped, paid, complete or cancelled), it changed since `updatedAt`, or a product does not have the stock. `errors` says why.',
  type: ApiErrorResponseDto,
});

const CONFLICT_DOCS = ApiConflictResponse({
  description:
    "The order's state does not allow it (e.g. it was already shipped, or is cancelled), or someone changed the order first. `errors` says why.",
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_ORDERS)
@RequirePermission(Permission.ManageOrders)
@Controller('admin/orders')
export class AdminOrderController {
  constructor(
    private readonly orders: OrderAdminService,
    private readonly edits: OrderEditService,
  ) {}

  @Get()
  @ResponseMessage('Orders')
  @ApiOperation({
    summary: 'List orders',
    description: `${ADMIN_NOTE} A page of orders, newest first. Filter by status, customer, date placed, or \`q\`: part of the order number, the customer's email or the delivery phone.`,
  })
  @ApiOkResponse({ type: AdminOrderPageResponseDto })
  list(@Query() query: AdminOrderListQueryDto): Promise<AdminOrderPageDto> {
    return this.orders.list(query);
  }

  @Get('export')
  @CsvExportRoute()
  @AuditRead()
  @ApiOperation({
    summary: 'Export orders',
    description: `${ADMIN_NOTE} The orders that pass the list's filters, newest first, one line each with its items, totals and delivery address. ${CSV_EXPORT_NOTE}`,
  })
  export(@Query() query: AdminOrderFilterQueryDto): Promise<StreamableFile> {
    return this.orders.export(query);
  }

  @Get(':orderId')
  @ResponseMessage('Order')
  @ApiOperation({
    summary: 'Get an order',
    description: `${ADMIN_NOTE} The whole order with its history (every note).`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  get(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.get(orderId);
  }

  @Get(':orderId/invoice')
  @InvoiceRoute()
  @AuditRead()
  @ApiOperation({
    summary: 'Download an invoice (PDF)',
    description: `${ADMIN_NOTE} Any order; a cancelled one is marked CANCELLED.`,
  })
  @ORDER_ID_PARAM
  @NOT_FOUND_DOCS
  invoice(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<StreamableFile> {
    return this.orders.invoice(orderId);
  }

  @Post(':orderId/confirm')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order confirmed')
  @ApiOperation({
    summary: 'Confirm an order',
    description: `${ADMIN_NOTE} Pending → Confirmed. The customer can no longer cancel it.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  @CONFLICT_DOCS
  confirm(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.act(orderId, OrderAction.Confirm);
  }

  @Post(':orderId/process')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order is being processed')
  @ApiOperation({
    summary: 'Start processing an order',
    description: `${ADMIN_NOTE} Confirmed → Processing.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  @CONFLICT_DOCS
  process(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.act(orderId, OrderAction.Process);
  }

  @Post(':orderId/ship')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order shipped')
  @ApiOperation({
    summary: 'Mark an order shipped',
    description: `${ADMIN_NOTE} Not yet shipped → Shipped; the order becomes Processing.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  @CONFLICT_DOCS
  ship(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.act(orderId, OrderAction.Ship);
  }

  @Post(':orderId/deliver')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order delivered')
  @ApiOperation({
    summary: 'Mark an order delivered',
    description: `${ADMIN_NOTE} Shipped → Delivered. Cash on delivery is paid then too, which completes the order.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  @CONFLICT_DOCS
  deliver(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.act(orderId, OrderAction.Deliver);
  }

  @Post(':orderId/markpaid')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order marked as paid')
  @ApiOperation({
    summary: 'Mark an order paid',
    description: `${ADMIN_NOTE} Pending payment → Paid, e.g. paid in advance by bank transfer. A delivered and paid order is complete.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  @CONFLICT_DOCS
  markPaid(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.act(orderId, OrderAction.MarkPaid);
  }

  @Post(':orderId/cancel')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order cancelled')
  @ApiOperation({
    summary: 'Cancel an order',
    description: `${ADMIN_NOTE} Only before it ships and is paid. The products go back into stock, the payment is voided and its discount uses are given back.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  @CONFLICT_DOCS
  cancel(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.act(orderId, OrderAction.Cancel);
  }

  @Post(':orderId/return')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Order returned')
  @ApiOperation({
    summary: 'Record a returned order',
    description: `${ADMIN_NOTE} For a shipped order that was not accepted on delivery and has come back, still unpaid (e.g. cash on delivery refused). It is cancelled and its payment voided, the products go back into stock, its discount uses are given back, and the customer is emailed.`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @NOT_FOUND_DOCS
  @CONFLICT_DOCS
  returned(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
  ): Promise<AdminOrderDto> {
    return this.orders.act(orderId, OrderAction.Return);
  }

  @Post(':orderId/notes')
  @ResponseMessage('Note added')
  @ApiOperation({
    summary: 'Add a note to an order',
    description: `${ADMIN_NOTE} Adds a note to the order's history; with \`displayToCustomer\` the customer sees it on their order page. An order keeps at most ${MAX_ORDER_NOTES} notes. Returns the order.`,
  })
  @ORDER_ID_PARAM
  @ApiCreatedResponse({ type: AdminOrderResponseDto })
  @ApiBadRequestResponse({
    description: 'The note is missing or too long.',
    type: ApiErrorResponseDto,
  })
  @ApiConflictResponse({
    description: `The order has ${MAX_ORDER_NOTES} notes already.`,
    type: ApiErrorResponseDto,
  })
  @NOT_FOUND_DOCS
  addNote(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
    @Body() form: AdminOrderNoteFormDto,
  ): Promise<AdminOrderDto> {
    return this.orders.addNote(orderId, form);
  }

  @Put(':orderId/items')
  @ResponseMessage('Order items saved')
  @ApiOperation({
    summary: "Edit an order's items",
    description: `${ADMIN_NOTE} Replaces the items with \`items\`. A line with the product and attribute values of an item keeps that item at the new quantity, with its unit price and discount per unit; items left out are removed. Other lines are new, priced now with the customer's product discounts (coupon codes and limited discounts do not apply); \`unitPrice\` sets a line's price instead. More stock is taken and less put back in the same transaction. ${EDIT_RULES}`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @ApiBadRequestResponse({
    description:
      'The body is invalid: no lines, a line repeating another, a new product that is not for sale or has no such attribute values, both ways of changing shipping, or a shipping method that does not deliver to the address.',
    type: ApiErrorResponseDto,
  })
  @NOT_FOUND_DOCS
  @EDIT_CONFLICT_DOCS
  editItems(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
    @Body() form: AdminOrderItemsFormDto,
  ): Promise<AdminOrderDto> {
    return this.edits.editItems(orderId, form);
  }

  @Put(':orderId/addresses')
  @ResponseMessage('Order addresses saved')
  @ApiOperation({
    summary: "Edit an order's addresses",
    description: `${ADMIN_NOTE} Replaces the delivery address, the billing address or both, with the address book's rules (published district and city). ${EDIT_RULES}`,
  })
  @ORDER_ID_PARAM
  @ApiOkResponse({ type: AdminOrderResponseDto })
  @ApiBadRequestResponse({
    description:
      'The body is invalid, has no address, an address breaks a rule, or the shipping method does not deliver there. `errors` lists every problem.',
    type: ApiErrorResponseDto,
  })
  @NOT_FOUND_DOCS
  @EDIT_CONFLICT_DOCS
  editAddresses(
    @Param(ORDER_ID, ParsePositiveIntPipe) orderId: number,
    @Body() form: AdminOrderAddressesFormDto,
  ): Promise<AdminOrderDto> {
    return this.edits.editAddresses(orderId, form);
  }
}
