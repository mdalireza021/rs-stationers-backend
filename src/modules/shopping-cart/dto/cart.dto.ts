import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsObject, Max, Min, ValidateNested } from 'class-validator';
import { SelectedAttributeDto } from '../../catalog/dto/selected-attribute.dto.js';
import { PictureModelDto } from '../../product/dto/product-variant.dto.js';
import { MAX_ADD_TO_CART_QUANTITY } from './add-to-cart.dto.js';

/** One line of the cart: a product with its selected values. */
export class CartItemDto {
  @ApiProperty({
    example: 42,
    description:
      'The line id, for changing its quantity or removing it. Changes when the line is removed and added again.',
  })
  Id: number;

  @ApiProperty({
    example: 1001,
    description: '0 on a line of a variant (`VariantId`).',
  })
  ProductId: number;

  @ApiPropertyOptional({
    example: 5001,
    description:
      'Only on a line of a new-catalog variant, with `CatalogProductId` and `VariantTitle`.',
  })
  VariantId?: number;

  @ApiPropertyOptional({
    example: 2001,
    description: "The variant's product in the new catalog.",
  })
  CatalogProductId?: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Red / A4',
  })
  VariantTitle?: string | null;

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
      "Today's price of one item with these values, after product discounts. Null when the line cannot be priced: the product is no longer sold, or its options changed.",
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

  @ApiProperty({
    example: 0,
    description:
      'What product discounts took off the line; already taken out of `UnitPrice` and `SubTotal`.',
  })
  Discount: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Null when the line has no discount.',
  })
  FormattedDiscount: string | null;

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

/** A coupon code applied to the cart. */
export class AppliedCouponDto {
  @ApiProperty({ example: 'WELCOME100', description: 'In upper case.' })
  CouponCode: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Welcome tk 100 off',
    description: 'Null when no discount has the code any more.',
  })
  DiscountName: string | null;

  @ApiProperty({
    example: true,
    description:
      'Whether its discount counts now. A code that does not stays applied, and counts again once it can (e.g. when the cart reaches its minimum subtotal).',
  })
  IsValid: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description:
      'Why it does not count, or that it discounts none of the products in the cart.',
  })
  Message: string | null;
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
    example: 0,
    description:
      'Taken off `SubTotal` by subtotal discounts, such as a coupon. Shipping and order total discounts are applied at checkout, which knows the shipping.',
  })
  SubTotalDiscount: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Null when there is no subtotal discount.',
  })
  FormattedSubTotalDiscount: string | null;

  @ApiProperty({
    type: () => [AppliedCouponDto],
    description: 'The coupon codes applied, in the order applied.',
  })
  AppliedCoupons: AppliedCouponDto[];

  @ApiProperty({
    example: 3100,
    description:
      '`SubTotal` less `SubTotalDiscount`. Delivery, shipping and order total discounts and the payment fee come at checkout.',
  })
  TotalBeforeShipping: number;

  @ApiProperty({
    example: 'tk 3,100.00',
  })
  FormattedTotalBeforeShipping: string;

  @ApiProperty({
    example: 500,
    description:
      "The store's minimum order, compared with `SubTotal`; 0 when there is none.",
  })
  OrderMinimumSubTotal: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'tk 500.00',
    description: 'Null when there is no minimum.',
  })
  FormattedOrderMinimumSubTotal: string | null;

  @ApiProperty({
    example: 0,
    description:
      'What `SubTotal` still needs to reach the minimum order; 0 when it does.',
  })
  AmountToOrderMinimum: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Null when nothing more is needed.',
  })
  FormattedAmountToOrderMinimum: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 5000,
    description:
      'Delivery is free from this `TotalBeforeShipping` on; null when the store has no such offer.',
  })
  FreeShippingOverAmount: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'tk 5,000.00',
  })
  FormattedFreeShippingOverAmount: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1900,
    description:
      'What `TotalBeforeShipping` still needs for free delivery; 0 when delivery is already free; null when there is no such offer and it is not.',
  })
  AmountToFreeShipping: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'tk 1,900.00',
    description: 'Null when nothing more is needed or there is no offer.',
  })
  FormattedAmountToFreeShipping: string | null;

  @ApiProperty({
    example: false,
    description:
      "Delivery is free, as checkout will say: every product ships free, or `TotalBeforeShipping` reaches the store's amount.",
  })
  IsFreeShipping: boolean;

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
