import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { DayBoundaryDate } from '../../../common/utils/day-boundary.util.js';
import { AdminOrderListItemDto } from '../../order/dto/admin-order.dto.js';
import { OrderStatus, ShippingStatus } from '../../order/order-status.js';
import { PaymentStatus } from '../../payment/payment-status.js';
import { ReportPeriod } from '../report-periods.js';
import type {
  BestsellerOrder,
  TopCustomerOrder,
} from '../report.repository.js';

const WHOLE_DAY =
  'A date alone (`2026-12-31`) is that whole day in Dhaka time.';

/** Stock at or below which a product counts as low, by default. */
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;
export const MAX_LOW_STOCK_THRESHOLD = 100_000;

const PERIOD_DOCS = {
  enum: ReportPeriod,
  enumName: 'ReportPeriod',
  default: ReportPeriod.Day,
  description: 'How long each bucket is. Weeks start on Saturday.',
} as const;

/** A date range of a report. */
export class AdminReportRangeQueryDto {
  @ApiPropertyOptional({
    type: String,
    example: '2026-12-01',
    description: `At or after. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('start')
  @IsDate()
  createdFrom?: Date;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-31',
    description: `At or before. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('end')
  @IsDate()
  createdTo?: Date;
}

/** Which orders a sales report counts. */
export class AdminReportOrderFilterDto extends AdminReportRangeQueryDto {
  @ApiPropertyOptional({
    enum: OrderStatus,
    enumName: 'OrderStatus',
    description: 'Only this status. Without it, cancelled orders are left out.',
  })
  @IsOptional()
  @IsEnum(OrderStatus)
  orderStatus?: OrderStatus;

  @ApiPropertyOptional({ enum: PaymentStatus, enumName: 'PaymentStatus' })
  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional({ enum: ShippingStatus, enumName: 'ShippingStatus' })
  @IsOptional()
  @IsEnum(ShippingStatus)
  shippingStatus?: ShippingStatus;
}

/** Query of `GET /admin/reports/orders/over-time`. */
export class AdminOrdersOverTimeQueryDto extends AdminReportOrderFilterDto {
  @ApiPropertyOptional(PERIOD_DOCS)
  @IsOptional()
  @IsEnum(ReportPeriod)
  period: ReportPeriod = ReportPeriod.Day;
}

/** Query of `GET /admin/reports/customers/over-time`. */
export class AdminCustomersOverTimeQueryDto extends AdminReportRangeQueryDto {
  @ApiPropertyOptional(PERIOD_DOCS)
  @IsOptional()
  @IsEnum(ReportPeriod)
  period: ReportPeriod = ReportPeriod.Day;
}

/** Query of `GET /admin/reports/bestsellers`. */
export class AdminBestsellerQueryDto extends IntersectionType(
  AdminReportOrderFilterDto,
  AdminPageQueryDto,
) {
  @ApiPropertyOptional({
    enum: ['quantity', 'amount'],
    default: 'quantity',
    description: 'Largest quantity sold, or largest amount, first.',
  })
  @IsOptional()
  @IsIn(['quantity', 'amount'])
  orderBy: BestsellerOrder = 'quantity';
}

/** Query of `GET /admin/reports/products/low-stock`. */
export class AdminLowStockQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({
    minimum: 0,
    maximum: MAX_LOW_STOCK_THRESHOLD,
    default: DEFAULT_LOW_STOCK_THRESHOLD,
    description: 'Products and combinations with at most this many in stock.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_LOW_STOCK_THRESHOLD)
  threshold: number = DEFAULT_LOW_STOCK_THRESHOLD;
}

/** Query of `GET /admin/reports/products/never-purchased`. */
export class AdminNeverPurchasedQueryDto extends IntersectionType(
  AdminReportRangeQueryDto,
  AdminPageQueryDto,
) {}

/** Query of `GET /admin/reports/top-customers`. */
export class AdminTopCustomerQueryDto extends IntersectionType(
  AdminReportOrderFilterDto,
  AdminPageQueryDto,
) {
  @ApiPropertyOptional({
    enum: ['total', 'count'],
    default: 'total',
    description: 'Largest order total, or most orders, first.',
  })
  @IsOptional()
  @IsIn(['total', 'count'])
  orderBy: TopCustomerOrder = 'total';
}

/** How many orders and what they total. */
export class AdminOrderCountDto {
  @ApiProperty({ example: 12 })
  orderCount: number;

  @ApiProperty({ example: 18450 })
  orderTotal: number;
}

/** Orders in each window, from today to all time, in Dhaka. */
export class AdminSalesWindowsDto {
  @ApiProperty({ type: () => AdminOrderCountDto })
  today: AdminOrderCountDto;

  @ApiProperty({
    type: () => AdminOrderCountDto,
    description: 'Since Saturday.',
  })
  thisWeek: AdminOrderCountDto;

  @ApiProperty({ type: () => AdminOrderCountDto })
  thisMonth: AdminOrderCountDto;

  @ApiProperty({ type: () => AdminOrderCountDto })
  thisYear: AdminOrderCountDto;

  @ApiProperty({ type: () => AdminOrderCountDto })
  allTime: AdminOrderCountDto;
}

export class AdminOrderStatusTotalsDto extends AdminSalesWindowsDto {
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' })
  orderStatus: OrderStatus;
}

/** Order totals by status, as nopCommerce's "Order totals". */
export class AdminOrdersByStatusDto {
  @ApiProperty({
    type: () => [AdminOrderStatusTotalsDto],
    description: 'Every status, in the order of their life.',
  })
  statuses: AdminOrderStatusTotalsDto[];

  @ApiProperty({
    type: () => AdminSalesWindowsDto,
    description: 'Every status but Cancelled.',
  })
  sales: AdminSalesWindowsDto;
}

/** Orders still to finish, cancelled ones left out. */
export class AdminIncompleteOrdersDto {
  @ApiProperty({
    type: () => AdminOrderCountDto,
    description: 'Payment pending.',
  })
  unpaid: AdminOrderCountDto;

  @ApiProperty({ type: () => AdminOrderCountDto })
  notYetShipped: AdminOrderCountDto;

  @ApiProperty({
    type: () => AdminOrderCountDto,
    description: 'Order status Pending: the store has not started on them.',
  })
  pending: AdminOrderCountDto;
}

/** The admin home page: today at a glance. */
export class AdminDashboardDto {
  @ApiProperty({
    type: () => AdminOrderCountDto,
    description: 'Orders placed today in Dhaka, cancelled ones left out.',
  })
  today: AdminOrderCountDto;

  @ApiProperty({ example: 4, description: 'Order status Pending.' })
  pendingOrders: number;

  @ApiProperty({
    example: 6,
    description: 'Payment pending, cancelled orders left out.',
  })
  unpaidOrders: number;

  @ApiProperty({
    example: 5,
    description: 'Not yet shipped, cancelled orders left out.',
  })
  notYetShippedOrders: number;

  @ApiProperty({
    example: 2,
    description: 'Accounts created today in Dhaka.',
  })
  newCustomersToday: number;

  @ApiProperty({
    example: 3,
    description:
      'Products and combinations with at most `lowStockThreshold` in stock.',
  })
  lowStockProducts: number;

  @ApiProperty({ example: DEFAULT_LOW_STOCK_THRESHOLD })
  lowStockThreshold: number;

  @ApiProperty({
    type: () => [AdminOrderListItemDto],
    description: 'The 5 latest orders, any status.',
  })
  latestOrders: AdminOrderListItemDto[];
}

/** One bucket of an over-time report. */
export class AdminReportPeriodDto {
  @ApiProperty({
    example: '2026-11-30T18:00:00.000Z',
    description: 'When the period starts: Dhaka midnight.',
  })
  start: Date;

  @ApiProperty({
    example: '2026-12-01',
    description:
      'The Dhaka date the period starts on; `2026-12` for a month, `2026` for a year.',
  })
  label: string;
}

export class AdminOrderPeriodDto extends AdminReportPeriodDto {
  @ApiProperty({ example: 3 })
  orderCount: number;

  @ApiProperty({ example: 4520 })
  orderTotal: number;
}

export class AdminCustomerPeriodDto extends AdminReportPeriodDto {
  @ApiProperty({ example: 2 })
  customerCount: number;
}

/** The range an over-time report covers. */
class AdminReportSpanDto {
  @ApiProperty(PERIOD_DOCS)
  period: ReportPeriod;

  @ApiProperty({ description: 'The start of the range.' })
  from: Date;

  @ApiProperty({ description: 'The end of the range.' })
  to: Date;
}

export class AdminOrdersOverTimeDto extends AdminReportSpanDto {
  @ApiProperty({
    type: () => [AdminOrderPeriodDto],
    description: 'Every period of the range, oldest first, empty ones too.',
  })
  items: AdminOrderPeriodDto[];

  @ApiProperty({ example: 40 })
  orderCount: number;

  @ApiProperty({ example: 61230 })
  orderTotal: number;
}

export class AdminCustomersOverTimeDto extends AdminReportSpanDto {
  @ApiProperty({
    type: () => [AdminCustomerPeriodDto],
    description: 'Every period of the range, oldest first, empty ones too.',
  })
  items: AdminCustomerPeriodDto[];

  @ApiProperty({ example: 18 })
  customerCount: number;
}

/** Paging of a report page. */
class AdminReportPagingDto {
  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminBestsellerDto {
  @ApiPropertyOptional({
    example: 2001,
    description: 'Only for a new-catalog product; `productId` is then 0.',
  })
  catalogProductId?: number;

  @ApiProperty({ example: 1003 })
  productId: number;

  @ApiProperty({
    example: 'Dust-Free Eraser',
    description: 'The name on the latest order.',
  })
  productName: string;

  @ApiProperty({ example: 120 })
  quantity: number;

  @ApiProperty({
    example: 1800,
    description: 'What the lines came to, after product discounts.',
  })
  amount: number;
}

export class AdminBestsellerPageDto extends AdminReportPagingDto {
  @ApiProperty({ type: () => [AdminBestsellerDto] })
  items: AdminBestsellerDto[];
}

/** A product, or one of its combinations, running out. */
export class AdminLowStockItemDto {
  @ApiProperty({ example: 1001 })
  productId: number;

  @ApiProperty({ example: 'Classic Canvas Sneaker' })
  productName: string;

  @ApiProperty({ type: String, nullable: true, example: 'SNK-11-21' })
  sku: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '1:11|2:21',
    description:
      'The combination; null for the stock of a product without combinations.',
  })
  attributesKey: string | null;

  @ApiProperty({ example: 'Color: Red; Size: M' })
  attributeInfo: string;

  @ApiProperty({ example: 2 })
  stockQuantity: number;

  @ApiProperty({ example: true })
  published: boolean;
}

export class AdminLowStockPageDto extends AdminReportPagingDto {
  @ApiProperty({ type: () => [AdminLowStockItemDto] })
  items: AdminLowStockItemDto[];

  @ApiProperty({ example: DEFAULT_LOW_STOCK_THRESHOLD })
  threshold: number;
}

export class AdminNeverPurchasedItemDto {
  @ApiProperty({ example: 1004 })
  productId: number;

  @ApiProperty({ example: 'Wooden Ruler' })
  productName: string;

  @ApiProperty({ type: String, nullable: true, example: 'RL-30' })
  sku: string | null;

  @ApiProperty({ example: 45 })
  price: number;

  @ApiProperty({ example: true })
  published: boolean;
}

export class AdminNeverPurchasedPageDto extends AdminReportPagingDto {
  @ApiProperty({ type: () => [AdminNeverPurchasedItemDto] })
  items: AdminNeverPurchasedItemDto[];
}

export class AdminDistrictSalesDto extends AdminOrderCountDto {
  @ApiProperty({ example: 14 })
  districtId: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Dhaka',
    description: 'The name on the latest order.',
  })
  districtName: string | null;
}

