import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../../common/dto/api-response.dto.js';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_NUMBER,
  MAX_PAGE_SIZE,
} from '../../../../common/paging.js';
import { AttributeControlType } from '../../schemas/attribute-control-type.js';
import {
  AMOUNT,
  MAX_AMOUNT,
  MAX_DESCRIPTION_LENGTH,
  MAX_DISPLAY_ORDER,
  MAX_NAME_LENGTH,
  MAX_STOCK,
  MAX_URL_LENGTH,
  URL,
} from './admin-common.dto.js';

const MAX_PICTURES = 50;
const MAX_SPECIFICATIONS = 100;
const MAX_ATTRIBUTES = 50;
const MAX_VALUES = 100;
const MAX_COMBINATIONS = 1000;
const MAX_IDS = 50;

export class ProductPictureFormDto {
  @ApiProperty({
    minimum: 1,
    example: 1,
    description:
      'Unique within the product; values and combinations refer to it.',
  })
  @IsInt()
  @Min(1)
  pictureId: number;

  @ApiProperty({ example: 'https://cdn.example.com/p/1001-white.jpg' })
  @IsUrl(URL)
  @MaxLength(MAX_URL_LENGTH)
  imageUrl: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Falls back to `imageUrl`.',
  })
  @IsOptional()
  @IsUrl(URL)
  @MaxLength(MAX_URL_LENGTH)
  thumbImageUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Falls back to `imageUrl`.',
  })
  @IsOptional()
  @IsUrl(URL)
  @MaxLength(MAX_URL_LENGTH)
  fullSizeImageUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'White' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  title?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  alternateText?: string | null;

  @ApiPropertyOptional({
    default: 0,
    description: 'The first is the main picture.',
  })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;
}

