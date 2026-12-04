import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsObject, Max, Min, ValidateNested } from 'class-validator';
import { SelectedAttributeDto } from '../../catalog/dto/selected-attribute.dto.js';
import { PictureModelDto } from '../../product/dto/product-variant.dto.js';
import { MAX_ADD_TO_CART_QUANTITY } from './add-to-cart.dto.js';

/** One line of the cart: a product with its selected values. */
export class CartItemDto {
  @ApiProperty({
    example: '6750a1b2c3d4e5f601234567',
    description:
      'The line id, for changing its quantity or removing it. Changes when the line is removed and added again.',
  })
  Id: string;

  @ApiProperty({ example: 1001 })
  ProductId: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Classic Canvas Sneaker',
    description: 'Null when the product is no longer sold.',
  })
  ProductName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'classic-canvas-sneaker',
  })
  ProductSeName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'SNK-L-RED' })
  Sku: string | null;

  @ApiProperty({ type: () => PictureModelDto, nullable: true })
  Picture: PictureModelDto | null;

  @ApiProperty({
    example: 'Size: L; Color: Red',
    description:
      'The selected values, for display: attributes separated by `; `, several values of one attribute by `, `. Empty without attributes.',
  })
  AttributeInfo: string;

  @ApiProperty({
    type: () => [SelectedAttributeDto],
    description: 'The selected values, as sent when adding.',
  })
  Attributes: SelectedAttributeDto[];

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1550,
    description:
      "Today's price of one item with these values. Null when the line cannot be priced: the product is no longer sold, or its options changed.",
  })
  UnitPrice: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'tk 1,550.00' })
  FormattedUnitPrice: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 3100,
    description: '`UnitPrice` × `Quantity`; null when `UnitPrice` is.',
  })
  SubTotal: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'tk 3,100.00' })
  FormattedSubTotal: string | null;

  @ApiProperty({ example: 2 })
  Quantity: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1,
    description: 'Null when the product is no longer sold.',
  })
  OrderMinimumQuantity: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 10 })
  OrderMaximumQuantity: number | null;

  @ApiProperty({
    type: [String],
    example: [],
    description:
      'Why the line cannot be bought as it is (e.g. not enough stock). Empty when it can.',
  })
  Warnings: string[];
}

/** The whole cart. */
export class CartDto {
  @ApiProperty({ type: () => [CartItemDto] })
  Items: CartItemDto[];

  @ApiProperty({
    example: 3100,
    description: 'Sum of the line subtotals that can be priced.',
  })
  SubTotal: number;

  @ApiProperty({ example: 'tk 3,100.00' })
  FormattedSubTotal: string;

  @ApiProperty({
    example: 2,
    description: 'All items in the cart: the sum of line quantities.',
  })
  TotalShoppingCartProducts: number;

  @ApiProperty({
    type: [String],
    example: [],
    description:
      'Problems with the cart as a whole, e.g. a subtotal below the minimum order.',
  })
  Warnings: string[];

  @ApiProperty({
    example: true,
    description:
      'True when the cart has items and neither the cart nor any line has warnings.',
  })
  IsCheckoutAllowed: boolean;
}

/**
 * Body of every cart route but adding: the cart after the change, in the
 * mobile app's `Data` / `Message` / `ErrorList` envelope.
 */
export class CartResponseDto {
  @ApiProperty({ type: () => CartDto })
  Data: CartDto;

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}

/** The new quantity of a cart line. */
export class UpdateCartItemFormDto {
  @ApiProperty({
    type: Number,
    minimum: 1,
    maximum: MAX_ADD_TO_CART_QUANTITY,
    example: 3,
    description: 'The new quantity of the line. Remove a line to drop it.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_ADD_TO_CART_QUANTITY)
  Quantity: number;
}

/** Body of `PUT /shoppingcart/items/:itemId`. */
export class UpdateCartItemRequestDto {
  @ApiProperty({ type: () => UpdateCartItemFormDto })
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateCartItemFormDto)
  Data: UpdateCartItemFormDto;
}
