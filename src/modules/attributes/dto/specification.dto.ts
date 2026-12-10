import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import {
  CATALOG_INPUT_TYPES,
  type CatalogInputType,
} from '../../../database/schema/product-catalog.js';
import { MAX_TEXT_VALUE_LENGTH } from '../specification-validation.js';

const MAX_SPECIFICATIONS = 200;
const MAX_SELECTED = 100;

/** Send exactly the field that matches the attribute's type. */
export class SpecificationFormDto {
  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  attributeId: number;

  @ApiPropertyOptional({ type: String, description: 'For `TEXT`.' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_TEXT_VALUE_LENGTH)
  textValue?: string | null;

  @ApiPropertyOptional({
    type: Number,
    example: 150,
    description: 'For `NUMBER`, at most 4 decimals.',
  })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  numberValue?: number | null;

  @ApiPropertyOptional({ type: Boolean, description: 'For `BOOLEAN`.' })
  @IsOptional()
  @IsBoolean()
  booleanValue?: boolean | null;

  @ApiPropertyOptional({
    type: [Number],
    example: [7],
    description: 'For `SELECT` (one) and `MULTI_SELECT`.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED)
  @IsInt({ each: true })
  optionIds?: number[] | null;
}

/** Body of `PUT /admin/catalog/products/:productId/specifications`. */
export class SpecificationListFormDto {
  @ApiProperty({
    type: () => [SpecificationFormDto],
    description: 'The whole list, in display order. It replaces the old one.',
  })
  @IsArray()
  @ArrayMaxSize(MAX_SPECIFICATIONS)
  @ValidateNested({ each: true })
  @Type(() => SpecificationFormDto)
  specifications: SpecificationFormDto[];
}

export class SelectedOptionDto {
  @ApiProperty({ example: 7 })
  optionId: number;

  @ApiProperty({ example: 'Dry' })
  value: string;
}

export class SpecificationDto {
  @ApiProperty({ example: 3 })
  attributeId: number;

  @ApiProperty({ example: 'skin_type' })
  key: string;

  @ApiProperty({ example: 'Skin type' })
  name: string;

  @ApiProperty({ enum: CATALOG_INPUT_TYPES })
  inputType: CatalogInputType;

  @ApiProperty({ type: String, nullable: true, example: null })
  unit: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  textValue: string | null;

  @ApiProperty({ type: Number, nullable: true, example: null })
  numberValue: number | null;

  @ApiProperty({ type: Boolean, nullable: true, example: null })
  booleanValue: boolean | null;

  @ApiProperty({ type: () => [SelectedOptionDto] })
  options: SelectedOptionDto[];
}

export class SpecificationListResponseDto extends ApiSuccessResponseDto<
  SpecificationDto[]
> {
  @ApiProperty({ type: () => [SpecificationDto] })
  data: SpecificationDto[];
}
