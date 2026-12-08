import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../../common/dto/api-response.dto.js';
import { API_TAGS } from '../../shared/constants/app.constants.js';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import {
  AdminBestsellerPageDto,
  AdminBestsellerPageResponseDto,
  AdminBestsellerQueryDto,
  AdminCustomersOverTimeDto,
  AdminCustomersOverTimeQueryDto,
  AdminCustomersOverTimeResponseDto,
  AdminDashboardDto,
  AdminDashboardResponseDto,
  AdminDistrictSalesDto,
  AdminDistrictSalesResponseDto,
  AdminIncompleteOrdersDto,
  AdminIncompleteOrdersResponseDto,
  AdminLowStockPageDto,
  AdminLowStockPageResponseDto,
  AdminLowStockQueryDto,
  AdminNeverPurchasedPageDto,
  AdminNeverPurchasedPageResponseDto,
  AdminNeverPurchasedQueryDto,
  AdminOrdersByStatusDto,
  AdminOrdersByStatusResponseDto,
  AdminOrdersOverTimeDto,
  AdminOrdersOverTimeQueryDto,
  AdminOrdersOverTimeResponseDto,
  AdminReportOrderFilterDto,
  AdminTopCustomerPageDto,
  AdminTopCustomerPageResponseDto,
  AdminTopCustomerQueryDto,
  DEFAULT_LOW_STOCK_THRESHOLD,
} from './dto/admin-report.dto.js';
import {
  DEFAULT_PERIOD_COUNT,
  MAX_REPORT_BUCKETS,
  ReportPeriod,
} from './report-periods.js';
import { ReportService } from './report.service.js';

const ADMIN_NOTE =
  'Requires the `deviceId` header and the `Token` of a customer with the `ViewReports` permission.';
const SALES_NOTE =
  'Cancelled orders are left out unless `orderStatus` asks for them.';
const SPAN_NOTE = `One entry per period of the range, oldest first, empty periods too; at most ${MAX_REPORT_BUCKETS}. Without \`createdFrom\`, the latest ${DEFAULT_PERIOD_COUNT[ReportPeriod.Day]} days, ${DEFAULT_PERIOD_COUNT[ReportPeriod.Week]} weeks, ${DEFAULT_PERIOD_COUNT[ReportPeriod.Month]} months or ${DEFAULT_PERIOD_COUNT[ReportPeriod.Year]} years up to \`createdTo\` (default now). Weeks start on Saturday; periods are Dhaka time.`;

const INVALID_DOCS = ApiBadRequestResponse({
  description:
    'The headers or the query are invalid, or the range ends before it starts. `errors` lists every problem.',
  type: ApiErrorResponseDto,
});

const SLOW_DOCS = ApiServiceUnavailableResponse({
  description:
    'The report ran past its 10-second limit. Narrow the date range or the filters.',
  type: ApiErrorResponseDto,
});

@ApiTags(API_TAGS.ADMIN_REPORTS)
@RequirePermission(Permission.ViewReports)
@Controller('admin/reports')
export class AdminReportController {
  constructor(private readonly reports: ReportService) {}

  @Get('dashboard')
  @ResponseMessage('Dashboard')
  @ApiOperation({
    summary: 'Today at a glance',
    description: `${ADMIN_NOTE} Orders placed today (Dhaka time, cancelled ones left out), pending, unpaid and unshipped orders, accounts created today, products and combinations with at most ${DEFAULT_LOW_STOCK_THRESHOLD} in stock, and the 5 latest orders.`,
  })
  @ApiOkResponse({ type: AdminDashboardResponseDto })
  @SLOW_DOCS
  dashboard(): Promise<AdminDashboardDto> {
    return this.reports.dashboard();
  }

  @Get('orders/by-status')
  @ResponseMessage('Order totals')
  @ApiOperation({
    summary: 'Order totals by status',
    description: `${ADMIN_NOTE} How many orders of each status were placed today, this week (from Saturday), this month, this year and ever, and what they total; \`sales\` adds up every status but Cancelled. As nopCommerce's "Order totals".`,
  })
  @ApiOkResponse({ type: AdminOrdersByStatusResponseDto })
  @SLOW_DOCS
  ordersByStatus(): Promise<AdminOrdersByStatusDto> {
    return this.reports.ordersByStatus();
  }

  @Get('orders/over-time')
  @ResponseMessage('Orders over time')
  @ApiOperation({
    summary: 'Orders per day, week, month or year',
    description: `${ADMIN_NOTE} How many orders were placed in each period and what they total. ${SALES_NOTE} ${SPAN_NOTE}`,
  })
  @ApiOkResponse({ type: AdminOrdersOverTimeResponseDto })
  @INVALID_DOCS
  @SLOW_DOCS
  ordersOverTime(
    @Query() query: AdminOrdersOverTimeQueryDto,
  ): Promise<AdminOrdersOverTimeDto> {
    return this.reports.ordersOverTime(query);
  }

