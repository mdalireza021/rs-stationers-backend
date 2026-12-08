import { ApiProperty } from '@nestjs/swagger';
import {
  CUSTOM_PROPERTIES_API_OPTIONS,
  type CustomProperties,
} from '../../home/dto/custom-properties.js';

export class PictureModelDto {
  @ApiProperty({ type: Number, example: 1 })
  Id: number;

  @ApiProperty({
    type: String,
    example: 'https://cdn.example.com/p/1001-white.jpg',
  })
  ImageUrl: string;

  @ApiProperty({
    type: String,
    example: 'https://cdn.example.com/p/1001-white-thumb.jpg',
  })
  ThumbImageUrl: string;

  @ApiProperty({
    type: String,
    example: 'https://cdn.example.com/p/1001-white-full.jpg',
  })
  FullSizeImageUrl: string;

  @ApiProperty({ type: String, nullable: true, example: 'White sneaker' })
  Title: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Classic Canvas Sneaker in white',
  })
  AlternateText: string | null;
}

/**
 * Everything on the product page that depends on the selected attribute
 * values. `GET /product/{productId}` includes it for the pre-selected values;
 * `POST .../attributechange` returns it for the customer's selection.
 */
export class ProductVariantDto {
  @ApiProperty({ type: Number, example: 1001 })
  ProductId: number;

  @ApiProperty({ type: String, nullable: true, example: 'SNK-WHT-M' })
  Sku: string | null;

  @ApiProperty({ type: Number, example: 1450 })
  Price: number;

  @ApiProperty({ type: String, example: 'tk 1,450.00' })
  FormattedPrice: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1800,
    description:
      'The price before the discount; null unless higher than `Price`.',
  })
  OldPrice: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'tk 1,800.00' })
  FormattedOldPrice: string | null;

  @ApiProperty({
    type: Number,
    example: 19,
    description:
      'Whole percent off the old price, rounded down; 0 without a discount.',
  })
  Discount: number;

  @ApiProperty({
    type: Number,
    example: 350,
    description: 'Amount saved: `OldPrice - Price`; 0 without a discount.',
  })
  DiscountValue: number;

  @ApiProperty({ type: String, nullable: true, example: 'tk 350.00' })
  FormattedDiscountValue: string | null;

  @ApiProperty({ type: Boolean, example: true })
  InStock: boolean;

  @ApiProperty({
    type: Number,
    example: 7,
    description:
      'Stock of the selected variant. While required attributes are missing: the total stock of the variants still possible.',
  })
  StockQuantity: number;

  @ApiProperty({
    type: String,
    example: '7 in stock',
    description:
      '`N in stock`, `Out of stock`, `Choose all required options` or `This combination of options is not available`.',
  })
  StockAvailability: string;

  @ApiProperty({
    type: () => PictureModelDto,
    nullable: true,
    description:
      'The picture for the selection: its combination, else its last value with a picture, else the main picture.',
  })
  DefaultPictureModel: PictureModelDto | null;

  @ApiProperty({
    type: Boolean,
    example: true,
    description: 'Whether every required attribute has a value.',
  })
  IsSelectionComplete: boolean;

  @ApiProperty({
    type: Number,
    isArray: true,
    example: [],
    description: 'Required attributes still without a value.',
  })
  MissingAttributeIds: number[];

  @ApiProperty(CUSTOM_PROPERTIES_API_OPTIONS)
  CustomProperties: CustomProperties | null;
}
