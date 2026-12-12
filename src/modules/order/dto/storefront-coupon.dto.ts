import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import {
  COUPON_APPLICABILITY_SCOPES,
  COUPON_DISCOUNT_TYPES,
  type CouponApplicabilityScope,
  type CouponDiscountType,
} from '../../../database/schema/coupon.js';

/** A coupon a customer may be shown. No limits, counts or ids of others. */
export class AvailableCouponDto {
  @ApiProperty({ example: 'EID25' }) CouponCode: string;
  @ApiProperty({ example: 'Eid sale' }) Name: string;
  @ApiProperty({ type: String, nullable: true }) Description: string | null;
  @ApiProperty({ enum: COUPON_DISCOUNT_TYPES })
  DiscountType: CouponDiscountType;
  @ApiProperty({ example: 25, description: 'Percent or taka; 0 for delivery.' })
  DiscountValue: number;
  @ApiProperty({ example: 500 }) MinimumOrderAmount: number;
  @ApiProperty({ type: Number, nullable: true, example: 200 })
  MaximumDiscountAmount: number | null;
  @ApiProperty({ type: Date, nullable: true }) ExpiresAt: Date | null;
  @ApiProperty() FirstOrderOnly: boolean;
  @ApiProperty({ enum: COUPON_APPLICABILITY_SCOPES })
  ApplicabilityScope: CouponApplicabilityScope;
}

export class AvailableCouponListDto {
  @ApiProperty({ type: () => [AvailableCouponDto] })
  Items: AvailableCouponDto[];
}

export class AvailableCouponsResponseDto {
  @ApiProperty({ type: () => AvailableCouponListDto })
  Data: AvailableCouponListDto;
  @ApiProperty({ example: '' }) Message: string;
  @ApiProperty({ type: [String], example: [''] }) ErrorList: string[];
}

/** What a customer sends: the code and, optionally, where it goes. */
export class CouponFormDto {
  @ApiProperty({ example: 'EID25', maxLength: 50 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  CouponCode: string;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 1,
    description:
      "Where delivery is priced for; the customer's default address when left out.",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  ShippingAddressId?: number | null;
}

export class CouponRequestDto {
  @ApiProperty({ type: () => CouponFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CouponFormDto)
  Data: CouponFormDto;
}

export class CouponAddressQueryDto {
  @ApiPropertyOptional({
    description:
      "Where delivery is priced for; the customer's default address when left out.",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  ShippingAddressId?: number;
}

export class CouponLineDto {
  @ApiProperty() VariantId: number;
  @ApiProperty() ProductId: number;
  @ApiProperty() Quantity: number;
  @ApiProperty({ example: 400 }) LineSubTotal: number;
  @ApiProperty({ example: 40 }) DiscountAmount: number;
  @ApiProperty({ description: 'Whether the coupon covers this line.' })
  Eligible: boolean;
}

export class CouponErrorDto {
  @ApiProperty({ example: 'COUPON_MINIMUM_ORDER_NOT_MET' }) Code: string;
  @ApiProperty({ example: 'Add Tk 100.00 more to reach the minimum' })
  Message: string;
}

/** The cart's amounts with a coupon, as checkout would charge them. */
export class CouponBreakdownDto {
  @ApiProperty({ description: 'Whether a coupon is in these amounts.' })
  Applied: boolean;
  @ApiProperty({ type: String, nullable: true, example: 'EID25' })
  CouponCode: string | null;
  @ApiProperty({ type: String, nullable: true }) Name: string | null;
  @ApiProperty({ type: String, nullable: true }) Description: string | null;
  @ApiProperty({ enum: COUPON_DISCOUNT_TYPES, nullable: true })
  DiscountType: CouponDiscountType | null;
  @ApiProperty({ type: Number, nullable: true, example: 10 })
  DiscountValue: number | null;
  @ApiProperty({ type: Date, nullable: true }) ExpiresAt: Date | null;
  @ApiProperty({ example: 400 }) SubTotal: number;
  @ApiProperty({ example: 400 }) EligibleSubTotal: number;
  @ApiProperty({ example: 40 }) DiscountAmount: number;
  @ApiProperty({ example: 0 }) ShippingDiscount: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 80,
    description: 'What delivery costs after discounts; null with no address.',
  })
  ShippingCharge: number | null;
  @ApiProperty({
    description:
      'No address yet: `ShippingCharge` is unknown and left out of the total.',
  })
  ShippingPending: boolean;
  @ApiProperty({ example: 0, description: 'The store charges no tax.' })
  TaxAmount: number;
  @ApiProperty({ example: 0 }) PaymentFee: number;
  @ApiProperty({ example: 440 }) PayableAmount: number;
  @ApiProperty({ type: () => [CouponLineDto] }) Items: CouponLineDto[];
  @ApiProperty({
    type: () => CouponErrorDto,
    nullable: true,
    description: 'Why the applied coupon no longer works.',
  })
  CouponError: CouponErrorDto | null;
}

export class CouponBreakdownResponseDto {
  @ApiProperty({ type: () => CouponBreakdownDto }) Data: CouponBreakdownDto;
  @ApiProperty({ example: '' }) Message: string;
  @ApiProperty({ type: [String], example: [''] }) ErrorList: string[];
}
