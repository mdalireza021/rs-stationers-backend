import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { DayBoundaryDate } from '../../../common/utils/day-boundary.util.js';
import { MAX_SELECTED_ATTRIBUTES } from '../../catalog/dto/selected-attribute.dto.js';
import { AdminCustomerAddressFormDto } from '../../customer/dto/admin/admin-customer-form.dto.js';
import { DiscountType } from '../../discount/discount-type.js';
import { PaymentStatus } from '../../payment/payment-status.js';
import { OrderStatus, ShippingStatus } from '../order-status.js';

export const MAX_ORDER_NOTE_LENGTH = 2000;

/** How a date-only filter reads, for the API docs. */
const WHOLE_DAY =
  'A date alone (`2026-12-31`) is that whole day in Dhaka time.';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class AdminOrderAddressDto {
  @ApiProperty({ example: 1, description: '1 Home, 2 Office, 3 Other.' })
  addressType: number;

  @ApiProperty({ example: 'Jane Doe' })
  fullName: string;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  email: string | null;

  @ApiProperty({ type: String, nullable: true, example: '+8801700000000' })
  phone: string | null;

  @ApiProperty({ example: 14 })
  districtId: number;

  @ApiProperty({ type: String, nullable: true, example: 'Dhaka' })
  districtName: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 6 })
  cityId: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Mirpur' })
  cityName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'House 12, Road 5' })
  streetAddress: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1216' })
  zipPostalCode: string | null;
}

export class AdminOrderItemAttributeDto {
  @ApiProperty({ example: 1 })
  attributeId: number;

  @ApiProperty({ type: Number, isArray: true, example: [12] })
  valueIds: number[];
}

export class AdminOrderItemDto {
  @ApiPropertyOptional({
    example: 5001,
    description: 'Only on a variant line; `productId` is then 0.',
  })
  variantId?: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Red / A4' })
  variantTitle?: string | null;

  @ApiProperty({ example: 1001 })
  productId: number;

  @ApiProperty({ example: 'Classic Canvas Sneaker' })
  productName: string;

  @ApiProperty({ type: String, nullable: true, example: 'SNK-12-21' })
  sku: string | null;

  @ApiProperty({ example: 'Size: L; Color: Red' })
  attributeInfo: string;

  @ApiProperty({ type: () => [AdminOrderItemAttributeDto] })
  attributes: AdminOrderItemAttributeDto[];

  @ApiProperty({ example: 2 })
  quantity: number;

  @ApiProperty({ example: 1450, description: 'After product discounts.' })
  unitPrice: number;

  @ApiProperty({ example: 2900 })
  subTotal: number;

  @ApiProperty({
    example: 0,
    description: 'What product discounts took off the line.',
  })
  discount: number;
}

/** A discount the order got, as it was when the order was placed. */
export class AdminOrderDiscountDto {
  @ApiProperty({ example: 2 })
  discountId: number;

  @ApiProperty({ example: 'Welcome tk 100 off' })
  name: string;

  @ApiProperty({ enum: DiscountType, enumName: 'DiscountType' })
  discountType: DiscountType;

  @ApiProperty({ type: String, nullable: true, example: 'WELCOME100' })
  couponCode: string | null;

  @ApiProperty({ example: 100, description: 'What it took off in all.' })
  amount: number;
}

export class AdminOrderNoteDto {
  @ApiProperty({ example: 'The order has been shipped' })
  note: string;

  @ApiProperty({ example: false })
  displayToCustomer: boolean;

  @ApiProperty({ type: Date })
  createdAt: Date;
}

const ENUMS = {
  orderStatus: { enum: OrderStatus, enumName: 'OrderStatus' },
  paymentStatus: { enum: PaymentStatus, enumName: 'PaymentStatus' },
  shippingStatus: { enum: ShippingStatus, enumName: 'ShippingStatus' },
} as const;

/** An order with everything an administrator needs to handle it. */
export class AdminOrderDto {
  @ApiProperty({ example: 1 })
  orderId: number;

