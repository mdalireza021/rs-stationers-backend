import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import type { CatalogStatus } from '../../../database/schema/product-catalog.js';
import { MAX_AXES, MAX_SKU_LENGTH } from '../combinations.js';

export const STATUSES = ['ACTIVE', 'INACTIVE'] as const;
const MAX_ORDER_QUANTITY = 1_000_000;
const MAX_MEASURE = 1_000_000;
const MAX_POSITION = 1_000_000;

export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const measure = (description: string) =>
  ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: MAX_MEASURE,
    description,
  });

/** Everything about a variant but its combination. */
export class VariantDetailsDto {
  @ApiProperty({
    example: 'TSHIRT-BLACK-M',
    maxLength: MAX_SKU_LENGTH,
    description: 'Unique ignoring case, also against deleted variants.',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SKU_LENGTH)
  sku: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '8801234567890',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^$|^[A-Za-z0-9-]{4,64}$/, {
    message: 'barcode must be 4 to 64 letters, digits or -',
  })
  barcode?: string | null;

  @ApiPropertyOptional({ enum: STATUSES, default: 'ACTIVE' })
  @IsOptional()
  @IsIn(STATUSES)
  status?: CatalogStatus;

  @measure('In grams.')
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_MEASURE)
  weightGrams?: number | null;

  @measure('In millimetres.')
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_MEASURE)
  lengthMm?: number | null;

  @measure('In millimetres.')
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_MEASURE)
  widthMm?: number | null;

  @measure('In millimetres.')
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_MEASURE)
  heightMm?: number | null;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ORDER_QUANTITY)
  orderMinimumQuantity?: number;

  @ApiPropertyOptional({ default: 10_000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ORDER_QUANTITY)
  orderMaximumQuantity?: number;
}

/** Body of `POST /admin/catalog/products/:productId/variants`. */
export class VariantCreateDto extends VariantDetailsDto {
  @ApiPropertyOptional({
    type: [Number],
    example: [1, 4],
    description: 'One option of each axis; none for a SIMPLE product.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_AXES)
  @IsInt({ each: true })
  optionIds?: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_POSITION)
  position?: number;

  @ApiPropertyOptional({
    description: 'True makes this the default variant instead of the old one.',
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

/** Body of `PUT .../variants/:variantId`. */
export class VariantUpdateDto extends VariantCreateDto {}

export class VariantStatusFormDto {
  @ApiProperty({ enum: STATUSES })
  @IsIn(STATUSES)
  status: CatalogStatus;
}

export class VariantAxisFormDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  attributeId: number;

  @ApiPropertyOptional({
    example: 4,
    description: 'Needed to add an axis while variants exist: what they get.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  existingVariantsOptionId?: number;
}

/** Body of `PUT .../variant-axes`. */
export class VariantAxesFormDto {
  @ApiProperty({
    type: () => [VariantAxisFormDto],
    description: 'In display order.',
  })
  @IsArray()
  @ArrayMaxSize(MAX_AXES)
  @ValidateNested({ each: true })
  @Type(() => VariantAxisFormDto)
  axes: VariantAxisFormDto[];
}

export class VariantAxisDto {
  @ApiProperty({ example: 1 })
  attributeId: number;

  @ApiProperty({ example: 'color' })
  key: string;

  @ApiProperty({ example: 'Color' })
  name: string;

  @ApiProperty({ example: 0 })
  position: number;
}

export class VariantValueDto {
  @ApiProperty({ example: 1 })
  attributeId: number;

  @ApiProperty({ example: 'Color' })
  attributeName: string;

  @ApiProperty({ example: 4 })
  optionId: number;

  @ApiProperty({ example: 'Black' })
  value: string;

  @ApiProperty({ type: String, nullable: true, example: '#000000' })
  swatchHex: string | null;
}

export class VariantDto {
  @ApiProperty({ example: 12 })
  variantId: number;

  @ApiProperty({ example: 3 })
  productId: number;

  @ApiProperty({ example: 'TSHIRT-BLACK-M' })
  sku: string;

  @ApiProperty({ type: String, nullable: true })
  barcode: string | null;

  @ApiProperty({ enum: STATUSES })
  status: CatalogStatus;

  @ApiProperty()
  isDefault: boolean;

  @ApiProperty({ example: 0 })
  position: number;

  @ApiProperty()
  combinationKey: string;

  @ApiProperty({ type: Number, nullable: true })
  weightGrams: number | null;

  @ApiProperty({ type: Number, nullable: true })
  lengthMm: number | null;

  @ApiProperty({ type: Number, nullable: true })
  widthMm: number | null;

  @ApiProperty({ type: Number, nullable: true })
  heightMm: number | null;

  @ApiProperty({ example: 1 })
  orderMinimumQuantity: number;

  @ApiProperty({ example: 10_000 })
  orderMaximumQuantity: number;

  @ApiProperty({ type: () => [VariantValueDto] })
  values: VariantValueDto[];
}

export class VariantResponseDto extends ApiSuccessResponseDto<VariantDto> {
  @ApiProperty({ type: () => VariantDto })
  data: VariantDto;
}

export class VariantListResponseDto extends ApiSuccessResponseDto<
  VariantDto[]
> {
  @ApiProperty({ type: () => [VariantDto] })
  data: VariantDto[];
}

export class VariantAxisListResponseDto extends ApiSuccessResponseDto<
  VariantAxisDto[]
> {
  @ApiProperty({ type: () => [VariantAxisDto] })
  data: VariantAxisDto[];
}
