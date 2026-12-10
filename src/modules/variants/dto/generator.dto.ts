import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { MAX_AXES, MAX_COMBINATIONS } from '../combinations.js';
import {
  trim,
  VariantDetailsDto,
  VariantDto,
  VariantValueDto,
} from './variant.dto.js';

export class PreviewAxisDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  attributeId: number;

  @ApiProperty({ type: [Number], example: [1, 2, 3] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_COMBINATIONS)
  @IsInt({ each: true })
  optionIds: number[];
}

/** Body of `POST .../variants/preview`. */
export class PreviewVariantsDto {
  @ApiProperty({ type: () => [PreviewAxisDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_AXES)
  @ValidateNested({ each: true })
  @Type(() => PreviewAxisDto)
  axes: PreviewAxisDto[];

  @ApiPropertyOptional({
    example: 'TSHIRT',
    description: 'Start of the suggested SKUs; the slug if left out.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  skuPrefix?: string;
}

export class GenerateVariantDto extends VariantDetailsDto {
  @ApiProperty({ type: [Number], example: [1, 4] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_AXES)
  @IsInt({ each: true })
  optionIds: number[];
}

/** Body of `POST .../variants/generate`. */
export class GenerateVariantsDto {
  @ApiProperty({
    type: [Number],
    example: [1, 2],
    description: 'The attribute ids of the axes, in display order.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_AXES)
  @IsInt({ each: true })
  axes: number[];

  @ApiProperty({ type: () => [GenerateVariantDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_COMBINATIONS)
  @ValidateNested({ each: true })
  @Type(() => GenerateVariantDto)
  variants: GenerateVariantDto[];
}

export class CombinationDto {
  @ApiProperty({ type: [Number] })
  optionIds: number[];

  @ApiProperty()
  combinationKey: string;

  @ApiProperty({ type: () => [VariantValueDto] })
  values: VariantValueDto[];

  @ApiProperty({ description: 'Suggested, or the existing variant’s.' })
  sku: string;

  @ApiProperty()
  exists: boolean;

  @ApiProperty({ type: Number, nullable: true })
  variantId: number | null;

  @ApiProperty({ description: 'The suggested SKU is already used elsewhere.' })
  skuTaken: boolean;
}

export class PreviewDto {
  @ApiProperty({ example: 9 })
  total: number;

  @ApiProperty({ example: 9 })
  newCount: number;

  @ApiProperty({ type: () => [CombinationDto] })
  combinations: CombinationDto[];
}

export class SkippedCombinationDto {
  @ApiProperty({ type: [Number] })
  optionIds: number[];

  @ApiProperty()
  variantId: number;

  @ApiProperty()
  sku: string;
}

export class GenerateResultDto {
  @ApiProperty({ type: () => [VariantDto] })
  created: VariantDto[];

  @ApiProperty({ type: () => [SkippedCombinationDto] })
  skipped: SkippedCombinationDto[];
}

export class PreviewResponseDto extends ApiSuccessResponseDto<PreviewDto> {
  @ApiProperty({ type: () => PreviewDto })
  data: PreviewDto;
}

export class GenerateResponseDto extends ApiSuccessResponseDto<GenerateResultDto> {
  @ApiProperty({ type: () => GenerateResultDto })
  data: GenerateResultDto;
}
