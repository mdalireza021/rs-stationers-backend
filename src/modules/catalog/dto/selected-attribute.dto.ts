import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, Min } from 'class-validator';
import type { AttributeSelection } from '../product-variant.resolver.js';

/** Most attributes, and values per attribute, a request may carry. */
export const MAX_SELECTED_ATTRIBUTES = 50;

/** The values the customer picked for one attribute of the product. */
export class SelectedAttributeDto {
  @ApiProperty({ type: Number, minimum: 1, example: 1 })
  @IsInt()
  @Min(1)
  AttributeId: number;

  @ApiProperty({
    type: Number,
    isArray: true,
    example: [12],
    description:
      'Selected value ids. One for dropdown, radio and color attributes; any number for checkboxes. Empty means none selected.',
  })
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_ATTRIBUTES)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ValueIds: number[];
}

/** Request attributes (nullable) to the resolver's selections. */
export const toAttributeSelections = (
  attributes: readonly SelectedAttributeDto[] | null,
): AttributeSelection[] =>
  (attributes ?? []).map((attribute) => ({
    attributeId: attribute.AttributeId,
    valueIds: attribute.ValueIds,
  }));
