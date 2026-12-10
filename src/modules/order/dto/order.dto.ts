import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_NUMBER,
  MAX_PAGE_SIZE,
} from '../../../common/paging.js';
import { SelectedAttributeDto } from '../../catalog/dto/selected-attribute.dto.js';
import { PaymentStatus } from '../../payment/payment-status.js';
import { OrderStatus, ShippingStatus } from '../order-status.js';
import { CustomerOrderStatus } from '../order-timeline.js';

/** An address as it was when the order was placed. */
export class OrderAddressDto {
  @ApiProperty({ example: 1, description: '1 Home, 2 Office, 3 Other.' })
  AddressType: number;

  @ApiProperty({ example: 'Jane Doe' })
  FullName: string;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  Email: string | null;

  @ApiProperty({ type: String, nullable: true, example: '+8801700000000' })
  Phone: string | null;

  @ApiProperty({ example: 19 })
  CountryId: number;

  @ApiProperty({ example: 'Bangladesh' })
  CountryName: string;

  @ApiProperty({ example: 14 })
  DistrictId: number;

  @ApiProperty({ type: String, nullable: true, example: 'Dhaka' })
  DistrictName: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 6 })
  AreaId: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Mirpur' })
  AreaName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'House 12, Road 5' })
  StreetAddress: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1216' })
  ZipPostalCode: string | null;
}

/** A product of the order, at the price it was bought for. */
export class OrderItemAttributeValueDto {
  @ApiProperty({ example: 'Color' })
  Name: string;

  @ApiProperty({ example: 'Red' })
  Value: string;
}

export class OrderItemDto {
  @ApiPropertyOptional({
    example: 5001,
    description:
      'Only on a line of a new-catalog variant, with the four below; `ProductId` is then 0.',
  })
  VariantId?: number;

  @ApiPropertyOptional({ example: 2001 })
  CatalogProductId?: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Red / A4' })
  VariantTitle?: string | null;

  @ApiPropertyOptional({ type: () => [OrderItemAttributeValueDto] })
  SelectedAttributes?: OrderItemAttributeValueDto[];

  @ApiPropertyOptional({
    example: 120,
    description: 'The unit price before any sale.',
  })
  RegularPrice?: number;

  @ApiProperty({ example: 1001 })
  ProductId: number;

  @ApiProperty({ example: 'Classic Canvas Sneaker' })
  ProductName: string;

  @ApiProperty({ example: 'classic-canvas-sneaker' })
  ProductSeName: string;

  @ApiProperty({ type: String, nullable: true, example: 'SNK-12-21' })
  Sku: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'https://placehold.co/150x150/f5f5f5/333.png?text=Sneaker',
  })
  PictureUrl: string | null;

  @ApiProperty({ example: 'Size: L; Color: Red' })
  AttributeInfo: string;

  @ApiProperty({ type: () => [SelectedAttributeDto] })
  Attributes: SelectedAttributeDto[];

  @ApiProperty({ example: 2 })
  Quantity: number;

  @ApiProperty({ example: 1450, description: 'After product discounts.' })
  UnitPrice: number;

  @ApiProperty({ example: 'tk 1,450.00' })
  FormattedUnitPrice: string;

  @ApiProperty({ example: 2900, description: '`UnitPrice` × `Quantity`.' })
  SubTotal: number;

  @ApiProperty({ example: 'tk 2,900.00' })
  FormattedSubTotal: string;

  @ApiProperty({
    example: 0,
    description: 'What product discounts took off the line.',
  })
  Discount: number;

  @ApiProperty({ example: 'tk 0.00' })
  FormattedDiscount: string;
}

/** A discount the order got, and what it took off in all. */
export class OrderDiscountDto {
  @ApiProperty({ example: 'Welcome tk 100 off' })
  Name: string;

  @ApiProperty({ type: String, nullable: true, example: 'WELCOME100' })
  CouponCode: string | null;

  @ApiProperty({ example: 100 })
  Amount: number;

  @ApiProperty({ example: 'tk 100.00' })
  FormattedAmount: string;
}

/** What the order costs, part by part. */
export class OrderTotalsDto {
  @ApiProperty({
    example: 2900,
    description: 'The items, after product discounts.',
  })
  SubTotal: number;

  @ApiProperty({ example: 'tk 2,900.00' })
  FormattedSubTotal: string;

