import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import {
  CATALOG_ATTRIBUTE_SCOPES,
  CATALOG_INPUT_TYPES,
  type CatalogAttributeScope,
  type CatalogInputType,
} from '../../../database/schema/product-catalog.js';

export const MAX_DISPLAY_ORDER = 1_000_000;
const MAX_OPTIONS = 500;

export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Body of the option routes. */
export class AttributeOptionFormDto {
  @ApiProperty({ example: 'Blue', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  value: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '#1E40AF',
    description: 'A colour swatch, as `#RRGGBB`.',
  })
  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'swatchHex must be like #1E40AF' })
  swatchHex?: string | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;
}

/** Body of `PUT /admin/catalog/attributes/:attributeId`. */
export class AttributeUpdateDto {
  @ApiProperty({ example: 'Volume', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'ml',
    maxLength: 20,
    description: 'Cannot change once products have values.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  unit?: string | null;
}

/** Body of `POST /admin/catalog/attributes`. */
export class AttributeCreateDto extends AttributeUpdateDto {
  @ApiProperty({
    example: 'volume',
    maxLength: 100,
    description:
      'Unique machine name: lower case letters, digits and `_`. Fixed.',
  })
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-z][a-z0-9_]*$/, {
    message:
      'key must be lower case letters, digits and _, starting with a letter',
  })
  key: string;

  @ApiProperty({ enum: CATALOG_INPUT_TYPES, description: 'Fixed.' })
  @IsIn(CATALOG_INPUT_TYPES)
  inputType: CatalogInputType;

  @ApiProperty({
    enum: CATALOG_ATTRIBUTE_SCOPES,
    description:
      'Fixed. `VARIANT_OPTION` attributes generate variants and must be `SELECT`.',
  })
  @IsIn(CATALOG_ATTRIBUTE_SCOPES)
  scope: CatalogAttributeScope;

  @ApiPropertyOptional({
    type: () => [AttributeOptionFormDto],
    description: 'For `SELECT` and `MULTI_SELECT` only.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_OPTIONS)
  @ValidateNested({ each: true })
  @Type(() => AttributeOptionFormDto)
  options?: AttributeOptionFormDto[];
}

export class AttributeListQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Part of the name or key.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: CATALOG_ATTRIBUTE_SCOPES })
  @IsOptional()
  @IsIn(CATALOG_ATTRIBUTE_SCOPES)
  scope?: CatalogAttributeScope;

  @ApiPropertyOptional({ enum: CATALOG_INPUT_TYPES })
  @IsOptional()
  @IsIn(CATALOG_INPUT_TYPES)
  inputType?: CatalogInputType;

  @ApiPropertyOptional({ enum: ['name', 'key', 'createdAt'], default: 'name' })
  @IsOptional()
  @IsIn(['name', 'key', 'createdAt'])
  sortBy?: 'name' | 'key' | 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class AttributeOptionDto {
  @ApiProperty({ example: 7 })
  optionId: number;

  @ApiProperty({ example: 'Blue' })
  value: string;

  @ApiProperty({ type: String, nullable: true, example: '#1E40AF' })
  swatchHex: string | null;

  @ApiProperty({ example: 0 })
  displayOrder: number;
}

export class AttributeDto {
  @ApiProperty({ example: 3 })
  attributeId: number;

  @ApiProperty({ example: 'color' })
  key: string;

  @ApiProperty({ example: 'Color' })
  name: string;

  @ApiProperty({ enum: CATALOG_INPUT_TYPES })
  inputType: CatalogInputType;

  @ApiProperty({ enum: CATALOG_ATTRIBUTE_SCOPES })
  scope: CatalogAttributeScope;

  @ApiProperty({ type: String, nullable: true, example: null })
  unit: string | null;

  @ApiProperty({ type: () => [AttributeOptionDto] })
  options: AttributeOptionDto[];
}

export class AttributePageDto {
  @ApiProperty({ type: () => [AttributeDto] })
  items: AttributeDto[];

  @ApiProperty({ example: 12 })
  totalCount: number;
}

export class AttributeResponseDto extends ApiSuccessResponseDto<AttributeDto> {
  @ApiProperty({ type: () => AttributeDto })
  data: AttributeDto;
}

export class AttributeListResponseDto extends ApiSuccessResponseDto<AttributePageDto> {
  @ApiProperty({ type: () => AttributePageDto })
  data: AttributePageDto;
}
