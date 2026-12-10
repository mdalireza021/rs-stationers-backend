import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { DayBoundaryDate } from '../../../common/utils/day-boundary.util.js';
import { ShoppingCartType } from '../shopping-cart-type.js';
import { MAX_OWNER_LINES } from '../shopping-cart.repository.js';

const WHOLE_DAY =
  'A date alone (`2026-12-31`) is that whole day in Dhaka time.';

/** Query of `GET /admin/shopping-carts`. */
export class AdminCartListQueryDto extends AdminPageQueryDto {
  @ApiProperty({
    enum: ShoppingCartType,
    example: ShoppingCartType.ShoppingCart,
  })
  @IsEnum(ShoppingCartType)
  shoppingCartType: ShoppingCartType;

  @ApiPropertyOptional({
    enum: ['customer', 'guest'],
    description: "Only customers' lists, or only guests'.",
  })
  @IsOptional()
  @IsIn(['customer', 'guest'])
  ownerType?: 'customer' | 'guest';

  @ApiPropertyOptional({ example: 7, description: 'One customer’s list.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  customerId?: number;

  @ApiPropertyOptional({
    example: 1003,
    description: 'Lists holding this product.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  productId?: number;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-01',
    description: `Lists last changed at or after. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('start')
  @IsDate()
  updatedFrom?: Date;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-31',
    description: `Lists last changed at or before. ${WHOLE_DAY}`,
  })
  @IsOptional()
  @DayBoundaryDate('end')
  @IsDate()
  updatedTo?: Date;
}

/** A line of a cart or wishlist, priced as it would be now. */
export class AdminCartLineDto {
  @ApiPropertyOptional({
    example: 5001,
    description:
      'Only on a line of a new-catalog variant; `productId` is then 0.',
  })
  variantId?: number;

  @ApiProperty({ example: 42 })
  lineId: number;

  @ApiProperty({ example: 1003 })
  productId: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Eraser',
    description: 'Null when the product is no longer sold.',
  })
  productName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'ERS-01' })
  sku: string | null;

  @ApiProperty({ example: 'Colour: Blue' })
  attributeInfo: string;

  @ApiProperty({ example: 2 })
  quantity: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 15,
    description:
      "Today's price of one item, before discounts; null when it cannot be bought now.",
  })
  unitPrice: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 30 })
  subTotal: number | null;

  @ApiProperty({
    type: String,
    isArray: true,
    example: [],
    description: 'What would stop the line being ordered now.',
  })
  warnings: string[];

  @ApiProperty({ type: Date, example: '2026-12-03T09:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ type: Date, example: '2026-12-04T10:30:00.000Z' })
  updatedAt: Date;
}

/** One owner's cart or wishlist. */
export class AdminCartOwnerDto {
  @ApiProperty({ enum: ['customer', 'guest'] })
  ownerType: 'customer' | 'guest';

  @ApiProperty({ type: Number, nullable: true, example: 7 })
  customerId: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'jane@example.com' })
  customerEmail: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Jane Doe' })
  customerName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'a1b2…f9e8',
    description:
      "A guest's device id, shortened: the full id opens the guest's cart, so it is never shown.",
  })
  deviceIdHint: string | null;

  @ApiProperty({ example: 3, description: 'Lines in the list.' })
  lineCount: number;

  @ApiProperty({ example: 5, description: 'Items in the list.' })
  totalQuantity: number;

  @ApiProperty({
    example: 75,
    description:
      "The lines shown at today's prices, before discounts; lines that cannot be bought now count 0.",
  })
  subTotal: number;

  @ApiProperty({
    type: Date,
    nullable: true,
    example: '2026-12-04T10:30:00.000Z',
    description: 'When a line last changed; null for an empty list.',
  })
  updatedAt: Date | null;

  @ApiProperty({
    type: () => [AdminCartLineDto],
    description: `The ${MAX_OWNER_LINES} lines changed last, newest first.`,
  })
  lines: AdminCartLineDto[];
}

export class AdminCartOwnerPageDto {
  @ApiProperty({ type: () => [AdminCartOwnerDto] })
  items: AdminCartOwnerDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 42 })
  totalCount: number;

  @ApiProperty({ example: 3 })
  totalPages: number;
}

export class AdminCartOwnerPageResponseDto extends ApiSuccessResponseDto<AdminCartOwnerPageDto> {
  @ApiProperty({ example: 'Shopping carts' })
  declare message: string;

  @ApiProperty({ type: () => AdminCartOwnerPageDto })
  data: AdminCartOwnerPageDto;
}

export class AdminCartOwnerResponseDto extends ApiSuccessResponseDto<AdminCartOwnerDto> {
  @ApiProperty({ example: 'Shopping cart' })
  declare message: string;

  @ApiProperty({ type: () => AdminCartOwnerDto })
  data: AdminCartOwnerDto;
}
