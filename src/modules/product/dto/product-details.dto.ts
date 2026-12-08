import { ApiProperty } from '@nestjs/swagger';
import { AttributeControlType } from '../../catalog/schemas/product.schema.js';
import { PictureModelDto, ProductVariantDto } from './product-variant.dto.js';

export class ProductManufacturerDto {
  @ApiProperty({ type: Number, example: 5 })
  Id: number;

  @ApiProperty({ type: String, example: 'Bata' })
  Name: string;

  @ApiProperty({ type: String, example: 'bata' })
  SeName: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  PictureUrl: string | null;
}

export class ProductSpecificationDto {
  @ApiProperty({ type: String, example: 'Material' })
  Name: string;

  @ApiProperty({ type: String, example: 'Canvas' })
  Value: string;
}

export class ProductTagDto {
  @ApiProperty({ type: String, example: 'casual' })
  Name: string;

  @ApiProperty({ type: String, example: 'casual' })
  SeName: string;
}

export class ProductAttributeValueDto {
  @ApiProperty({ type: Number, example: 11 })
  Id: number;

  @ApiProperty({ type: String, example: 'M' })
  Name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'Swatch color for `ColorSquares`, e.g. `#ff0000`.',
  })
  ColorRgb: string | null;

  @ApiProperty({
    type: Number,
    example: 0,
    description: 'Added to the price when this value is selected.',
  })
  PriceAdjustment: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description: 'E.g. `+tk 100.00`; null when there is no adjustment.',
  })
  FormattedPriceAdjustment: string | null;

  @ApiProperty({ type: Boolean, example: true })
  IsPreSelected: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: null,
    description: 'Id of the picture in `PictureModels` to show for this value.',
  })
  PictureId: number | null;
}

export class ProductAttributeDto {
  @ApiProperty({ type: Number, example: 1 })
  Id: number;

  @ApiProperty({ type: String, example: 'Size' })
  Name: string;

  @ApiProperty({
    enum: AttributeControlType,
    enumName: 'AttributeControlType',
    example: AttributeControlType.RadioList,
    description: 'Only `Checkboxes` accepts several values.',
  })
  ControlType: AttributeControlType;

  @ApiProperty({ type: Boolean, example: true })
  IsRequired: boolean;

  @ApiProperty({ type: () => [ProductAttributeValueDto] })
  Values: ProductAttributeValueDto[];
}

/**
 * The product page. Price, stock, SKU and picture fields are those of the
 * pre-selected attribute values; merge an attribute-change response over them
 * when the customer changes the selection.
 */
export class ProductDetailsDto extends ProductVariantDto {
  @ApiProperty({ type: Number, example: 1001 })
  Id: number;

  @ApiProperty({ type: String, example: 'Classic Canvas Sneaker' })
  Name: string;

  @ApiProperty({ type: String, example: 'classic-canvas-sneaker' })
  SeName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'https://rsstationers.com/classic-canvas-sneaker',
    description:
      'Website link to share; null when the website URL is not configured.',
  })
  ShareUrl: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Lightweight everyday sneaker',
  })
  ShortDescription: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '<p>Breathable canvas upper with a cushioned sole.</p>',
    description: 'HTML.',
  })
  FullDescription: string | null;

  @ApiProperty({ type: () => [PictureModelDto] })
  PictureModels: PictureModelDto[];

  @ApiProperty({ type: Boolean, example: true })
  IsFreeShipping: boolean;

  @ApiProperty({ type: String, nullable: true, example: '2-3 days' })
  DeliveryDate: string | null;

  @ApiProperty({ type: String, nullable: true, example: '7-day easy return' })
  ReturnPolicy: string | null;

  @ApiProperty({ type: () => [ProductManufacturerDto] })
  Manufacturers: ProductManufacturerDto[];

  @ApiProperty({ type: () => [ProductSpecificationDto] })
  Specifications: ProductSpecificationDto[];

  @ApiProperty({ type: () => [ProductTagDto] })
  ProductTags: ProductTagDto[];

  @ApiProperty({ type: () => [ProductAttributeDto] })
  Attributes: ProductAttributeDto[];

  @ApiProperty({ type: Number, example: 1 })
  OrderMinimumQuantity: number;

  @ApiProperty({ type: Number, example: 10 })
  OrderMaximumQuantity: number;

  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      "Whether the caller's wishlist has this product, with any attribute values.",
  })
  IsInWishlist: boolean;

  @ApiProperty({ type: Boolean, example: true })
  WishlistEnabled: boolean;

  @ApiProperty({ type: Boolean, example: true })
  ShoppingCartEnabled: boolean;

  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      'Hide or disable "Add to cart" (the cart is off or the product cannot be bought).',
  })
  DisableBuyButton: boolean;

  @ApiProperty({
    type: Number,
    example: 3,
    description:
      "Items in the caller's cart (the customer's, or this device's for guests).",
  })
  TotalShoppingCartProducts: number;
}

/** Response of `GET /product/{productId}`, in the mobile app envelope. */
export class ProductDetailsResponseDto {
  @ApiProperty({ type: () => ProductDetailsDto, nullable: true })
  Data: ProductDetailsDto | null;

  @ApiProperty({ type: String, nullable: true, example: '' })
  Message: string | null;

  @ApiProperty({ type: String, isArray: true, nullable: true, example: [''] })
  ErrorList: (string | null)[] | null;
}
