import { ApiProperty } from '@nestjs/swagger';
import { PictureModelDto } from '../../product/dto/product-variant.dto.js';

/** A product in a list: a category, a brand, a search or the home page. */
export class ProductOverviewDto {
  @ApiProperty({ example: 1001 })
  Id: number;

  @ApiProperty({ example: 'Classic Canvas Sneaker' })
  Name: string;

  @ApiProperty({ example: 'classic-canvas-sneaker' })
  SeName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Lightweight everyday sneaker',
  })
  ShortDescription: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'SNK' })
  Sku: string | null;

  @ApiProperty({
    type: () => PictureModelDto,
    nullable: true,
    description: 'The main picture; null without pictures.',
  })
  DefaultPictureModel: PictureModelDto | null;

  @ApiProperty({
    example: 1300,
    description: 'The lowest price the product sells at.',
  })
  Price: number;

  @ApiProperty({
    example: 'From tk 1,300.00',
    description: 'The price, after `From` when `PriceFrom` is true.',
  })
  FormattedPrice: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 1500,
    description:
      'The old price of the cheapest variant; null unless higher than `Price`.',
  })
  OldPrice: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'tk 1,500.00' })
  FormattedOldPrice: string | null;

  @ApiProperty({
    example: 13,
    description:
      'Whole percent off the old price, rounded down; 0 without a discount.',
  })
  Discount: number;

  @ApiProperty({ example: 200 })
  DiscountValue: number;

  @ApiProperty({ type: String, nullable: true, example: 'tk 200.00' })
  FormattedDiscountValue: string | null;

  @ApiProperty({
    example: true,
    description:
      'True when other options cost more, so the price is a starting price.',
  })
  PriceFrom: boolean;

  @ApiProperty({
    example: true,
    description: 'Whether any variant is in stock.',
  })
  InStock: boolean;

  @ApiProperty({ example: false, description: 'Shows a "new" badge.' })
  MarkAsNew: boolean;

  @ApiProperty({ example: true })
  IsFreeShipping: boolean;

  @ApiProperty({ example: false })
  DisableBuyButton: boolean;

  @ApiProperty({
    example: 1,
    description: 'The fewest the cart may hold: what the first + adds.',
  })
  OrderMinimumQuantity: number;

  @ApiProperty({ example: 10, description: 'The most the cart may hold.' })
  OrderMaximumQuantity: number;

  @ApiProperty({
    example: true,
    description:
      'True when options must be chosen on the product page before adding to the cart.',
  })
  RequiresAttributes: boolean;
}

/** Body of `GET /home/featuredproducts`. */
export class ProductOverviewListResponseDto {
  @ApiProperty({ type: () => [ProductOverviewDto] })
  Data: ProductOverviewDto[];

  @ApiProperty({ type: String, example: '' })
  Message: string;

  @ApiProperty({ type: String, isArray: true, example: [''] })
  ErrorList: string[];
}
