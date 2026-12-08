import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';

/** Query of `GET /shoppingcart/estimateshipping`: where the order would go. */
export class EstimateShippingQueryDto {
  @ApiProperty({
    minimum: 1,
    maximum: MAX_ID,
    example: 14,
    description: 'A published district (`GET /directory/districts`).',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  DistrictId: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_ID,
    example: 6,
    description:
      'A published area of the district (`GET /district/getareasbydistrictid`). Required when the district has areas.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  AreaId?: number;
}

/** A way to ship the order, as nopCommerce's shipping option. */
export class ShippingOptionDto {
  @ApiProperty({ example: 1 })
  ShippingMethodId: number;

  @ApiProperty({ example: 'Standard delivery' })
  Name: string;

  @ApiProperty({ type: String, nullable: true, example: '2 to 4 days' })
  Description: string | null;

  @ApiProperty({
    example: 60,
    description: 'In Taka; 0 when the order ships free.',
  })
  Rate: number;

  @ApiProperty({ example: 'tk 60.00' })
  FormattedRate: string;
}

export class EstimateShippingDto {
  @ApiProperty({
    type: () => [ShippingOptionDto],
    description:
      'Every shipping method that delivers to the place, in display order. Empty when none does, or the cart is empty.',
  })
  ShippingOptions: ShippingOptionDto[];

  @ApiProperty({
    example: false,
    description:
      "True when every product ships free, or the cart's subtotal reaches the store's free-shipping amount.",
  })
  IsFreeShipping: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 550,
    description:
      'How much more to add to the cart to ship free; null when it already does or the store has no free-shipping amount.',
  })
  AmountToFreeShipping: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'tk 550.00' })
  FormattedAmountToFreeShipping: string | null;

  @ApiProperty({
    type: String,
    isArray: true,
    example: [],
    description:
      'Why there are no options: the cart is empty, or no method delivers to the place.',
  })
  Warnings: string[];
}

/** Body of `GET /shoppingcart/estimateshipping`. */
export class EstimateShippingResponseDto {
  @ApiProperty({ type: () => EstimateShippingDto })
  Data: EstimateShippingDto;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
