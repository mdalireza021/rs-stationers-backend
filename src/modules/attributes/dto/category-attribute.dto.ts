import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { AttributeDto, MAX_DISPLAY_ORDER } from './attribute.dto.js';

/** Body of `PUT /admin/catalog/categories/:categoryId/attributes/:attributeId`. */
export class CategoryAttributeFormDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFilterable?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(-MAX_DISPLAY_ORDER)
  @Max(MAX_DISPLAY_ORDER)
  displayOrder?: number;
}

export class CategoryAttributeDto extends AttributeDto {
  @ApiProperty({ example: true })
  isRequired: boolean;

  @ApiProperty({ example: true })
  isFilterable: boolean;

  @ApiProperty({
    example: false,
    description: 'True for `VARIANT_OPTION` attributes.',
  })
  isVariantGenerating: boolean;

  @ApiProperty({ example: 0 })
  displayOrder: number;

  @ApiProperty({ example: false, description: 'Assigned to an ancestor.' })
  inherited: boolean;

  @ApiProperty({ example: 4, description: 'The category that assigns it.' })
  sourceCategoryId: number;
}

export class CategoryAttributeListResponseDto extends ApiSuccessResponseDto<
  CategoryAttributeDto[]
> {
  @ApiProperty({ type: () => [CategoryAttributeDto] })
  data: CategoryAttributeDto[];
}
