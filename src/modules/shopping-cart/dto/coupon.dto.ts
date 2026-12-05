import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsObject, IsString, Matches, ValidateNested } from 'class-validator';
import {
  COUPON_CODE_PATTERN,
  COUPON_CODE_RULE,
} from '../../discount/coupon-code.js';

/** The coupon code to apply. */
export class ApplyCouponFormDto {
  @ApiProperty({
    example: 'WELCOME100',
    pattern: COUPON_CODE_PATTERN.source,
    description: 'Case does not matter.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(COUPON_CODE_PATTERN, {
    message: `CouponCode must be ${COUPON_CODE_RULE}`,
  })
  CouponCode: string;
}

/** Body of `POST /shoppingcart/applycoupon`. */
export class ApplyCouponRequestDto {
  @ApiProperty({ type: () => ApplyCouponFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ApplyCouponFormDto)
  Data: ApplyCouponFormDto;
}
