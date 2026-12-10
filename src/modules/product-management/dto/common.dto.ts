import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { MAX_SLUG_LENGTH } from '../slug.js';

export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];
export const SIMPLE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export const HTTPS = { protocols: ['https'], require_protocol: true };

export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Paging, a name search and the direction of the sort. */
export class SortedPageQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: SORT_ORDERS })
  @IsOptional()
  @IsIn(SORT_ORDERS)
  sortOrder?: SortOrder;
}

/** What brands, categories and products all have. */
export class NamedFormDto {
  @ApiProperty({ maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({
    description: 'Made from the name if left out when creating.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(MAX_SLUG_LENGTH)
  slug?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'HTML; unsafe markup is removed.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50_000)
  description?: string | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  displayOrder?: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  metaTitle?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  metaDescription?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  metaKeywords?: string | null;
}

export class ImageUrlFieldDto extends NamedFormDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '`https`, from the picture upload.',
  })
  @IsOptional()
  @IsUrl(HTTPS)
  @MaxLength(2000)
  imageUrl?: string | null;
}

export class NamedDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty()
  displayOrder: number;

  @ApiProperty({ type: String, nullable: true })
  metaTitle: string | null;

  @ApiProperty({ type: String, nullable: true })
  metaDescription: string | null;

  @ApiProperty({ type: String, nullable: true })
  metaKeywords: string | null;
}