  @ApiProperty({ example: 'RS-000001' })
  customOrderNumber: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 5,
    description: "Null for a guest's order.",
  })
  customerId: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  customerEmail: string | null;

  @ApiProperty(ENUMS.orderStatus)
  orderStatus: OrderStatus;

  @ApiProperty(ENUMS.paymentStatus)
  paymentStatus: PaymentStatus;

  @ApiProperty(ENUMS.shippingStatus)
  shippingStatus: ShippingStatus;

  @ApiProperty({ example: 'Payments.CashOnDelivery' })
  paymentMethodSystemName: string;

  @ApiProperty({ example: 'Cash on delivery' })
  paymentMethodName: string;

  @ApiProperty({ example: 1 })
  shippingMethodId: number;

  @ApiProperty({ example: 'Standard delivery' })
  shippingMethodName: string;

  @ApiProperty({ type: () => AdminOrderAddressDto })
  shippingAddress: AdminOrderAddressDto;

  @ApiProperty({ type: () => AdminOrderAddressDto })
  billingAddress: AdminOrderAddressDto;

  @ApiProperty({ type: () => [AdminOrderItemDto] })
  items: AdminOrderItemDto[];

  @ApiProperty({ example: 2900, description: 'After product discounts.' })
  orderSubtotal: number;

  @ApiProperty({ example: 0 })
  orderSubTotalDiscount: number;

  @ApiProperty({ example: 60, description: 'After shipping discounts.' })
  orderShipping: number;

  @ApiProperty({ example: 0 })
  paymentMethodAdditionalFee: number;

  @ApiProperty({ example: 0 })
  orderDiscount: number;

  @ApiProperty({ example: 2960 })
  orderTotal: number;

  @ApiProperty({ type: () => [AdminOrderDiscountDto] })
  discounts: AdminOrderDiscountDto[];

  @ApiProperty({ type: String, nullable: true, example: null })
  customerNote: string | null;

  @ApiProperty({
    type: () => [AdminOrderNoteDto],
    description: 'The order history, oldest first.',
  })
  notes: AdminOrderNoteDto[];

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  confirmedAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  processingAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  paidAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  shippedAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  deliveredAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  cancelledAt: Date | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description:
      'When a refused parcel came back (`return`); the order was cancelled then too.',
  })
  returnedAt: Date | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description:
      'When the order last changed. Send it back with an edit: the edit is refused (409) if the order changed since.',
  })
  updatedAt: Date | null;

  @ApiProperty({
    example: true,
    description:
      'Whether the items and addresses can be edited: Pending, Confirmed or Processing, not shipped and not paid.',
  })
  editable: boolean;
}

export class AdminOrderResponseDto extends ApiSuccessResponseDto<AdminOrderDto> {
  @ApiProperty({ example: 'Order' })
  declare message: string;

  @ApiProperty({ type: () => AdminOrderDto })
  data: AdminOrderDto;
}

/** An order in the admin order list. */
export class AdminOrderListItemDto {
  @ApiProperty({ example: 1 })
  orderId: number;

  @ApiProperty({ example: 'RS-000001' })
  customOrderNumber: string;

  @ApiProperty({ type: Number, nullable: true, example: 5 })
  customerId: number | null;

  @ApiProperty({
    example: 'Jane Doe',
    description: 'The name on the delivery address.',
  })
  customerName: string;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  customerEmail: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '+8801700000000',
    description: 'The delivery phone.',
  })
  phone: string | null;

  @ApiProperty(ENUMS.orderStatus)
  orderStatus: OrderStatus;

  @ApiProperty(ENUMS.paymentStatus)
  paymentStatus: PaymentStatus;

  @ApiProperty(ENUMS.shippingStatus)
  shippingStatus: ShippingStatus;

  @ApiProperty({ example: 3 })
  itemCount: number;

  @ApiProperty({ example: 2960 })
  orderTotal: number;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;
}

export class AdminOrderPageDto {
  @ApiProperty({ type: () => [AdminOrderListItemDto] })
  items: AdminOrderListItemDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminOrderPageResponseDto extends ApiSuccessResponseDto<AdminOrderPageDto> {
  @ApiProperty({ example: 'Orders' })
  declare message: string;

  @ApiProperty({ type: () => AdminOrderPageDto })
  data: AdminOrderPageDto;
}

/** Filters of `GET /admin/orders` and its export. */
export class AdminOrderFilterQueryDto {
  @ApiPropertyOptional(ENUMS.orderStatus)
  @IsOptional()
  @IsEnum(OrderStatus)
  orderStatus?: OrderStatus;

  @ApiPropertyOptional(ENUMS.paymentStatus)
  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional(ENUMS.shippingStatus)
  @IsOptional()
  @IsEnum(ShippingStatus)
  shippingStatus?: ShippingStatus;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_ID,
    example: 5,
    description: "A customer's orders.",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  customerId?: number;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-01',
    description: `Placed at or after. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('start')
  @IsDate()
  createdFrom?: Date;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-31',
    description: `Placed at or before. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('end')
  @IsDate()
  createdTo?: Date;