export class AdminTopCustomerDto extends AdminOrderCountDto {
  @ApiProperty({ example: 5 })
  customerId: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'jane@example.com',
    description: 'The email it had when deleted, for a deleted customer.',
  })
  customerEmail: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Jane Doe' })
  customerName: string | null;

  @ApiProperty({ example: false })
  deleted: boolean;
}

export class AdminTopCustomerPageDto extends AdminReportPagingDto {
  @ApiProperty({ type: () => [AdminTopCustomerDto] })
  items: AdminTopCustomerDto[];
}

export class AdminDashboardResponseDto extends ApiSuccessResponseDto<AdminDashboardDto> {
  @ApiProperty({ example: 'Dashboard' })
  declare message: string;

  @ApiProperty({ type: () => AdminDashboardDto })
  data: AdminDashboardDto;
}

export class AdminOrdersByStatusResponseDto extends ApiSuccessResponseDto<AdminOrdersByStatusDto> {
  @ApiProperty({ example: 'Order totals' })
  declare message: string;

  @ApiProperty({ type: () => AdminOrdersByStatusDto })
  data: AdminOrdersByStatusDto;
}

export class AdminOrdersOverTimeResponseDto extends ApiSuccessResponseDto<AdminOrdersOverTimeDto> {
  @ApiProperty({ example: 'Orders over time' })
  declare message: string;