  @Get('orders/incomplete')
  @ResponseMessage('Incomplete orders')
  @ApiOperation({
    summary: 'Orders still to finish',
    description: `${ADMIN_NOTE} Unpaid, not yet shipped and pending orders, with their totals; cancelled orders are left out. As nopCommerce's "Incomplete orders".`,
  })
  @ApiOkResponse({ type: AdminIncompleteOrdersResponseDto })
  @SLOW_DOCS
  incompleteOrders(): Promise<AdminIncompleteOrdersDto> {
    return this.reports.incompleteOrders();
  }

  @Get('customers/over-time')
  @ResponseMessage('Customers over time')
  @ApiOperation({
    summary: 'Registrations per day, week, month or year',
    description: `${ADMIN_NOTE} How many accounts were created in each period, deleted ones included. ${SPAN_NOTE}`,
  })
  @ApiOkResponse({ type: AdminCustomersOverTimeResponseDto })
  @INVALID_DOCS
  @SLOW_DOCS
  customersOverTime(
    @Query() query: AdminCustomersOverTimeQueryDto,
  ): Promise<AdminCustomersOverTimeDto> {
    return this.reports.customersOverTime(query);
  }

  @Get('bestsellers')
  @ResponseMessage('Bestsellers')
  @ApiOperation({
    summary: 'Bestsellers by quantity or amount',
    description: `${ADMIN_NOTE} Products by quantity sold or by amount (after product discounts), largest first. ${SALES_NOTE}`,
  })
  @ApiOkResponse({ type: AdminBestsellerPageResponseDto })
  @INVALID_DOCS
  @SLOW_DOCS
  bestsellers(
    @Query() query: AdminBestsellerQueryDto,
  ): Promise<AdminBestsellerPageDto> {
    return this.reports.bestsellers(query);
  }

  @Get('products/low-stock')
  @ResponseMessage('Low stock products')
  @ApiOperation({
    summary: 'Products running out',
    description: `${ADMIN_NOTE} One entry per product without combinations, and per attribute combination, with at most \`threshold\` in stock, fewest first. Unpublished products are listed; deleted ones are not.`,
  })
  @ApiOkResponse({ type: AdminLowStockPageResponseDto })
  @INVALID_DOCS
  @SLOW_DOCS
  lowStock(
    @Query() query: AdminLowStockQueryDto,
  ): Promise<AdminLowStockPageDto> {
    return this.reports.lowStock(query);
  }

  @Get('products/never-purchased')
  @ResponseMessage('Products never purchased')
  @ApiOperation({
    summary: 'Products nobody ordered',
    description: `${ADMIN_NOTE} Products on no order placed in the range (cancelled orders do not count), by id. Unpublished products are listed; deleted ones are not.`,
  })
  @ApiOkResponse({ type: AdminNeverPurchasedPageResponseDto })
  @INVALID_DOCS
  @SLOW_DOCS
  neverPurchased(
    @Query() query: AdminNeverPurchasedQueryDto,
  ): Promise<AdminNeverPurchasedPageDto> {
    return this.reports.neverPurchased(query);
  }

  @Get('sales-by-district')
  @ResponseMessage('Sales by district')
  @ApiOperation({
    summary: 'Sales by delivery district',
    description: `${ADMIN_NOTE} Orders and their totals per delivery district, largest total first. ${SALES_NOTE}`,
  })
  @ApiOkResponse({ type: AdminDistrictSalesResponseDto })
  @INVALID_DOCS
  @SLOW_DOCS
  salesByDistrict(
    @Query() query: AdminReportOrderFilterDto,
  ): Promise<AdminDistrictSalesDto[]> {
    return this.reports.salesByDistrict(query);
  }

  @Get('top-customers')
  @ResponseMessage('Top customers')
  @ApiOperation({
    summary: 'Customers by order total or number of orders',
    description: `${ADMIN_NOTE} Registered customers by what their orders total or by how many they placed, largest first; guests' orders are left out. ${SALES_NOTE} As nopCommerce's "Customer reports".`,
  })
  @ApiOkResponse({ type: AdminTopCustomerPageResponseDto })
  @INVALID_DOCS
  @SLOW_DOCS
  topCustomers(
    @Query() query: AdminTopCustomerQueryDto,
  ): Promise<AdminTopCustomerPageDto> {
    return this.reports.topCustomers(query);
  }
}
