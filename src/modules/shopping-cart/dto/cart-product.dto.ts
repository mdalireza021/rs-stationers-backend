import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsObject, Max, Min, ValidateNested } from 'class-validator';
import { MAX_ADD_TO_CART_QUANTITY } from './add-to-cart.dto.js';

/** The quantity of a product the cart should hold. */
export class SetProductQuantityFormDto {
  @ApiProperty({
    type: Number,
    minimum: 0,
    maximum: MAX_ADD_TO_CART_QUANTITY,
    example: 2,
    description:
      'The new total, not an amount to add. 0 removes the product from the cart.',
  })
  @IsInt()
  @Min(0)
  @Max(MAX_ADD_TO_CART_QUANTITY)
  Quantity: number;
}

/** Body of `PUT /shoppingcart/products/{productId}`. */
export class SetProductQuantityRequestDto {
  @ApiProperty({ type: () => SetProductQuantityFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => SetProductQuantityFormDto)
  Data: SetProductQuantityFormDto;
}

/** One product of the cart, for the quantity control of its card. */
export class CartProductDto {
  @ApiProperty({ type: Number, example: 1001 })
  ProductId: number;

  @ApiProperty({
    type: Number,
    example: 2,
    description:
      'How many of the product the cart holds, with any options. 0 when none.',
  })
  Quantity: number;

  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      'True when the product has attributes: its quantity is not set from a card. Open the product details page, where the customer chooses them.',
  })
  RedirectToProductDetails: boolean;
}

/** The product after setting its quantity, with the cart's badge count. */
export class SetProductQuantityResultDto extends CartProductDto {
  @ApiProperty({
    type: Number,
    example: 5,
    description: 'All items in the cart: the sum of line quantities.',
  })
  TotalShoppingCartProducts: number;
}

/** Response of `PUT /shoppingcart/products/{productId}`. */
export class SetProductQuantityResponseDto {
  @ApiProperty({ type: () => SetProductQuantityResultDto })
  Data: SetProductQuantityResultDto;

  @ApiProperty({
    type: String,
    example: 'The shopping cart has been updated',
  })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** The products in the cart. */
export class CartProductsDto {
  @ApiProperty({
    type: () => [CartProductDto],
    description: 'One entry per product, in the order first added.',
  })
  Items: CartProductDto[];

  @ApiProperty({
    type: Number,
    example: 5,
    description: 'All items in the cart: the sum of line quantities.',
  })
  TotalShoppingCartProducts: number;
}

/** Response of `GET /shoppingcart/products`. */
export class CartProductsResponseDto {
  @ApiProperty({ type: () => CartProductsDto })
  Data: CartProductsDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
