import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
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
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';

/** Largest charge accepted, in Taka. */
const MAX_CHARGE = 1_000_000;
const AMOUNT = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 };
const MAX_DISPLAY_ORDER = 1_000_000;
/** Most districts one request assigns; Bangladesh has 64. */
const MAX_BULK_DISTRICTS = 500;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const CHARGE_DOCS = {
  minimum: 0,
  maximum: MAX_CHARGE,
  example: 80,
  description: 'In Taka, at most 2 decimals; 0 delivers free.',
};

/** Body of `PUT /admin/shipping/methods/:shippingMethodId`. */
export class ShippingMethodFormDto {
  @ApiProperty({ example: 'Inside Dhaka', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '1 to 2 days',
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
    description: 'Districts of an inactive method cannot check out.',
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/** Body of `POST /admin/shipping/methods`. */
export class ShippingMethodCreateDto extends ShippingMethodFormDto {
  @ApiProperty(CHARGE_DOCS)
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_CHARGE)
  charge: number;
}

/** Body of `PATCH /admin/shipping/methods/:shippingMethodId/status`. */
export class ShippingStatusFormDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  active: boolean;
}

/** Body of `PUT /admin/shipping/methods/:shippingMethodId/charge`. */
export class ShippingChargeFormDto {
  @ApiProperty(CHARGE_DOCS)
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_CHARGE)
  charge: number;

  @ApiPropertyOptional({
    example: 1,
    description:
      'The `priceVersion` the screen showed. If the charge changed since, nothing is saved (409).',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  expectedPriceVersion?: number;
}

/** Body of `PUT /admin/shipping/methods/:shippingMethodId/districts`. */
export class AssignDistrictsFormDto {
  @ApiProperty({
    type: [Number],
    example: [14, 19],
    minItems: 1,
    maxItems: MAX_BULK_DISTRICTS,
    uniqueItems: true,
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_BULK_DISTRICTS)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  districtIds: number[];
}

/** Query of `GET /admin/shipping/methods`. */
export class AdminShippingMethodListQueryDto {
  @ApiPropertyOptional({ enum: ['true', 'false'], default: 'false' })
  @IsOptional()
  @IsIn(['true', 'false'])
  includeArchived?: 'true' | 'false';
}

/** Query of `GET /admin/shipping/districts`. */
export class AdminShippingDistrictListQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ID, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  shippingMethodId?: number;

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description: '`true` lists only districts without a method.',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  unmapped?: 'true' | 'false';
}

export class AdminShippingMethodDto {
  @ApiProperty({ example: 1 })
  shippingMethodId: number;

  @ApiProperty({ example: 'Inside Dhaka' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: '1 to 2 days' })
  description: string | null;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({ example: true })
  active: boolean;

  @ApiProperty({ example: 80 })
  charge: number;

  @ApiProperty({ example: 1 })
  priceVersion: number;

  @ApiProperty({ example: 1 })
  districtCount: number;

  @ApiProperty({ example: false })
  archived: boolean;

  @ApiProperty({ type: Date, nullable: true })
  archivedAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;
}

export class AdminShippingMethodDetailsDto extends AdminShippingMethodDto {
  @ApiProperty({ type: [Number], example: [14] })
  districtIds: number[];
}

export class AdminShippingPriceDto {
  @ApiProperty({ example: 2 })
  priceVersion: number;

  @ApiProperty({ type: Number, nullable: true, example: 80 })
  previousCharge: number | null;

  @ApiProperty({ example: 90 })
  charge: number;

  @ApiProperty({ type: Number, nullable: true, example: 1 })
  changedByCustomerId: number | null;

  @ApiProperty({ type: Date })
  createdAt: Date;
}

export class AdminShippingDistrictDto {
  @ApiProperty({ example: 14 })
  districtId: number;

  @ApiProperty({ example: 'Dhaka' })
  name: string;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ type: Number, nullable: true, example: 1 })
  shippingMethodId: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Inside Dhaka' })
  shippingMethodName: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 80 })
  charge: number | null;
}

export class AdminShippingMethodResponseDto extends ApiSuccessResponseDto<AdminShippingMethodDetailsDto> {
  @ApiProperty({ example: 'Shipping method' })
  declare message: string;

  @ApiProperty({ type: () => AdminShippingMethodDetailsDto })
  data: AdminShippingMethodDetailsDto;
}

export class AdminShippingMethodListResponseDto extends ApiSuccessResponseDto<
  AdminShippingMethodDto[]
> {
  @ApiProperty({ example: 'Shipping methods' })
  declare message: string;

  @ApiProperty({ type: () => [AdminShippingMethodDto] })
  data: AdminShippingMethodDto[];
}

export class AdminShippingPriceListResponseDto extends ApiSuccessResponseDto<
  AdminShippingPriceDto[]
> {
  @ApiProperty({ example: 'Price history' })
  declare message: string;

  @ApiProperty({ type: () => [AdminShippingPriceDto] })
  data: AdminShippingPriceDto[];
}

export class AdminShippingDistrictListResponseDto extends ApiSuccessResponseDto<
  AdminShippingDistrictDto[]
> {
  @ApiProperty({ example: 'Districts' })
  declare message: string;

  @ApiProperty({ type: () => [AdminShippingDistrictDto] })
  data: AdminShippingDistrictDto[];
}
