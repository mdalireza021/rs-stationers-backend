import { ApiProperty } from '@nestjs/swagger';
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
