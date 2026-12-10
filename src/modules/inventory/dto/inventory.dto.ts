import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import type { InventoryMovementType } from '../../../database/schema/product-catalog.js';
import { MAX_COMBINATIONS } from '../../variants/combinations.js';
import { STOCK_STATUSES, type StockStatus } from '../stock-status.js';

export const ADJUSTMENT_TYPES = [
  'RECEIPT',
  'RETURN',
  'ADJUSTMENT',
  'COUNT',
] as const;
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];
const MAX_QTY = 1_000_000;

export const INVENTORY_SORTS = ['sku', 'productName', 'availableQty'] as const;
export type InventorySort = (typeof INVENTORY_SORTS)[number];

export class StockFilterQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ description: 'Part of a SKU.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  brandId?: number;

  @ApiPropertyOptional({ description: 'Subcategories included.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  categoryId?: number;
}

export class InventoryQueryDto extends StockFilterQueryDto {
  @ApiPropertyOptional({ enum: STOCK_STATUSES })
  @IsOptional()
  @IsIn(STOCK_STATUSES)
  status?: StockStatus;

  @ApiPropertyOptional({ enum: INVENTORY_SORTS, default: 'sku' })
  @IsOptional()
  @IsIn(INVENTORY_SORTS)
  sortBy?: InventorySort;

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class AdjustmentDto {
  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  variantId: number;

  @ApiProperty({
    enum: ADJUSTMENT_TYPES,
    description:
      'RECEIPT and RETURN add; ADJUSTMENT adds or takes; COUNT sets what is on hand.',
  })
  @IsIn(ADJUSTMENT_TYPES)
  type: AdjustmentType;

  @ApiProperty({ example: 25 })
  @IsInt()
  @Min(-MAX_QTY)
  @Max(MAX_QTY)
  quantity: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

/** Body of `POST /admin/catalog/inventory/adjustments`. */
export class AdjustmentsFormDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Send the same one again and nothing is added twice.',
  })
  @IsOptional()
  @IsUUID()
  requestId?: string;

  @ApiProperty({ type: () => [AdjustmentDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_COMBINATIONS)
  @ValidateNested({ each: true })
  @Type(() => AdjustmentDto)
  items: AdjustmentDto[];
}

/** Body of `PUT .../inventory/:variantId/settings`; replaces them all. */
export class StockSettingsFormDto {
  @ApiPropertyOptional({ default: 0, description: 'Units never sold.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_QTY)
  safetyStockQty?: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_QTY)
  lowStockThreshold?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowBackorder?: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'How far below zero; no limit if left out.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_QTY)
  backorderLimit?: number | null;
}

export class StockDto {
  @ApiProperty()
  variantId: number;

  @ApiProperty()
  sku: string;

  @ApiProperty()
  productId: number;

  @ApiProperty()
  productName: string;

  @ApiProperty()
  onHandQty: number;

  @ApiProperty()
  reservedQty: number;

  @ApiProperty()
  safetyStockQty: number;

  @ApiProperty({ description: 'On hand − reserved − safety stock.' })
  availableQty: number;

  @ApiProperty({ type: Number, nullable: true })
  lowStockThreshold: number | null;

  @ApiProperty()
  allowBackorder: boolean;

  @ApiProperty({ type: Number, nullable: true })
  backorderLimit: number | null;

  @ApiProperty({ enum: STOCK_STATUSES })
  status: StockStatus;
}

export class InventoryPageDto {
  @ApiProperty({ type: () => [StockDto] })
  items: StockDto[];

  @ApiProperty()
  totalCount: number;
}

export class MovementDto {
  @ApiProperty()
  type: InventoryMovementType;

  @ApiProperty()
  onHandDelta: number;

  @ApiProperty()
  reservedDelta: number;

  @ApiProperty()
  safetyStockDelta: number;

  @ApiProperty()
  onHandAfter: number;

  @ApiProperty()
  reservedAfter: number;

  @ApiProperty()
  safetyStockAfter: number;

  @ApiProperty({ type: Number, nullable: true })
  reservationId: number | null;

  @ApiProperty({ type: Number, nullable: true })
  orderId: number | null;

  @ApiProperty({ type: Number, nullable: true })
  actorCustomerId: number | null;

  @ApiProperty({ type: String, nullable: true })
  note: string | null;

  @ApiProperty()
  createdAt: string;
}

export class MovementPageDto {
  @ApiProperty({ type: () => [MovementDto] })
  items: MovementDto[];

  @ApiProperty()
  totalCount: number;
}

export class StockResponseDto extends ApiSuccessResponseDto<StockDto> {
  @ApiProperty({ type: () => StockDto })
  data: StockDto;
}

export class StockListResponseDto extends ApiSuccessResponseDto<StockDto[]> {
  @ApiProperty({ type: () => [StockDto] })
  data: StockDto[];
}

export class InventoryPageResponseDto extends ApiSuccessResponseDto<InventoryPageDto> {
  @ApiProperty({ type: () => InventoryPageDto })
  data: InventoryPageDto;
}

export class MovementPageResponseDto extends ApiSuccessResponseDto<MovementPageDto> {
  @ApiProperty({ type: () => MovementPageDto })
  data: MovementPageDto;
}
