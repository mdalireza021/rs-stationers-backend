import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { MAX_COMBINATIONS } from '../../variants/combinations.js';
import { MONEY_PATTERN } from '../money.js';

/** Only one currency until something converts between them. */
export const CURRENCIES = ['BDT'] as const;
const ZONE = /(Z|[+-]\d{2}:\d{2})$/;

const amount = (field: string) => ({
  message: `${field} must be text such as "1250.00", not negative, with at most 2 decimals`,
});
const moment = (field: string) => ({
  message: `${field} must be an ISO 8601 date and time with a time zone`,
});

export class PriceFormDto {
  @ApiProperty({ type: String, example: '1250.00' })
  @Matches(MONEY_PATTERN, amount('regularPrice'))
  regularPrice: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '999.00' })
  @IsOptional()
  @Matches(MONEY_PATTERN, amount('salePrice'))
  salePrice?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '700.00',
    description: 'Private: never returned to customers.',
  })
  @IsOptional()
  @Matches(MONEY_PATTERN, amount('costPrice'))
  costPrice?: string | null;

  @ApiPropertyOptional({ enum: CURRENCIES, default: 'BDT' })
  @IsOptional()
  @IsIn(CURRENCIES)
  currency?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2026-12-15T00:00:00+06:00',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, moment('saleStartAt'))
  @Matches(ZONE, moment('saleStartAt'))
  saleStartAt?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2026-12-31T23:59:00+06:00',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, moment('saleEndAt'))
  @Matches(ZONE, moment('saleEndAt'))
  saleEndAt?: string | null;
}

export class BulkPriceDto extends PriceFormDto {
  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  variantId: number;
}

/** Body of `PUT .../products/:productId/prices`. */
export class BulkPricesFormDto {
  @ApiProperty({ type: () => [BulkPriceDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_COMBINATIONS)
  @ValidateNested({ each: true })
  @Type(() => BulkPriceDto)
  prices: BulkPriceDto[];
}

export class PriceDto {
  @ApiProperty({ example: '1250.00' })
  regularPrice: string;

  @ApiProperty({ type: String, nullable: true, example: '999.00' })
  salePrice: string | null;

  @ApiProperty({ type: String, nullable: true, example: '700.00' })
  costPrice: string | null;

  @ApiProperty({ example: 'BDT' })
  currency: string;

  @ApiProperty({ type: String, nullable: true })
  saleStartAt: string | null;

  @ApiProperty({ type: String, nullable: true })
  saleEndAt: string | null;

  @ApiProperty({ example: '999.00', description: 'What it sells for now.' })
  effectivePrice: string;

  @ApiProperty()
  onSale: boolean;
}

export class VariantPriceDto {
  @ApiProperty({ example: 12 })
  variantId: number;

  @ApiProperty({ example: 'TSHIRT-BLACK-M' })
  sku: string;

  @ApiProperty({ type: () => PriceDto, nullable: true })
  price: PriceDto | null;
}

export class VariantPriceResponseDto extends ApiSuccessResponseDto<VariantPriceDto> {
  @ApiProperty({ type: () => VariantPriceDto })
  data: VariantPriceDto;
}

export class VariantPriceListResponseDto extends ApiSuccessResponseDto<
  VariantPriceDto[]
> {
  @ApiProperty({ type: () => [VariantPriceDto] })
  data: VariantPriceDto[];
}
