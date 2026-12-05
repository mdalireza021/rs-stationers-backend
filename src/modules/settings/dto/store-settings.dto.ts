import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNumber, Max, Min } from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { unlessNull } from '../../../common/validators/nullable.validator.js';
import type { StoreSettings } from '../store-settings.js';

/** Largest amount accepted, in Taka. */
const MAX_AMOUNT = 10_000_000;
const AMOUNT = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 };

/**
 * The store settings: the body of `PUT /admin/settings`, where every setting
 * must be present, and the data of both admin settings routes.
 */
export class StoreSettingsDto implements StoreSettings {
  @ApiProperty({
    minimum: 0,
    maximum: MAX_AMOUNT,
    example: 300,
    description:
      'Orders below this subtotal cannot be placed, in Taka. 0 means no minimum.',
  })
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  orderMinimumSubtotal: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: MAX_AMOUNT,
    example: 2000,
    description:
      'Shipping is free from this order subtotal on (after product and subtotal discounts), in Taka. null turns free shipping off.',
  })
  @unlessNull()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  freeShippingOverAmount: number | null;

  @ApiProperty({
    example: false,
    description: 'Whether guests may check out without registering.',
  })
  @IsBoolean()
  anonymousCheckoutAllowed: boolean;

  @ApiProperty({
    minimum: 0,
    maximum: MAX_AMOUNT,
    example: 0,
    description:
      'Fee added to the order total for cash on delivery, in Taka. 0 means none.',
  })
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  codAdditionalFee: number;
}

export class StoreSettingsResponseDto extends ApiSuccessResponseDto<StoreSettingsDto> {
  @ApiProperty({ example: 'Store settings' })
  declare message: string;

  @ApiProperty({ type: () => StoreSettingsDto })
  data: StoreSettingsDto;
}
