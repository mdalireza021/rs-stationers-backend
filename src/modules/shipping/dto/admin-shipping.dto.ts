import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_NUMBER,
  MAX_PAGE_SIZE,
} from '../../../common/paging.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { unlessNull } from '../../../common/validators/nullable.validator.js';

/** Largest rate accepted, in Taka. */
const MAX_RATE = 1_000_000;
const AMOUNT = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 };
const MAX_DISPLAY_ORDER = 1_000_000;
/** Most districts one bulk request prices; Bangladesh has 64. */
const MAX_BULK_DISTRICTS = 500;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Body of `POST` and `PUT /admin/shipping/methods[/:shippingMethodId]`. */
export class ShippingMethodFormDto {
  @ApiProperty({ example: 'Standard delivery', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2 to 4 days',
    maxLength: 1000,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;

  @ApiPropertyOptional({
    default: true,
    description: 'Inactive methods are not offered to customers.',
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class AdminShippingMethodDto {
  @ApiProperty({ example: 1 })
  shippingMethodId: number;

  @ApiProperty({ example: 'Standard delivery' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: '2 to 4 days' })
  description: string | null;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({ example: true })
  active: boolean;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;
}

export class AdminShippingMethodResponseDto extends ApiSuccessResponseDto<AdminShippingMethodDto> {
  @ApiProperty({ example: 'Shipping method' })
  declare message: string;

  @ApiProperty({ type: () => AdminShippingMethodDto })
  data: AdminShippingMethodDto;
}

export class AdminShippingMethodListResponseDto extends ApiSuccessResponseDto<
  AdminShippingMethodDto[]
> {
  @ApiProperty({ example: 'Shipping methods' })
  declare message: string;

  @ApiProperty({ type: () => [AdminShippingMethodDto] })
  data: AdminShippingMethodDto[];
}

/** Body of `POST` and `PUT /admin/shipping/rates[/:shippingRateId]`. */
export class ShippingRateFormDto {
  @ApiProperty({ minimum: 1, maximum: MAX_ID, example: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  shippingMethodId: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 14,
    description:
      'A published district; null for the default rate of the method, which applies wherever no district or city rate does.',
  })
  @unlessNull()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  districtId: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: null,
    description:
      'A published city of the district, for a rate of that city only; null for the whole district.',
  })
  @unlessNull()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  cityId: number | null;

  @ApiProperty({
    minimum: 0,
    maximum: MAX_RATE,
    example: 60,
    description: 'In Taka.',
  })
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_RATE)
  rate: number;
}

export class AdminShippingRateDto {
  @ApiProperty({ example: 1 })
  shippingRateId: number;

  @ApiProperty({ example: 1 })
  shippingMethodId: number;

  @ApiProperty({ type: Number, nullable: true, example: 14 })
  districtId: number | null;

  @ApiProperty({ type: Number, nullable: true, example: null })
  cityId: number | null;

  @ApiProperty({ example: 60 })
  rate: number;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;
}

export class AdminShippingRateResponseDto extends ApiSuccessResponseDto<AdminShippingRateDto> {
  @ApiProperty({ example: 'Shipping rate' })
  declare message: string;

  @ApiProperty({ type: () => AdminShippingRateDto })
  data: AdminShippingRateDto;
}

export class AdminShippingRatePageDto {
  @ApiProperty({ type: () => [AdminShippingRateDto] })
  items: AdminShippingRateDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminShippingRatePageResponseDto extends ApiSuccessResponseDto<AdminShippingRatePageDto> {
  @ApiProperty({ example: 'Shipping rates' })
  declare message: string;

  @ApiProperty({ type: () => AdminShippingRatePageDto })
  data: AdminShippingRatePageDto;
}

/** Body of `PUT /admin/shipping/rates/districts`. */
export class DistrictRatesFormDto {
  @ApiProperty({ minimum: 1, maximum: MAX_ID, example: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  shippingMethodId: number;

  @ApiProperty({
    type: [Number],
    example: [10, 14],
    minItems: 1,
    maxItems: MAX_BULK_DISTRICTS,
    uniqueItems: true,
    description: 'Published districts that get this rate.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_BULK_DISTRICTS)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  districtIds: number[];

  @ApiProperty({
    minimum: 0,
    maximum: MAX_RATE,
    example: 150,
    description: 'In Taka.',
  })
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_RATE)
  rate: number;

  @ApiPropertyOptional({
    default: false,
    description:
      'Also delete the area (city) rates of the method in these districts, so every area charges `rate`. Otherwise they stay and apply before the district rate.',
  })
  @IsOptional()
  @IsBoolean()
  removeAreaRates?: boolean;
}

export class AdminDistrictRatesDto {
  @ApiProperty({
    type: () => [AdminShippingRateDto],
    description: 'The district rates of the districts sent.',
  })
  rates: AdminShippingRateDto[];

  @ApiProperty({ example: 0 })
  removedAreaRates: number;
}

export class AdminDistrictRatesResponseDto extends ApiSuccessResponseDto<AdminDistrictRatesDto> {
  @ApiProperty({ example: 'District rates saved' })
  declare message: string;

  @ApiProperty({ type: () => AdminDistrictRatesDto })
  data: AdminDistrictRatesDto;
}

/** Query of `GET /admin/shipping/rates`. */
export class AdminShippingRateListQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_NUMBER, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  pageNumber: number = 1;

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
  pageSize: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ID, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  shippingMethodId?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ID, example: 14 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  districtId?: number;
}
