import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_NUMBER,
  MAX_PAGE_SIZE,
} from '../../../common/paging.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { unlessNull } from '../../../common/validators/nullable.validator.js';
import { COUPON_CODE_PATTERN, COUPON_CODE_RULE } from '../coupon-code.js';
import { DiscountLimitation, DiscountType } from '../discount-type.js';

/** Largest amount accepted, in Taka. */
const MAX_AMOUNT = 10_000_000;
const AMOUNT = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 };
/** Most products, categories or brands one discount may target. */
export const MAX_DISCOUNT_TARGETS = 1000;
const MAX_LIMITATION_TIMES = 1_000_000;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const ENUMS = {
  discountType: { enum: DiscountType, enumName: 'DiscountType' },
  discountLimitation: {
    enum: DiscountLimitation,
    enumName: 'DiscountLimitation',
  },
} as const;

/**
 * Body of `POST` and `PUT /admin/discounts[/:discountId]`. Anything left out
 * takes its default; the rules between fields are checked by the service.
 */
export class DiscountFormDto {
  @ApiProperty({ example: 'Welcome tk 100 off', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiProperty({
    ...ENUMS.discountType,
    description:
      'What it reduces: the products it targets (`AssignedToSkus`, `AssignedToCategories`, `AssignedToManufacturers`), the subtotal, shipping or the order total.',
  })
  @IsEnum(DiscountType)
  discountType: DiscountType;

  @ApiPropertyOptional({
    default: false,
    description: 'A percentage (`discountPercentage`), else a fixed amount.',
  })
  @IsOptional()
  @IsBoolean()
  usePercentage?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, default: 0, example: 10 })
  @IsOptional()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(100)
  discountPercentage?: number;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: MAX_AMOUNT,
    default: 0,
    example: 100,
    description: 'In Taka.',
  })
  @IsOptional()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  discountAmount?: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: MAX_AMOUNT,
    example: null,
    description:
      'The most a percentage discount takes off, in Taka; null for no cap.',
  })
  @IsOptional()
  @unlessNull()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  maximumDiscountAmount?: number | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
    description: 'Null: from now on.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startDate?: Date | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-12-31T23:59:59Z',
    description: 'Null: without end.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endDate?: Date | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'Only shoppers who apply `couponCode` to their cart get the discount.',
  })
  @IsOptional()
  @IsBoolean()
  requiresCouponCode?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'WELCOME100',
    description: `${COUPON_CODE_RULE}, unique; stored in upper case. Required exactly when \`requiresCouponCode\` is true.`,
  })
  @IsOptional()
  @Transform(trim)
  @unlessNull()
  @IsString()
  @Matches(COUPON_CODE_PATTERN, {
    message: `couponCode must be ${COUPON_CODE_RULE}`,
  })
  couponCode?: string | null;

  @ApiPropertyOptional({
    ...ENUMS.discountLimitation,
    default: DiscountLimitation.Unlimited,
    description:
      '`NTimesOnly`: `limitationTimes` orders in all. `NTimesPerCustomer`: `limitationTimes` orders per signed-in customer (guests cannot use it).',
  })
  @IsOptional()
  @IsEnum(DiscountLimitation)
  discountLimitation?: DiscountLimitation;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_LIMITATION_TIMES,
    default: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_LIMITATION_TIMES)
  limitationTimes?: number;

  @ApiPropertyOptional({
    default: false,
    description:
      'Cumulative discounts of the same level add up; otherwise the shopper gets the single best one.',
  })
  @IsOptional()
  @IsBoolean()
  isCumulative?: boolean;

  @ApiPropertyOptional({
    type: [Number],
    maxItems: MAX_DISCOUNT_TARGETS,
    example: [],
    description: 'The products of an `AssignedToSkus` discount.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DISCOUNT_TARGETS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  productIds?: number[];

  @ApiPropertyOptional({
    type: [Number],
    maxItems: MAX_DISCOUNT_TARGETS,
    example: [],
    description:
      'The categories of an `AssignedToCategories` discount: products in them (not in their subcategories).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DISCOUNT_TARGETS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  categoryIds?: number[];

  @ApiPropertyOptional({
    type: [Number],
    maxItems: MAX_DISCOUNT_TARGETS,
    example: [],
    description: 'The brands of an `AssignedToManufacturers` discount.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DISCOUNT_TARGETS)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(MAX_ID, { each: true })
  manufacturerIds?: number[];

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: MAX_AMOUNT,
    example: 1000,
    description:
      'The subtotal (after product discounts) the cart must reach, in Taka; null for none. Not for product discounts.',
  })
  @IsOptional()
  @unlessNull()
  @IsNumber(AMOUNT)
  @Min(0)
  @Max(MAX_AMOUNT)
  minimumSubTotal?: number | null;

  @ApiPropertyOptional({
    type: [String],
    example: [],
    description:
      'Only signed-in customers with one of these roles get it; empty for everyone.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  customerRoles?: string[];

  @ApiPropertyOptional({
    default: true,
    description: 'Inactive discounts apply to nothing.',
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class AdminDiscountDto {
  @ApiProperty({ example: 2 })
  discountId: number;

  @ApiProperty({ example: 'Welcome tk 100 off' })
  name: string;

  @ApiProperty(ENUMS.discountType)
  discountType: DiscountType;

  @ApiProperty({ example: false })
  usePercentage: boolean;

  @ApiProperty({ example: 0 })
  discountPercentage: number;

  @ApiProperty({ example: 100 })
  discountAmount: number;

  @ApiProperty({ type: Number, nullable: true, example: null })
  maximumDiscountAmount: number | null;

  @ApiProperty({ type: Date, nullable: true })
  startDate: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  endDate: Date | null;

  @ApiProperty({ example: true })
  requiresCouponCode: boolean;

  @ApiProperty({ type: String, nullable: true, example: 'WELCOME100' })
  couponCode: string | null;

  @ApiProperty(ENUMS.discountLimitation)
  discountLimitation: DiscountLimitation;

  @ApiProperty({ example: 1 })
  limitationTimes: number;

  @ApiProperty({
    example: 12,
    description:
      'Orders that used it and were not cancelled, from its usage history.',
  })
  timesUsed: number;

  @ApiProperty({ example: false })
  isCumulative: boolean;

  @ApiProperty({ type: [Number], example: [] })
  productIds: number[];

  @ApiProperty({ type: [Number], example: [] })
  categoryIds: number[];

  @ApiProperty({ type: [Number], example: [] })
  manufacturerIds: number[];

  @ApiProperty({ type: Number, nullable: true, example: 1000 })
  minimumSubTotal: number | null;

  @ApiProperty({ type: [String], example: [] })
  customerRoles: string[];

  @ApiProperty({ example: true })
  active: boolean;

  @ApiProperty({ type: Date, nullable: true })
  createdAt: Date | null;

  @ApiProperty({ type: Date, nullable: true })
  updatedAt: Date | null;
}

export class AdminDiscountResponseDto extends ApiSuccessResponseDto<AdminDiscountDto> {
  @ApiProperty({ example: 'Discount' })
  declare message: string;

  @ApiProperty({ type: () => AdminDiscountDto })
  data: AdminDiscountDto;
}

export class AdminDiscountPageDto {
  @ApiProperty({ type: () => [AdminDiscountDto] })
  items: AdminDiscountDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 3 })
  totalCount: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

export class AdminDiscountPageResponseDto extends ApiSuccessResponseDto<AdminDiscountPageDto> {
  @ApiProperty({ example: 'Discounts' })
  declare message: string;

  @ApiProperty({ type: () => AdminDiscountPageDto })
  data: AdminDiscountPageDto;
}

/** Query of `GET /admin/discounts/:discountId/usage`. */
export class AdminPageQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_NUMBER, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_NUMBER)
  pageNumber: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize: number = DEFAULT_PAGE_SIZE;
}

/** Query of `GET /admin/discounts`. */
export class AdminDiscountListQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional(ENUMS.discountType)
  @IsOptional()
  @IsEnum(DiscountType)
  discountType?: DiscountType;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  active?: 'true' | 'false';

  @ApiPropertyOptional({
    example: 'welcome',
    description: 'Part of the name or the coupon code.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  q?: string;
}

/** One order's use of a discount. */
export class AdminDiscountUsageDto {
  @ApiProperty({ example: 7 })
  orderId: number;

  @ApiProperty({ example: 'RS-000007' })
  customOrderNumber: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 5,
    description: "Null for a guest's order.",
  })
  customerId: number | null;

  @ApiProperty({ example: 100, description: 'What it took off the order.' })
  amount: number;

  @ApiProperty({ type: Date })
  createdAt: Date;
}

export class AdminDiscountUsagePageDto {
  @ApiProperty({ type: () => [AdminDiscountUsageDto] })
  items: AdminDiscountUsageDto[];

  @ApiProperty({ example: 1 })
  pageNumber: number;

  @ApiProperty({ example: 20 })
  pageSize: number;

  @ApiProperty({ example: 12 })
  totalCount: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

export class AdminDiscountUsagePageResponseDto extends ApiSuccessResponseDto<AdminDiscountUsagePageDto> {
  @ApiProperty({ example: 'Discount usage' })
  declare message: string;

  @ApiProperty({ type: () => AdminDiscountUsagePageDto })
  data: AdminDiscountUsagePageDto;
}
