import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { ProductListItemDto } from '../../product-management/dto/product.dto.js';
import {
  MAX_PRODUCTS_PER_ZONE,
  MAX_SYSTEM_NAME_LENGTH,
  MAX_ZONES,
  SYSTEM_NAME_PATTERN,
} from '../widget-zone.constants.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** `?isActive=true|false` arrives as text. */
const toBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' ? true : value === 'false' ? false : value;

export const ZONE_SORTS = ['displayOrder', 'name', 'createdAt'] as const;
export type ZoneSort = (typeof ZONE_SORTS)[number];

const SYSTEM_NAME_RULE =
  'Lower-case letters and digits, with single hyphens between them. Unique. Made from the name when left out.';

/** Properties a zone is created with or changed to. */
class ZoneFieldsDto {
  @ApiPropertyOptional({
    example: 'featured-products',
    description: SYSTEM_NAME_RULE,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_SYSTEM_NAME_LENGTH)
  @Matches(SYSTEM_NAME_PATTERN, {
    message: 'systemName must be lower-case words joined by single hyphens',
  })
  systemName?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Hand-picked by the shop owner.',
    maxLength: 1000,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 1_000_000,
    default: 0,
    description: 'Lowest first.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  displayOrder?: number;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-12-20T00:00:00+06:00',
    description: 'Shown to customers from then. Null: from when active.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startsAt?: Date | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-12-31T00:00:00+06:00',
    description:
      'Shown to customers until then. Null: until switched off. After `startsAt`.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date | null;
}

export class CreateWidgetZoneDto extends ZoneFieldsDto {
  @ApiProperty({ example: 'Featured products', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Send only what changes. */
export class UpdateWidgetZoneDto extends ZoneFieldsDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;
}

export class WidgetZoneStatusDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isActive: boolean;
}

export class WidgetZoneListQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or the system name.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: ZONE_SORTS, default: 'displayOrder' })
  @IsOptional()
  @IsIn(ZONE_SORTS)
  sortBy?: ZoneSort;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

/** The ids are the products' public `productId`s. */
const productIdsField = (min: number) => {
  const decorators = [
    ApiProperty({
      type: [Number],
      example: [1001, 1002],
      description: `${min === 0 ? 'Up to' : 'From 1 to'} ${MAX_PRODUCTS_PER_ZONE} \`productId\`s, none twice.`,
    }),
    IsArray(),
    ArrayMinSize(min),
    ArrayMaxSize(MAX_PRODUCTS_PER_ZONE),
    ArrayUnique(),
    IsInt({ each: true }),
    Min(1, { each: true }),
    Max(MAX_ID, { each: true }),
  ];
  return (target: object, key: string) =>
    decorators.forEach((decorator) => decorator(target, key));
};

/** Products to add or remove. */
export class ProductIdsDto {
  @productIdsField(1)
  productIds: number[];
}

/** The complete list of a zone, or its complete order. */
export class ReplaceProductsDto {
  @productIdsField(0)
  productIds: number[];
}

export class MoveProductDto {
  @ApiProperty({
    minimum: 0,
    example: 0,
    description:
      'Where the product goes, counting from 0. Past the end puts it last.',
  })
  @IsInt()
  @Min(0)
  @Max(MAX_PRODUCTS_PER_ZONE)
  position: number;
}

export class ZoneOrderDto {
  @ApiProperty({
    type: [Number],
    example: [3, 1, 2],
    description: `Every zone's \`zoneId\` (at most ${MAX_ZONES}), none twice, in the new order.`,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ZONES)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  zoneIds: number[];
}

// Responses.

export class WidgetZoneDto {
  @ApiProperty({ example: 1 })
  zoneId: number;

  @ApiProperty({ example: 'Featured products' })
  name: string;

  @ApiProperty({ example: 'featured-products' })
  systemName: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({
    description:
      'Active and inside its `startsAt`/`endsAt` window now: what customers see.',
  })
  isLive: boolean;

  @ApiProperty()
  displayOrder: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startsAt: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endsAt: string | null;

  @ApiProperty({
    description: 'Products in the zone, deleted ones not counted.',
  })
  productCount: number;

  @ApiProperty({
    description:
      'Of those, how many are not `ACTIVE` and so hidden from customers.',
  })
  unavailableCount: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: string;
}

/** A product in a zone, as the product list shows it, with its place. */
export class WidgetZoneProductDto extends ProductListItemDto {
  @ApiProperty({ description: 'Place in the zone, from 0.' })
  position: number;

  @ApiProperty({
    description: 'Whether customers can see it (its status is `ACTIVE`).',
  })
  isAvailable: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  assignedAt: string;
}

/** A product found while choosing what to assign. */
export class WidgetZoneCandidateDto extends ProductListItemDto {
  @ApiProperty({ description: 'Whether the zone already holds it.' })
  assigned: boolean;
}

class PageMetaDto {
  @ApiProperty() pageNumber: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalCount: number;
  @ApiProperty() totalPages: number;
}

export class WidgetZonePageDto extends PageMetaDto {
  @ApiProperty({ type: () => [WidgetZoneDto] })
  items: WidgetZoneDto[];
}

export class WidgetZoneProductPageDto extends PageMetaDto {
  @ApiProperty({ type: () => [WidgetZoneProductDto] })
  items: WidgetZoneProductDto[];
}

export class WidgetZoneCandidatePageDto extends PageMetaDto {
  @ApiProperty({ type: () => [WidgetZoneCandidateDto] })
  items: WidgetZoneCandidateDto[];
}

/** A zone with all of its products, after a change to them. */
export class WidgetZoneContentDto {
  @ApiProperty({ type: () => WidgetZoneDto })
  zone: WidgetZoneDto;

  @ApiProperty({ type: () => [WidgetZoneProductDto] })
  products: WidgetZoneProductDto[];
}

export class WidgetZoneResponseDto extends ApiSuccessResponseDto<WidgetZoneDto> {
  @ApiProperty({ type: () => WidgetZoneDto }) data: WidgetZoneDto;
}

export class WidgetZoneListResponseDto extends ApiSuccessResponseDto<
  WidgetZoneDto[]
> {
  @ApiProperty({ type: () => [WidgetZoneDto] }) data: WidgetZoneDto[];
}

export class WidgetZonePageResponseDto extends ApiSuccessResponseDto<WidgetZonePageDto> {
  @ApiProperty({ type: () => WidgetZonePageDto }) data: WidgetZonePageDto;
}

export class WidgetZoneProductPageResponseDto extends ApiSuccessResponseDto<WidgetZoneProductPageDto> {
  @ApiProperty({ type: () => WidgetZoneProductPageDto })
  data: WidgetZoneProductPageDto;
}

export class WidgetZoneCandidatePageResponseDto extends ApiSuccessResponseDto<WidgetZoneCandidatePageDto> {
  @ApiProperty({ type: () => WidgetZoneCandidatePageDto })
  data: WidgetZoneCandidatePageDto;
}

export class WidgetZoneContentResponseDto extends ApiSuccessResponseDto<WidgetZoneContentDto> {
  @ApiProperty({ type: () => WidgetZoneContentDto })
  data: WidgetZoneContentDto;
}