export class ProductSpecificationFormDto {
  @ApiProperty({ example: 'Material' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name: string;

  @ApiProperty({ example: 'Canvas' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  value: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;
}

export class ProductAttributeValueFormDto {
  @ApiProperty({
    minimum: 1,
    example: 12,
    description: 'Unique within the attribute.',
  })
  @IsInt()
  @Min(1)
  valueId: number;

  @ApiProperty({ example: 'L' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '#d32f2f',
    description: 'For `ColorSquares`.',
  })
  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'colorRgb must look like #a1b2c3' })
  colorRgb?: string | null;

  @ApiPropertyOptional({
    default: 0,
    example: 100,
    description:
      'Added to the price (and old price) when selected; may be negative.',
  })
  @IsOptional()
  @IsNumber(AMOUNT)
  @Min(-MAX_AMOUNT)
  @Max(MAX_AMOUNT)
  priceAdjustment?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPreSelected?: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'A `pictureId` of the product to show when selected.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  pictureId?: number | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;
}

export class ProductAttributeFormDto {
  @ApiProperty({
    minimum: 1,
    example: 1,
    description: 'Unique within the product.',
  })
  @IsInt()
  @Min(1)
  attributeId: number;

  @ApiProperty({ example: 'Size' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name: string;

  @ApiPropertyOptional({
    enum: AttributeControlType,
    default: AttributeControlType.DropdownList,
    description: 'Only `Checkboxes` allows several values.',
  })
  @IsOptional()
  @IsEnum(AttributeControlType)
  controlType?: AttributeControlType;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;

  @ApiProperty({ type: () => [ProductAttributeValueFormDto] })
  @IsArray()
  @ArrayMaxSize(MAX_VALUES)
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeValueFormDto)
  values: ProductAttributeValueFormDto[];
}

/** One value of a combination. */
export class CombinationAttributeFormDto {
  @ApiProperty({ minimum: 1, example: 1 })
  @IsInt()
  @Min(1)
  attributeId: number;

  @ApiProperty({ minimum: 1, example: 12 })
  @IsInt()
  @Min(1)
  valueId: number;
}

export class ProductCombinationFormDto {
  @ApiProperty({
    type: () => [CombinationAttributeFormDto],
    description: 'The values that make up this variant.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => CombinationAttributeFormDto)
  attributes: CombinationAttributeFormDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'SNK-RED-L',
    description: "Falls back to the product's SKU.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  sku?: string | null;

  @ApiPropertyOptional({
    minimum: 0,
    description:
      'Left out: a new combination has no stock, and one the product already had (the same values) keeps its stock.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  stockQuantity?: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Replaces the base price and the adjustments of the values the combinations cover; extras are still added.',
  })
  @IsOptional()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  overriddenPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  overriddenOldPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  pictureId?: number | null;
}

/**
 * Body of `POST /admin/products` and `PUT /admin/products/:productId`: the
 * whole product. A PUT replaces it: anything left out takes its default.
 */
export class ProductFormDto {
  @ApiProperty({
    maxLength: MAX_NAME_LENGTH,
    example: 'Classic Canvas Sneaker',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'classic-canvas-sneaker',
    description:
      'URL slug, unique across products, categories and brands, deleted ones included. When null or left out, a new product gets one made from the name (with `-2`, `-3`, ... added when another item uses it) and an edited one keeps its own. One given that another item uses is a 409.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  seName?: string | null;

  @ApiPropertyOptional({
    description:
      'Left out: a new product is published, an edited one keeps its setting.',
  })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_DESCRIPTION_LENGTH)
  shortDescription?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'HTML.' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_DESCRIPTION_LENGTH)
  fullDescription?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'SNK' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  sku?: string | null;

  @ApiProperty({
    minimum: 0,
    example: 1450,
    description: 'Base price, in Taka.',
  })
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  price: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 1800,
    description: 'The price before the discount, shown struck through.',
  })
  @IsOptional()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  oldPrice?: number | null;

  @ApiPropertyOptional({
    description:
      'Stock of a product without combinations. Left out: a new product has none, and an edited one keeps its stock, including what orders took while it was edited.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  stockQuantity?: number;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_STOCK)
  orderMinimumQuantity?: number;

  @ApiPropertyOptional({ default: 10000, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_STOCK)
  orderMaximumQuantity?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  disableBuyButton?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFreeShipping?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2-3 days' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  deliveryDate?: string | null;

  @ApiPropertyOptional({ type: [Number], default: [], example: [4] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_IDS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  categoryIds?: number[];

  @ApiPropertyOptional({ type: [Number], default: [], example: [6] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_IDS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  manufacturerIds?: number[];

  @ApiPropertyOptional({ type: [String], default: [], example: ['school'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_IDS)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(MAX_NAME_LENGTH, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showOnHomepage?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  markAsNew?: boolean;

  @ApiPropertyOptional({
    default: 0,
    description: 'Position in lists, lowest first.',
  })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;

  @ApiPropertyOptional({ type: () => [ProductPictureFormDto], default: [] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PICTURES)
  @ValidateNested({ each: true })
  @Type(() => ProductPictureFormDto)
  pictures?: ProductPictureFormDto[];

  @ApiPropertyOptional({
    type: () => [ProductSpecificationFormDto],
    default: [],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SPECIFICATIONS)
  @ValidateNested({ each: true })
  @Type(() => ProductSpecificationFormDto)
  specifications?: ProductSpecificationFormDto[];

  @ApiPropertyOptional({ type: () => [ProductAttributeFormDto], default: [] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeFormDto)
  attributes?: ProductAttributeFormDto[];

  @ApiPropertyOptional({
    type: () => [ProductCombinationFormDto],
    default: [],
    description:
      'Sellable variants. With combinations, stock is kept per combination and any other complete selection cannot be bought.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_COMBINATIONS)
  @ValidateNested({ each: true })
  @Type(() => ProductCombinationFormDto)
  combinations?: ProductCombinationFormDto[];
}

/** A combination as stored. */
export class AdminProductCombinationDto extends ProductCombinationFormDto {
  @ApiProperty({
    example: '1:12|2:21',
    description: 'The values as a key: `attributeId:valueId` pairs, sorted.',
  })
  attributesKey: string;
}

/** A product as stored, for the admin. Every property is always present. */
export class AdminProductDto {
  @ApiProperty({ example: 1001 })
  productId: number;

  @ApiProperty({ example: 'Classic Canvas Sneaker' })
  name: string;

  @ApiProperty({ example: 'classic-canvas-sneaker' })
  seName: string;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ type: String, nullable: true })
  shortDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  fullDescription: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'SNK' })
  sku: string | null;

  @ApiProperty({ example: 1450 })
  price: number;

  @ApiProperty({ type: Number, nullable: true, example: 1800 })
  oldPrice: number | null;

  @ApiProperty({ example: 0 })
  stockQuantity: number;

  @ApiProperty({ example: 1 })
  orderMinimumQuantity: number;

  @ApiProperty({ example: 10 })
  orderMaximumQuantity: number;

  @ApiProperty({ example: false })
  disableBuyButton: boolean;

  @ApiProperty({ example: true })
  isFreeShipping: boolean;

  @ApiProperty({ type: String, nullable: true, example: '2-3 days' })
  deliveryDate: string | null;

  @ApiProperty({ type: [Number], example: [2] })
  categoryIds: number[];

  @ApiProperty({ type: [Number], example: [5] })
  manufacturerIds: number[];

  @ApiProperty({ type: [String], example: ['casual'] })
  tags: string[];

  @ApiProperty({ example: true })
  showOnHomepage: boolean;

  @ApiProperty({ example: false })
  markAsNew: boolean;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({ type: () => [ProductPictureFormDto] })
  pictures: ProductPictureFormDto[];

  @ApiProperty({ type: () => [ProductSpecificationFormDto] })
  specifications: ProductSpecificationFormDto[];

  @ApiProperty({ type: () => [ProductAttributeFormDto] })
  attributes: ProductAttributeFormDto[];

  @ApiProperty({ type: () => [AdminProductCombinationDto] })
  combinations: AdminProductCombinationDto[];

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

export class AdminProductResponseDto extends ApiSuccessResponseDto<AdminProductDto> {
  @ApiProperty({ example: 'Product' })
  declare message: string;

  @ApiProperty({ type: () => AdminProductDto })
  data: AdminProductDto;
}

/** A product in the admin list. */
export class AdminProductSummaryDto {
  @ApiProperty({ example: 1001 })
  productId: number;

  @ApiProperty({ example: 'Classic Canvas Sneaker' })
  name: string;

  @ApiProperty({ example: 'classic-canvas-sneaker' })
  seName: string;

  @ApiProperty({ type: String, nullable: true, example: 'SNK' })
  sku: string | null;

  @ApiProperty({ example: 1450 })
  price: number;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({
    example: 35,
    description: "The product's stock, or the total over its combinations.",
  })
  stockQuantity: number;

  @ApiProperty({ example: true })
  hasCombinations: boolean;

  @ApiProperty({ type: [Number], example: [2] })
  categoryIds: number[];

  @ApiProperty({ type: [Number], example: [5] })
  manufacturerIds: number[];

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

export class AdminProductPageDto {
  @ApiProperty({ type: () => [AdminProductSummaryDto] })
  items: AdminProductSummaryDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminProductPageResponseDto extends ApiSuccessResponseDto<AdminProductPageDto> {
  @ApiProperty({ example: 'Products' })
  declare message: string;

  @ApiProperty({ type: () => AdminProductPageDto })
  data: AdminProductPageDto;
}

/** Query of `GET /admin/products`. */
export class AdminProductListQueryDto {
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

  @ApiPropertyOptional({
    example: 'sneaker',
    description: 'Part of the name, SKU or seName, ignoring case.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  q?: string;

  @ApiPropertyOptional({ minimum: 1, example: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;

  @ApiPropertyOptional({ minimum: 1, example: 6 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  manufacturerId?: number;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  published?: 'true' | 'false';
}

/** Body of `PUT /admin/products/:productId/published`. */
export class ProductPublishedFormDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  published: boolean;
}

/** Body of `PUT /admin/products/:productId/stock`. */
export class ProductStockFormDto {
  @ApiProperty({ minimum: 0, example: 12 })
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  stockQuantity: number;

  @ApiPropertyOptional({
    type: () => [CombinationAttributeFormDto],
    nullable: true,
    description:
      "The combination's values, for a product with combinations; null or left out for one without.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => CombinationAttributeFormDto)
  attributes?: CombinationAttributeFormDto[] | null;
}
