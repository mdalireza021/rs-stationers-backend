import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsObject,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { unlessNull } from '../../../common/validators/nullable.validator.js';
import {
  MAX_SELECTED_ATTRIBUTES,
  SelectedAttributeDto,
} from '../../catalog/dto/selected-attribute.dto.js';

/** Most of one product a single request may add. */
export const MAX_ADD_TO_CART_QUANTITY = 10000;

/** An old-catalog product, its quantity and selected attribute values. */
export class ProductSelectionFormDto {
  @ApiProperty({ type: Number, minimum: 1, example: 1001 })
  @IsInt()
  @Min(1)
  ProductId: number;

  @ApiProperty({
    type: Number,
    minimum: 1,
    maximum: MAX_ADD_TO_CART_QUANTITY,
    example: 2,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_ADD_TO_CART_QUANTITY)
  Quantity: number;

  @ApiProperty({
    type: () => [SelectedAttributeDto],
    nullable: true,
    description:
      'The selected value of every required attribute. Null or empty for a product without attributes.',
  })
  @unlessNull()
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => SelectedAttributeDto)
  Attributes: SelectedAttributeDto[] | null;
}

/**
 * What to add: a variant (`VariantId`), or an old-catalog product with its
 * selected attribute values (`ProductId`, `Attributes`).
 */
export class AddToCartFormDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    example: 1001,
    description: 'Required without `VariantId`.',
  })
  @ValidateIf(
    (form: AddToCartFormDto) =>
      form.VariantId === undefined || form.ProductId !== undefined,
  )
  @IsInt()
  @Min(1)
  ProductId?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    example: 5001,
    description:
      'A variant of the new catalog; then leave out `ProductId` and `Attributes`.',
  })
  @ValidateIf((form: AddToCartFormDto) => form.VariantId !== undefined)
  @IsInt()
  @Min(1)
  VariantId?: number;

  @ApiProperty({
    type: Number,
    minimum: 1,
    maximum: MAX_ADD_TO_CART_QUANTITY,
    example: 2,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_ADD_TO_CART_QUANTITY)
  Quantity: number;

  @ApiProperty({
    type: () => [SelectedAttributeDto],
    nullable: true,
    description:
      'The selected value of every required attribute. Null or empty for a product without attributes.',
  })
  @ValidateIf(
    (form: AddToCartFormDto) =>
      form.VariantId === undefined || form.Attributes !== undefined,
  )
  @unlessNull()
  @IsArray()
  @ArrayMaxSize(MAX_SELECTED_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => SelectedAttributeDto)
  Attributes: SelectedAttributeDto[] | null;
}

/** Body of `POST /shoppingcart/items`. */
export class AddToCartRequestDto {
  @ApiProperty({ type: () => AddToCartFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => AddToCartFormDto)
  Data: AddToCartFormDto;
}

/** The cart line after adding. */
export class AddToCartResultDto {
  @ApiProperty({
    type: Number,
    example: 1001,
    description: '0 when a variant was added.',
  })
  ProductId: number;

  @ApiPropertyOptional({ type: Number, example: 5001 })
  VariantId?: number;

  @ApiProperty({
    type: Number,
    example: 2,
    description: "The line's quantity after adding.",
  })
  Quantity: number;

  @ApiProperty({
    type: Number,
    example: 5,
    description: 'All items in the cart: the sum of line quantities.',
  })
  TotalShoppingCartProducts: number;
}

/** Response of `POST /shoppingcart/items`, in the mobile app envelope. */
export class AddToCartResponseDto {
  @ApiProperty({ type: () => AddToCartResultDto, nullable: true })
  Data: AddToCartResultDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'The product has been added to your shopping cart',
  })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
