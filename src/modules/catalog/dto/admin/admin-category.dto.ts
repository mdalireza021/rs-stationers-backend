import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../../common/dto/api-response.dto.js';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_DISPLAY_ORDER,
  MAX_NAME_LENGTH,
  MAX_URL_LENGTH,
  URL,
} from './admin-common.dto.js';

/**
 * Body of `POST /admin/categories` and `PUT /admin/categories/:categoryId`.
 * A PUT replaces the category: anything left out takes its default.
 */
export class CategoryFormDto {
  @ApiProperty({ maxLength: MAX_NAME_LENGTH, example: 'Notebooks' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: MAX_NAME_LENGTH,
    example: 'notebooks',
    description:
      'URL slug, unique across products, categories and brands, deleted ones included. Made from the name when null or left out, with `-2`, `-3`, ... added when another item uses it; otherwise lowercased, with anything but letters and digits turned into hyphens, and a 409 when another item uses it.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  seName?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '<p>Ruled and plain notebooks.</p>',
    description: 'HTML.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_DESCRIPTION_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1,
    example: 1,
    description: 'The parent category; null or left out for a top-level one.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  parentCategoryId?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'https://cdn.example.com/c/notebooks.png',
  })
  @IsOptional()
  @IsUrl(URL)
  @MaxLength(MAX_URL_LENGTH)
  pictureUrl?: string | null;

  @ApiPropertyOptional({
    default: true,
    description: 'An unpublished category hides its subcategories too.',
  })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({
    default: 0,
    description: 'Lowest first among siblings.',
  })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  showOnHomepage?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  includeInTopMenu?: boolean;
}

/** A category as stored, for the admin. */
export class AdminCategoryDto {
  @ApiProperty({ example: 4 })
  categoryId: number;

  @ApiProperty({ example: 'Notebooks' })
  name: string;

  @ApiProperty({ example: 'notebooks' })
  seName: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  description: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 1 })
  parentCategoryId: number | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  pictureUrl: string | null;

  @ApiProperty({ example: true })
  published: boolean;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({ example: false })
  showOnHomepage: boolean;

  @ApiProperty({ example: true })
  includeInTopMenu: boolean;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

export class AdminCategoryResponseDto extends ApiSuccessResponseDto<AdminCategoryDto> {
  @ApiProperty({ example: 'Category' })
  declare message: string;

  @ApiProperty({ type: () => AdminCategoryDto })
  data: AdminCategoryDto;
}

export class AdminCategoryListResponseDto extends ApiSuccessResponseDto<
  AdminCategoryDto[]
> {
  @ApiProperty({ example: 'Categories' })
  declare message: string;

  @ApiProperty({
    type: () => [AdminCategoryDto],
    description:
      'Every category that is not deleted, published or not, in display order.',
  })
  data: AdminCategoryDto[];
}
