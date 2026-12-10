import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsObject, ValidateNested } from 'class-validator';
import { ProductSelectionFormDto } from '../../shopping-cart/dto/add-to-cart.dto.js';
import { CartItemDto } from '../../shopping-cart/dto/cart.dto.js';

/** Body of `POST /wishlist/items`: old-catalog products only. */
export class AddToWishlistRequestDto {
  @ApiProperty({ type: () => ProductSelectionFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ProductSelectionFormDto)
  Data: ProductSelectionFormDto;
}

/** The wishlist line after adding. */
export class AddToWishlistResultDto {
  @ApiProperty({ type: Number, example: 1001 })
  ProductId: number;

  @ApiProperty({
    type: Number,
    example: 1,
    description: "The line's quantity after adding.",
  })
  Quantity: number;

  @ApiProperty({
    type: Number,
    example: 3,
    description: 'All items in the wishlist: the sum of line quantities.',
  })
  TotalWishlistProducts: number;
}

/** Response of `POST /wishlist/items`, in the mobile app envelope. */
export class AddToWishlistResponseDto {
  @ApiProperty({ type: () => AddToWishlistResultDto })
  Data: AddToWishlistResultDto;

  @ApiProperty({
    type: String,
    example: 'The product has been added to your wishlist',
  })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** One line of the wishlist: a product with its selected values. */
export class WishlistItemDto extends OmitType(CartItemDto, [
  'Warnings',
] as const) {
  @ApiProperty({
    type: [String],
    example: [],
    description:
      'Why the line cannot be moved to the cart as it is, whatever the stock: the product is no longer sold, its options changed, or the quantity is outside its limits. Empty when it can be. Moving to the cart also checks the stock.',
  })
  Warnings: string[];

  @ApiProperty({
    example: true,
    description:
      'Whether the selected variant is in stock now. A wishlist keeps products that are out of stock.',
  })
  InStock: boolean;
}

/** The whole wishlist. */
export class WishlistDto {
  @ApiProperty({ type: () => [WishlistItemDto] })
  Items: WishlistItemDto[];

  @ApiProperty({
    example: 3,
    description: 'All items in the wishlist: the sum of line quantities.',
  })
  TotalWishlistProducts: number;

  @ApiProperty({
    example: 2,
    description:
      'All items in the shopping cart, for the cart badge after moving a line.',
  })
  TotalShoppingCartProducts: number;
}

/** Body of every wishlist route but adding, in the mobile app envelope. */
export class WishlistResponseDto {
  @ApiProperty({ type: () => WishlistDto })
  Data: WishlistDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