  @ApiPropertyOptional({
    example: 'RS-0001',
    description:
      "Part of the order number, the customer's email or the delivery phone.",
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(254)
  q?: string;
}

/** Query of `GET /admin/orders`: a page of what passes the filters. */
export class AdminOrderListQueryDto extends IntersectionType(
  AdminPageQueryDto,
  AdminOrderFilterQueryDto,
) {}

/** Body of `POST /admin/orders/:orderId/notes`. */
export class AdminOrderNoteFormDto {
  @ApiProperty({
    example: 'Your parcel is with the courier.',
    maxLength: MAX_ORDER_NOTE_LENGTH,
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_ORDER_NOTE_LENGTH)
  note: string;

  @ApiPropertyOptional({
    default: false,
    description: "Show the note on the customer's order page.",
  })
  @IsOptional()
  @IsBoolean()
  displayToCustomer?: boolean;
}

/** Most lines an edited order may have, and most of one line. */
export const MAX_ORDER_EDIT_LINES = 100;
export const MAX_ORDER_LINE_QUANTITY = 10000;
const MAX_UNIT_PRICE = 10_000_000;

/** The values of one attribute of an order line. */
export class AdminOrderLineAttributeFormDto {
  @ApiProperty({ minimum: 1, maximum: MAX_ID, example: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  attributeId: number;

  @ApiProperty({ type: Number, isArray: true, example: [11] })
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_ATTRIBUTES)
  @IsInt({ each: true })
  @Min(1, { each: true })
  valueIds: number[];
}

/** A line of the edited order. */
export class AdminOrderLineFormDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_ID,
    example: 1002,
    description: 'Required without `variantId`.',
  })
  @ValidateIf(
    (line: AdminOrderLineFormDto) =>
      line.variantId === undefined || line.productId !== undefined,
  )
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  productId?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_ID,
    example: 5001,
    description:
      'A new-catalog variant; then leave out `productId` and `attributes`.',
  })
  @ValidateIf((line: AdminOrderLineFormDto) => line.variantId !== undefined)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  variantId?: number;

  @ApiPropertyOptional({
    type: () => [AdminOrderLineAttributeFormDto],
    default: [],
    description:
      "The attribute values, as the order's items list them. A line with the product and values of an item keeps that item; any other line is new.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => AdminOrderLineAttributeFormDto)
  attributes?: AdminOrderLineAttributeFormDto[];

  @ApiProperty({ minimum: 1, maximum: MAX_ORDER_LINE_QUANTITY, example: 2 })
  @IsInt()
  @Min(1)
  @Max(MAX_ORDER_LINE_QUANTITY)
  quantity: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    example: null,
    description:
      'Replaces the unit price, after discounts; the line then has no discount. Leave out to keep the price of a kept item, or to price a new one now.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_UNIT_PRICE)
  unitPrice?: number | null;
}

/** What every order edit sends: the version it edits, shipping and a note. */
class AdminOrderEditFormDto {
  @ApiProperty({
    example: '2026-12-04T12:00:00.000Z',
    description:
      "The order's `updatedAt` as read. A different one is refused (409).",
  })
  @Type(() => Date)
  @IsDate()
  updatedAt: Date;

  @ApiPropertyOptional({
    default: false,
    description:
      "Price shipping again for the address and the edited items: the order takes the method of the address's district and its charge today. Without it or `orderShipping`, shipping stays as it is.",
  })
  @IsOptional()
  @IsBoolean()
  recalculateShipping?: boolean;

  @ApiPropertyOptional({
    minimum: 0,
    example: 60,
    description: 'Sets the shipping instead; not with `recalculateShipping`.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_UNIT_PRICE)
  orderShipping?: number;

  @ApiPropertyOptional({
    maxLength: MAX_ORDER_NOTE_LENGTH,
    example: 'The customer asked for one more notebook by phone.',
    description:
      "Added to the order's history after the note saying what changed.",
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_ORDER_NOTE_LENGTH)
  note?: string;

  @ApiPropertyOptional({
    default: false,
    description: "Show `note` on the customer's order page.",
  })
  @IsOptional()
  @IsBoolean()
  displayNoteToCustomer?: boolean;
}

/** Body of `PUT /admin/orders/:orderId/items`. */
export class AdminOrderItemsFormDto extends AdminOrderEditFormDto {
  @ApiProperty({
    type: () => [AdminOrderLineFormDto],
    minItems: 1,
    maxItems: MAX_ORDER_EDIT_LINES,
    description:
      'Every line the order keeps or gets; items left out are removed.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ORDER_EDIT_LINES)
  @ValidateNested({ each: true })
  @Type(() => AdminOrderLineFormDto)
  items: AdminOrderLineFormDto[];
}

/** Body of `PUT /admin/orders/:orderId/addresses`. */
export class AdminOrderAddressesFormDto extends AdminOrderEditFormDto {
  @ApiPropertyOptional({
    type: () => AdminCustomerAddressFormDto,
    description: 'Replaces the delivery address. Leave out to keep it.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AdminCustomerAddressFormDto)
  shippingAddress?: AdminCustomerAddressFormDto;

  @ApiPropertyOptional({
    type: () => AdminCustomerAddressFormDto,
    description: 'Replaces the billing address. Leave out to keep it.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => AdminCustomerAddressFormDto)
  billingAddress?: AdminCustomerAddressFormDto;
}
