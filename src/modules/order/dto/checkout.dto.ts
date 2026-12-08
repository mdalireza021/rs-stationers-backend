import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { CustomerAddressFormDto } from '../../customer/dto/customer-address.dto.js';
import { CASH_ON_DELIVERY } from '../../payment/cash-on-delivery.payment-method.js';
import { OrderAddressDto, OrderItemDto, OrderTotalsDto } from './order.dto.js';

export const MAX_CUSTOMER_NOTE_LENGTH = 1000;

/**
 * How the order should be delivered and paid. Send an address book id or a
 * whole address for each address; guests can only send whole addresses.
 */
export class CheckoutFormDto {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_ID,
    example: 1,
    description:
      "An address from the signed-in customer's address book (`GET /customer/addresses`). Send this or `ShippingAddress`.",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  ShippingAddressId?: number | null;

  @ApiPropertyOptional({
    type: () => CustomerAddressFormDto,
    nullable: true,
    description:
      "The whole delivery address, with the address book's rules. Send this or `ShippingAddressId`.",
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerAddressFormDto)
  ShippingAddress?: CustomerAddressFormDto | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_ID,
    example: null,
    description:
      'The billing address from the address book. Leave out both billing fields to bill the delivery address.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  BillingAddressId?: number | null;

  @ApiPropertyOptional({
    type: () => CustomerAddressFormDto,
    nullable: true,
    description: 'The whole billing address, instead of `BillingAddressId`.',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CustomerAddressFormDto)
  BillingAddress?: CustomerAddressFormDto | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_ID,
    example: 1,
    description:
      'Leave out to use the first active shipping method (by display order) that delivers to the address.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  ShippingMethodId?: number | null;

  @ApiProperty({ enum: [CASH_ON_DELIVERY], example: CASH_ON_DELIVERY })
  @IsString()
  @MaxLength(100)
  PaymentMethod: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_CUSTOMER_NOTE_LENGTH,
    example: 'Please call before delivery',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_CUSTOMER_NOTE_LENGTH)
  CustomerNote?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    example: 3320,
    description:
      "Confirm only: the `OrderTotal` the customer saw in the summary. If the total is now different (a price, a discount or the shipping changed), nothing is placed and the answer is a 409 with the new summary in `Data`. Leave it out to accept today's total.",
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0)
  ExpectedTotal?: number | null;
}

/** Body of `POST /checkout/summary` and `POST /checkout/confirm`. */
export class CheckoutRequestDto {
  @ApiProperty({ type: () => CheckoutFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CheckoutFormDto)
  Data: CheckoutFormDto;
}

/** What the order would be, if confirmed now. */
export class CheckoutSummaryDto extends OrderTotalsDto {
  @ApiProperty({ type: () => [OrderItemDto] })
  Items: OrderItemDto[];

  @ApiProperty({ type: () => OrderAddressDto })
  ShippingAddress: OrderAddressDto;

  @ApiProperty({ type: () => OrderAddressDto })
  BillingAddress: OrderAddressDto;

  @ApiProperty({ example: 1 })
  ShippingMethodId: number;

  @ApiProperty({ example: 'Standard delivery' })
  ShippingMethodName: string;

  @ApiProperty({
    example: false,
    description:
      "Every product ships free, or the subtotal reaches the store's free-shipping amount.",
  })
  IsFreeShipping: boolean;

  @ApiProperty({ example: CASH_ON_DELIVERY })
  PaymentMethod: string;

  @ApiProperty({ example: 'Cash on delivery' })
  PaymentMethodName: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  CustomerNote: string | null;
}

export class CheckoutSummaryResponseDto {
  @ApiProperty({ type: () => CheckoutSummaryDto })
  Data: CheckoutSummaryDto;

  @ApiProperty({ example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** A 409 of `POST /checkout/confirm`. */
export class CheckoutConflictResponseDto {
  @ApiProperty({
    type: () => CheckoutSummaryDto,
    nullable: true,
    description:
      'The new summary when the total changed (`ExpectedTotal`); null otherwise.',
  })
  Data: CheckoutSummaryDto | null;

  @ApiProperty({ example: 'The order total has changed' })
  Message: string;

  @ApiProperty({
    type: [String],
    example: [
      'The total is now Tk 3,420.00; review the order and confirm it again',
    ],
  })
  ErrorList: string[];
}