  @ApiProperty({
    example: 0,
    description: 'Taken off the subtotal by subtotal discounts.',
  })
  SubTotalDiscount: number;

  @ApiProperty({ example: 'tk 0.00' })
  FormattedSubTotalDiscount: string;

  @ApiProperty({
    example: 60,
    description: 'After shipping discounts; 0 when the order ships free.',
  })
  Shipping: number;

  @ApiProperty({ example: 'tk 60.00' })
  FormattedShipping: string;

  @ApiProperty({
    example: 0,
    description: "The payment method's fee (the store's cash on delivery fee).",
  })
  PaymentMethodAdditionalFee: number;

  @ApiProperty({ example: 'tk 0.00' })
  FormattedPaymentMethodAdditionalFee: string;

  @ApiProperty({
    example: 0,
    description: 'Taken off the order total by order total discounts.',
  })
  Discount: number;

  @ApiProperty({ example: 'tk 0.00' })
  FormattedDiscount: string;

  @ApiProperty({
    example: 2960,
    description:
      'What the customer pays: subtotal − subtotal discount + shipping + fee − discount.',
  })
  OrderTotal: number;

  @ApiProperty({ example: 'tk 2,960.00' })
  FormattedOrderTotal: string;

  @ApiProperty({
    type: () => [OrderDiscountDto],
    description:
      'Every discount the order gets (on products, the subtotal, shipping or the total), and what each takes off.',
  })
  Discounts: OrderDiscountDto[];
}

export class OrderNoteDto {
  @ApiProperty({ example: 'Your parcel is with the courier.' })
  Note: string;

  @ApiProperty({ type: Date })
  CreatedOn: Date;
}

const STATUS_DOCS = {
  OrderStatus: {
    enum: OrderStatus,
    enumName: 'OrderStatus',
    example: OrderStatus.Pending,
  },
  PaymentStatus: {
    enum: PaymentStatus,
    enumName: 'PaymentStatus',
    example: PaymentStatus.Pending,
  },
  ShippingStatus: {
    enum: ShippingStatus,
    enumName: 'ShippingStatus',
    example: ShippingStatus.NotYetShipped,
  },
  Status: {
    enum: CustomerOrderStatus,
    enumName: 'CustomerOrderStatus',
    example: CustomerOrderStatus.Processing,
    description: 'The status to show the customer.',
  },
  StatusName: { example: 'Processing', description: '`Status` as text.' },
} as const;

/** A step of the order's timeline. */
export class OrderStatusStepDto {
  @ApiProperty(STATUS_DOCS.Status)
  Status: CustomerOrderStatus;

  @ApiProperty(STATUS_DOCS.StatusName)
  StatusName: string;

  @ApiProperty({
    type: Date,
    nullable: true,
    description:
      'Null for a step not reached, or reached before its date was recorded.',
  })
  Date: Date | null;

  @ApiProperty({ example: true })
  IsCompleted: boolean;
}

/** A placed order, as the customer sees it. */
export class OrderDetailsDto extends OrderTotalsDto {
  @ApiProperty({ example: 1 })
  OrderId: number;

  @ApiProperty({ example: 'RS-000001' })
  CustomOrderNumber: string;

  @ApiProperty({ type: Date })
  CreatedOn: Date;

  @ApiProperty(STATUS_DOCS.OrderStatus)
  OrderStatus: OrderStatus;

  @ApiProperty(STATUS_DOCS.PaymentStatus)
  PaymentStatus: PaymentStatus;

  @ApiProperty(STATUS_DOCS.ShippingStatus)
  ShippingStatus: ShippingStatus;

  @ApiProperty(STATUS_DOCS.Status)
  Status: CustomerOrderStatus;

  @ApiProperty(STATUS_DOCS.StatusName)
  StatusName: string;

  @ApiProperty({
    type: () => [OrderStatusStepDto],
    description:
      'Every step for an active order; for a cancelled one, the steps it reached, then Cancelled.',
  })
  StatusHistory: OrderStatusStepDto[];

  @ApiProperty({ type: () => [OrderItemDto] })
  Items: OrderItemDto[];

  @ApiProperty({ type: () => OrderAddressDto })
  ShippingAddress: OrderAddressDto;

