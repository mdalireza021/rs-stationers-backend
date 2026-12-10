import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import type {
  CatalogProductStatus,
  CatalogProductType,
} from '../../../database/schema/product-catalog.js';
import { PriceFormDto } from '../../variant-pricing/dto/price.dto.js';
import { VariantImageDto } from '../../variants/dto/variant-image.dto.js';
import { VariantDetailsDto } from '../../variants/dto/variant.dto.js';
import { NamedDto, NamedFormDto, SortedPageQueryDto } from './common.dto.js';

export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export const PRODUCT_TYPES = ['SIMPLE', 'VARIABLE'] as const;
export const PRODUCT_SORTS = [
  'createdAt',
  'updatedAt',
  'name',
  'displayOrder',
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

const idFilter = () => Type(() => Number);

export class ProductQueryDto extends SortedPageQueryDto {
  @ApiPropertyOptional({
    description: 'Part of the product name, or of a variant SKU or barcode.',
  })
  declare search?: string;

  @ApiPropertyOptional({ enum: PRODUCT_STATUSES })
  @IsOptional()
  @IsIn(PRODUCT_STATUSES)
  status?: CatalogProductStatus;

  @ApiPropertyOptional({ enum: PRODUCT_TYPES })
  @IsOptional()
  @IsIn(PRODUCT_TYPES)
  productType?: CatalogProductType;

  @ApiPropertyOptional()
  @IsOptional()
  @idFilter()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  brandId?: number;

  @ApiPropertyOptional({ description: 'Subcategories included.' })
  @IsOptional()
  @idFilter()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  categoryId?: number;

  @ApiPropertyOptional({ enum: PRODUCT_SORTS, default: 'createdAt' })
  @IsOptional()
  @IsIn(PRODUCT_SORTS)
  sortBy?: ProductSort;
}

/** The one variant of a new `SIMPLE` product. */
export class DefaultVariantDto extends VariantDetailsDto {
  @ApiPropertyOptional({ type: () => PriceFormDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PriceFormDto)
  price?: PriceFormDto;
}

/** Body of `PUT /admin/catalog/products/:productId`; replaces the product. */
export class CatalogProductFormDto extends NamedFormDto {
  @ApiPropertyOptional({ enum: PRODUCT_TYPES, default: 'SIMPLE' })
  @IsOptional()
  @IsIn(PRODUCT_TYPES)
  productType?: CatalogProductType;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  brandId?: number | null;

  @ApiPropertyOptional({
    type: [Number],
    description: 'The first one is the primary category.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsInt({ each: true })
  categoryIds?: number[];

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  shortDescription?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFreeShipping?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deliveryEstimate?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showOnHomepage?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  markAsNew?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((tag: unknown) =>
          typeof tag === 'string' ? tag.trim() : tag,
        )
      : value,
  )
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(50, { each: true })
  tags?: string[];
}

/** Body of `POST /admin/catalog/products`. New products are drafts. */
export class ProductCreateDto extends CatalogProductFormDto {
  @ApiPropertyOptional({
    type: () => DefaultVariantDto,
    description: 'Required for `SIMPLE`, not allowed for `VARIABLE`.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => DefaultVariantDto)
  variant?: DefaultVariantDto;
}

export class ProductStatusFormDto {
  @ApiProperty({ enum: PRODUCT_STATUSES })
  @IsIn(PRODUCT_STATUSES)
  status: CatalogProductStatus;
}

export class ProductBrandDto {
  @ApiProperty()
  brandId: number;

  @ApiProperty()
  name: string;
}

export class ProductCategoryDto {
  @ApiProperty()
  categoryId: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  isPrimary: boolean;
}

export class ProductListItemDto {
  @ApiProperty()
  productId: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ enum: PRODUCT_STATUSES })
  status: CatalogProductStatus;

  @ApiProperty({ enum: PRODUCT_TYPES })
  productType: CatalogProductType;

  @ApiProperty({ type: () => ProductBrandDto, nullable: true })
  brand: ProductBrandDto | null;

  @ApiProperty({ type: () => ProductCategoryDto, nullable: true })
  primaryCategory: ProductCategoryDto | null;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;

  @ApiProperty()
  variantCount: number;

  @ApiProperty({ type: String, nullable: true, example: '100.00' })
  minPrice: string | null;

  @ApiProperty({ type: String, nullable: true, example: '150.00' })
  maxPrice: string | null;

  @ApiProperty({ description: 'Available units of all variants.' })
  availableQty: number;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class ProductDto extends NamedDto {
  @ApiProperty()
  productId: number;

  @ApiProperty({ enum: PRODUCT_STATUSES })
  status: CatalogProductStatus;

  @ApiProperty({ enum: PRODUCT_TYPES })
  productType: CatalogProductType;

  @ApiProperty({ type: () => ProductBrandDto, nullable: true })
  brand: ProductBrandDto | null;

  @ApiProperty({ type: () => [ProductCategoryDto] })
  categories: ProductCategoryDto[];

  @ApiProperty({ type: String, nullable: true })
  shortDescription: string | null;

  @ApiProperty()
  isFreeShipping: boolean;

  @ApiProperty({ type: String, nullable: true })
  deliveryEstimate: string | null;

  @ApiProperty()
  showOnHomepage: boolean;

  @ApiProperty()
  markAsNew: boolean;

  @ApiProperty({ type: [String] })
  tags: string[];

  @ApiProperty({ type: () => [VariantImageDto] })
  images: VariantImageDto[];

  @ApiProperty({ type: String, nullable: true })
  publishedAt: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class ProductPageDto {
  @ApiProperty({ type: () => [ProductListItemDto] })
  items: ProductListItemDto[];

  @ApiProperty()
  totalCount: number;
}

export class ProductResponseDto extends ApiSuccessResponseDto<ProductDto> {
  @ApiProperty({ type: () => ProductDto })
  data: ProductDto;
}

export class ProductPageResponseDto extends ApiSuccessResponseDto<ProductPageDto> {
  @ApiProperty({ type: () => ProductPageDto })
  data: ProductPageDto;
}
