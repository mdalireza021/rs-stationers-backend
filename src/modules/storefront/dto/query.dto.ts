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
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_NUMBER,
  MAX_PAGE_SIZE,
} from '../../../common/paging.js';
import { MONEY_PATTERN } from '../../variant-pricing/money.js';

export const SORTS = [
  'position',
  'relevance',
  'newest',
  'priceAsc',
  'priceDesc',
  'popularity',
] as const;

/** `key:value,value`. */
export const ATTRIBUTE_PATTERN = /^[a-z][a-z0-9_]*:[^:,]+(,[^:,]+)*$/;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const list = ({ value }: { value: unknown }): unknown =>
  value === undefined || Array.isArray(value) ? value : [value];

const flag = ({ value }: { value: unknown }): unknown =>
  value === 'true' ? true : value === 'false' ? false : value;

export class StorefrontPageQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  PageNumber: number = 1;

  @ApiPropertyOptional({ default: DEFAULT_PAGE_SIZE, maximum: MAX_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  PageSize: number = DEFAULT_PAGE_SIZE;
}

/** What narrows a product list, besides the category in the path. */
export class StorefrontProductFilterQueryDto extends StorefrontPageQueryDto {
  @ApiPropertyOptional({
    description: 'Words from the start of the name or tags, or an SKU.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  Search?: string;

  @ApiPropertyOptional({
    type: String,
    example: '1,3',
    description: 'Brand ids, comma separated or repeated.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === undefined
      ? undefined
      : (Array.isArray(value) ? value : [value])
          .flatMap((v: unknown) => String(v).split(','))
          .map(Number),
  )
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  BrandIds?: number[];

  @ApiPropertyOptional({ example: '100' })
  @IsOptional()
  @Matches(MONEY_PATTERN)
  PriceMin?: string;

  @ApiPropertyOptional({ example: '500.50' })
  @IsOptional()
  @Matches(MONEY_PATTERN)
  PriceMax?: string;

  @ApiPropertyOptional({ description: 'Only what can be sent now.' })
  @IsOptional()
  @Transform(flag)
  @IsBoolean()
  InStock?: boolean;

  @ApiPropertyOptional({
    type: [String],
    example: ['colour:4,5'],
    description: '`key:value,value`, one per attribute, repeatable.',
  })
  @IsOptional()
  @Transform(list)
  @IsArray()
  @ArrayMaxSize(20)
  @Matches(ATTRIBUTE_PATTERN, { each: true })
  @MaxLength(200, { each: true })
  Attributes?: string[];

  @ApiPropertyOptional({
    enum: SORTS,
    description: 'Default: `relevance` with `Search`, else `position`.',
  })
  @IsOptional()
  @IsIn(SORTS)
  SortBy?: (typeof SORTS)[number];
}

export class StorefrontProductListQueryDto extends StorefrontProductFilterQueryDto {
  @ApiPropertyOptional({ description: 'Subcategories included.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  CategoryId?: number;
}

export class StorefrontFacetQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  CategoryId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  Search?: string;
}

export class StorefrontProductDetailsQueryDto {
  @ApiPropertyOptional({ description: 'The variant to preselect.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  VariantId?: number;
}

export class StorefrontVariantCheckItemDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  VariantId: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  Quantity: number;
}

export class StorefrontVariantCheckDataDto {
  @ApiProperty({ type: () => [StorefrontVariantCheckItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @ArrayUnique((item: StorefrontVariantCheckItemDto) => item?.VariantId)
  @ValidateNested({ each: true })
  @Type(() => StorefrontVariantCheckItemDto)
  Items: StorefrontVariantCheckItemDto[];
}

export class StorefrontVariantCheckRequestDto {
  @ApiProperty({ type: () => StorefrontVariantCheckDataDto })
  @IsObject()
  @ValidateNested()
  @Type(() => StorefrontVariantCheckDataDto)
  Data: StorefrontVariantCheckDataDto;
}