  @ApiProperty({ type: () => OrderAddressDto })
  BillingAddress: OrderAddressDto;

  @ApiProperty({ example: 'Standard delivery' })
  ShippingMethodName: string;

  @ApiProperty({ example: 'Payments.CashOnDelivery' })
  PaymentMethod: string;

  @ApiProperty({ example: 'Cash on delivery' })
  PaymentMethodName: string;

  @ApiProperty({ type: String, nullable: true, example: 'Please call first' })
  CustomerNote: string | null;

  @ApiProperty({
    type: () => [OrderNoteDto],
    description: 'Notes the store wrote for the customer, oldest first.',
  })
  Notes: OrderNoteDto[];

  @ApiProperty({
    example: true,
    description:
      "Whether the customer can still cancel it: it is Pending, not shipped and not paid. Always false for a guest's order.",
  })
  IsCancellable: boolean;

  @ApiProperty({
    example: true,
    description:
      'Whether `GET order/{orderId}/invoice` gives a PDF invoice: every order that is not cancelled.',
  })
  IsInvoiceAvailable: boolean;
}

export class OrderDetailsResponseDto {
  @ApiProperty({ type: () => OrderDetailsDto })
  Data: OrderDetailsDto;

  @ApiProperty({ example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** An order in the customer's order history. */
export class OrderSummaryDto {
  @ApiProperty({ example: 1 })
  OrderId: number;

  @ApiProperty({ example: 'RS-000001' })
  CustomOrderNumber: string;

  @ApiProperty({ type: Date })
  CreatedOn: Date;

  @ApiProperty(STATUS_DOCS.OrderStatus)
  OrderStatus: OrderStatus;

  @ApiProperty(STATUS_DOCS.PaymentStatus)
  PaymentStatus: PaymentStatus;

  @ApiProperty(STATUS_DOCS.ShippingStatus)
  ShippingStatus: ShippingStatus;

  @ApiProperty(STATUS_DOCS.Status)
  Status: CustomerOrderStatus;

  @ApiProperty(STATUS_DOCS.StatusName)
  StatusName: string;

  @ApiProperty({ example: 'Payments.CashOnDelivery' })
  PaymentMethod: string;

  @ApiProperty({ example: 'Cash on delivery' })
  PaymentMethodName: string;

  @ApiProperty({ example: 3, description: 'Items in the order.' })
  ItemCount: number;

  @ApiProperty({ example: 2960 })
  OrderTotal: number;

  @ApiProperty({ example: 'tk 2,960.00' })
  FormattedOrderTotal: string;

  @ApiProperty({
    example: true,
    description:
      "Whether the customer can still cancel it. Always false for a guest's order.",
  })
  IsCancellable: boolean;
}

/** One page of the customer's orders, newest first. */
export class OrderListDto {
  @ApiProperty({ type: () => [OrderSummaryDto] })
  Orders: OrderSummaryDto[];

  @ApiProperty({ example: 1 })
  PageNumber: number;

  @ApiProperty({ example: 20 })
  PageSize: number;

  @ApiProperty({ example: 42, description: 'Orders on every page.' })
  TotalItems: number;

  @ApiProperty({ example: 3, description: '0 when there are no orders.' })
  TotalPages: number;
}

export class OrderListResponseDto {
  @ApiProperty({ type: () => OrderListDto })
  Data: OrderListDto;

  @ApiProperty({ example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** Query of `GET /order/history`. */
export class OrderHistoryQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_NUMBER, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  PageNumber: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  PageSize: number = DEFAULT_PAGE_SIZE;
}

/** What `POST /order/{orderId}/reorder` put into the cart. */
export class ReorderResultDto {
  @ApiProperty({
    example: 2,
    description: "How many of the order's products were added to the cart.",
  })
  AddedProducts: number;

  @ApiProperty({
    type: String,
    isArray: true,
    example: ['Classic Canvas Sneaker: Only 1 left in stock'],
    description: 'Why each product that was not added could not be.',
  })
  Warnings: string[];

  @ApiProperty({ example: 5, description: 'Items in the cart now.' })
  TotalShoppingCartProducts: number;
}

export class ReorderResponseDto {
  @ApiProperty({ type: () => ReorderResultDto })
  Data: ReorderResultDto;

  @ApiProperty({
    example: 'The products have been added to your shopping cart',
  })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