  @ApiProperty({ type: () => AdminOrdersOverTimeDto })
  data: AdminOrdersOverTimeDto;
}

export class AdminIncompleteOrdersResponseDto extends ApiSuccessResponseDto<AdminIncompleteOrdersDto> {
  @ApiProperty({ example: 'Incomplete orders' })
  declare message: string;

  @ApiProperty({ type: () => AdminIncompleteOrdersDto })
  data: AdminIncompleteOrdersDto;
}

export class AdminCustomersOverTimeResponseDto extends ApiSuccessResponseDto<AdminCustomersOverTimeDto> {
  @ApiProperty({ example: 'Customers over time' })
  declare message: string;

  @ApiProperty({ type: () => AdminCustomersOverTimeDto })
  data: AdminCustomersOverTimeDto;
}

export class AdminBestsellerPageResponseDto extends ApiSuccessResponseDto<AdminBestsellerPageDto> {
  @ApiProperty({ example: 'Bestsellers' })
  declare message: string;

  @ApiProperty({ type: () => AdminBestsellerPageDto })
  data: AdminBestsellerPageDto;
}

export class AdminLowStockPageResponseDto extends ApiSuccessResponseDto<AdminLowStockPageDto> {
  @ApiProperty({ example: 'Low stock products' })
  declare message: string;

  @ApiProperty({ type: () => AdminLowStockPageDto })
  data: AdminLowStockPageDto;
}

export class AdminNeverPurchasedPageResponseDto extends ApiSuccessResponseDto<AdminNeverPurchasedPageDto> {
  @ApiProperty({ example: 'Products never purchased' })
  declare message: string;

  @ApiProperty({ type: () => AdminNeverPurchasedPageDto })
  data: AdminNeverPurchasedPageDto;
}

export class AdminDistrictSalesResponseDto extends ApiSuccessResponseDto<
  AdminDistrictSalesDto[]
> {
  @ApiProperty({ example: 'Sales by district' })
  declare message: string;

  @ApiProperty({ type: () => [AdminDistrictSalesDto] })
  data: AdminDistrictSalesDto[];
}

export class AdminTopCustomerPageResponseDto extends ApiSuccessResponseDto<AdminTopCustomerPageDto> {
  @ApiProperty({ example: 'Top customers' })
  declare message: string;

  @ApiProperty({ type: () => AdminTopCustomerPageDto })
  data: AdminTopCustomerPageDto;
}
