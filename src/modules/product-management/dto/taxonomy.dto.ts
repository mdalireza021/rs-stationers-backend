import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import type { CatalogStatus } from '../../../database/schema/product-catalog.js';
import {
  ImageUrlFieldDto,
  NamedDto,
  SIMPLE_STATUSES,
  SortedPageQueryDto,
} from './common.dto.js';

export const TAXONOMY_SORTS = ['displayOrder', 'name', 'createdAt'] as const;
export type TaxonomySort = (typeof TAXONOMY_SORTS)[number];

export class BrandQueryDto extends SortedPageQueryDto {
  @ApiPropertyOptional({ enum: SIMPLE_STATUSES })
  @IsOptional()
  @IsIn(SIMPLE_STATUSES)
  status?: CatalogStatus;

  @ApiPropertyOptional({ enum: TAXONOMY_SORTS, default: 'displayOrder' })
  @IsOptional()
  @IsIn(TAXONOMY_SORTS)
  sortBy?: TaxonomySort;
}

export class CategoryQueryDto extends BrandQueryDto {
  @ApiPropertyOptional({
    description: 'Only direct children of this category; 0 for the top ones.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_ID)
  parentId?: number;
}

export class BrandFormDto extends ImageUrlFieldDto {
  @ApiPropertyOptional({ enum: SIMPLE_STATUSES, default: 'ACTIVE' })
  @IsOptional()
  @IsIn(SIMPLE_STATUSES)
  status?: CatalogStatus;
}

export class CatalogCategoryFormDto extends BrandFormDto {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'The parent category; none for a top one.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  parentId?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showOnHomepage?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  includeInTopMenu?: boolean;
}

export class StatusFormDto {
  @ApiProperty({ enum: SIMPLE_STATUSES })
  @IsIn(SIMPLE_STATUSES)
  status: CatalogStatus;
}

export class BrandDto extends NamedDto {
  @ApiProperty()
  brandId: number;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;

  @ApiProperty({ enum: SIMPLE_STATUSES })
  status: CatalogStatus;
}

export class CategoryDto extends NamedDto {
  @ApiProperty()
  categoryId: number;

  @ApiProperty({ type: Number, nullable: true })
  parentId: number | null;

  @ApiProperty({ type: String, nullable: true })
  imageUrl: string | null;

  @ApiProperty({ enum: SIMPLE_STATUSES })
  status: CatalogStatus;

  @ApiProperty()
  showOnHomepage: boolean;

  @ApiProperty()
  includeInTopMenu: boolean;
}

export class BrandPageDto {
  @ApiProperty({ type: () => [BrandDto] })
  items: BrandDto[];

  @ApiProperty()
  totalCount: number;
}

export class CategoryPageDto {
  @ApiProperty({ type: () => [CategoryDto] })
  items: CategoryDto[];

  @ApiProperty()
  totalCount: number;
}

export class BrandResponseDto extends ApiSuccessResponseDto<BrandDto> {
  @ApiProperty({ type: () => BrandDto })
  data: BrandDto;
}

export class BrandPageResponseDto extends ApiSuccessResponseDto<BrandPageDto> {
  @ApiProperty({ type: () => BrandPageDto })
  data: BrandPageDto;
}

export class CategoryResponseDto extends ApiSuccessResponseDto<CategoryDto> {
  @ApiProperty({ type: () => CategoryDto })
  data: CategoryDto;
}

export class CategoryPageResponseDto extends ApiSuccessResponseDto<CategoryPageDto> {
  @ApiProperty({ type: () => CategoryPageDto })
  data: CategoryPageDto;
}
