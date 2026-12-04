import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { unlessNull } from '../../../common/validators/nullable.validator.js';
import {
  MAX_SELECTED_ATTRIBUTES,
  SelectedAttributeDto,
} from '../../catalog/dto/selected-attribute.dto.js';
import { ProductVariantDto } from './product-variant.dto.js';

/** The customer's current selection on the product page. */
export class AttributeChangeFormDto {
  @ApiProperty({
    type: () => [SelectedAttributeDto],
    nullable: true,
    description:
      'Selected values so far; may be partial. Null or empty means nothing selected.',
  })
  @unlessNull()
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => SelectedAttributeDto)
  Attributes: SelectedAttributeDto[] | null;
}

/** Body of `POST /product/{productId}/attributechange`. */
export class AttributeChangeRequestDto {
  @ApiProperty({ type: () => AttributeChangeFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => AttributeChangeFormDto)
  Data: AttributeChangeFormDto;
}

/** Response of `POST /product/{productId}/attributechange`. */
export class AttributeChangeResponseDto {
  @ApiProperty({ type: () => ProductVariantDto, nullable: true })
  Data: ProductVariantDto | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
