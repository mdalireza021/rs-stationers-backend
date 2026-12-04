import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_NUMBER,
  MAX_PAGE_SIZE,
} from '../../../common/paging.js';
import { ProductSorting } from '../catalog-query.js';

/** Most brands or specification values one request may filter by. */
const MAX_FILTER_VALUES = 50;
const MAX_PRICE = 10_000_000;
const SORT_VALUES = Object.values(ProductSorting).filter(
  (value): value is ProductSorting => typeof value === 'number',
);

/** A query parameter given once or repeated, as a list. */
const toArray = ({ value }: { value: unknown }): unknown[] =>
  Array.isArray(value) ? (value as unknown[]) : [value];

/** `5,6` or a repeated parameter to a list. */
const toList = ({ value }: { value: unknown }): unknown[] =>
  toArray({ value }).flatMap((item) =>
    typeof item === 'string' ? item.split(',') : [item],
  );

/** Query of the product lists: paging, sorting and filters. */
export class CatalogProductsQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_NUMBER,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  PageNumber: number = 1;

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
  PageSize: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({
    enum: SORT_VALUES,
    default: ProductSorting.Position,
    description:
      "nopCommerce's sort codes: 0 the store's order (relevance for a search), 5 name A-Z, 6 name Z-A, 10 price low to high, 11 price high to low, 15 newest first.",
  })
  @IsOptional()
  @Type(() => Number)
  @IsIn(SORT_VALUES)
  OrderBy: ProductSorting = ProductSorting.Position;

  @ApiPropertyOptional({
    minimum: 0,
    example: 100,
    description: 'Lowest base price, in Taka.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_PRICE)
  PriceMin?: number;

  @ApiPropertyOptional({
    minimum: 0,
    example: 2000,
    description: 'Highest base price, in Taka.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_PRICE)
  PriceMax?: number;

  @ApiPropertyOptional({
    type: String,
    example: '5,6',
    description: 'Brand ids, comma-separated: products of any of them.',
  })
  @IsOptional()
  @Transform(({ value }) =>
    toList({ value }).map((item) =>
      typeof item === 'string' ? Number(item) : item,
    ),
  )
  @ArrayMaxSize(MAX_FILTER_VALUES)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ManufacturerIds?: number[];

  @ApiPropertyOptional({
    type: [String],
    example: ['Material:Canvas'],
    description:
      'Specification `Name:Value`, repeated for several. Values of one name widen the list; different names narrow it.',
  })
  @IsOptional()
  @Transform(toArray)
  @ArrayMaxSize(MAX_FILTER_VALUES)
  @IsString({ each: true })
  @Matches(/^[^:]+:.+$/, {
    each: true,
    message: 'each value in Spec must look like Name:Value',
  })
  Spec?: string[];
}

/** Query of `GET /catalog/search`. */
export class CatalogSearchQueryDto extends CatalogProductsQueryDto {
  @ApiProperty({
    minLength: 2,
    maxLength: 200,
    example: 'notebook',
    description: 'Words to look for in names, SKUs, tags and descriptions.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  q: string;
}
