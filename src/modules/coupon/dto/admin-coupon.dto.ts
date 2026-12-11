import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  OmitType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { AdminPageQueryDto } from '../../../common/dto/admin-page-query.dto.js';
import { ApiSuccessResponseDto } from '../../../common/dto/api-response.dto.js';
import { MAX_ID } from '../../../common/pipes/parse-positive-int.pipe.js';
import { DayBoundaryDate } from '../../../common/utils/day-boundary.util.js';
import {
  COUPON_APPLICABILITY_SCOPES,
  COUPON_DISCOUNT_TYPES,
  COUPON_REDEMPTION_STATUSES,
  COUPON_STATUSES,
  type CouponApplicabilityScope,
  type CouponDiscountType,
  type CouponRedemptionStatus,
  type CouponStatus,
} from '../../../database/schema/coupon.js';
import { MONEY_PATTERN } from '../../variant-pricing/money.js';
import {
  CUSTOMER_ELIGIBILITIES,
  type CustomerEligibility,
} from '../coupon-rules.js';

const MAX_LIST = 500;
const SAVED_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE'] as const;
const SWITCH_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export const COUPON_SORTS = [
  'createdAt',
  'code',
  'name',
  'startsAt',
  'expiresAt',
  'usageCount',
] as const;
export const COUPON_VALIDITIES = ['UPCOMING', 'CURRENT', 'EXPIRED'] as const;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const money = (field: string) => ({
  message: `${field} must be an amount such as "150" or "99.50"`,
});

/** May be left out, but not sent as null. */
const Omittable = (): PropertyDecorator =>
  ValidateIf((_, value) => value !== undefined);

/** A list of distinct public ids. */
const Ids = (): PropertyDecorator => (target, key) => {
  for (const decorate of [
    IsOptional(),
    IsArray(),
    ArrayMaxSize(MAX_LIST),
    ArrayUnique(),
    IsInt({ each: true }),
    Min(1, { each: true }),
    Max(MAX_ID, { each: true }),
  ]) {
    decorate(target, key);
  }
};

/** Body of `POST /admin/coupons`. */
export class CreateCouponDto {
  @ApiProperty({
    example: 'EID25',
    description:
      '3 to 50 letters, digits, - or _. Matched ignoring case, and never reused.',
  })
  @Transform(trim)
  @Matches(/^[A-Za-z0-9_-]{3,50}$/, {
    message: 'code must be 3 to 50 letters, digits, - or _',
  })
  code: string;

  @ApiProperty({ example: 'Eid sale', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({ enum: COUPON_DISCOUNT_TYPES })
  @IsIn(COUPON_DISCOUNT_TYPES)
  discountType: CouponDiscountType;

  @Omittable()
  @ApiPropertyOptional({
    type: String,
    example: '10',
    description: 'A percentage or a taka amount; left out for free shipping.',
  })
  @Matches(MONEY_PATTERN, money('discountValue'))
  discountValue?: string;

  @Omittable()
  @ApiPropertyOptional({ type: String, example: '500.00', default: '0' })
  @Matches(MONEY_PATTERN, money('minimumOrderAmount'))
  minimumOrderAmount?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '200.00',
    description: 'Percentage coupons only; null for no cap.',
  })
  @IsOptional()
  @Matches(MONEY_PATTERN, money('maximumDiscountAmount'))
  maximumDiscountAmount?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2026-12-01',
    description: 'A date alone is that whole day in Dhaka.',
  })
  @IsOptional()
  @DayBoundaryDate('start')
  @IsDate()
  startsAt?: Date | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-12-31' })
  @IsOptional()
  @DayBoundaryDate('end')
  @IsDate()
  expiresAt?: Date | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  totalUsageLimit?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  perCustomerUsageLimit?: number | null;

  @Omittable()
  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  firstOrderOnly?: boolean;

  @Omittable()
  @ApiPropertyOptional({
    enum: COUPON_APPLICABILITY_SCOPES,
    default: 'ALL_PRODUCTS',
  })
  @IsIn(COUPON_APPLICABILITY_SCOPES)
  applicabilityScope?: CouponApplicabilityScope;

  @ApiPropertyOptional({
    type: [Number],
    description: 'New-catalog `productId`s.',
  })
  @Ids()
  productIds?: number[];

  @ApiPropertyOptional({
    type: [Number],
    description: 'New-catalog `categoryId`s; subcategories are included.',
  })
  @Ids()
  categoryIds?: number[];

  @Omittable()
  @ApiPropertyOptional({
    enum: CUSTOMER_ELIGIBILITIES,
    default: 'ALL_CUSTOMERS',
  })
  @IsIn(CUSTOMER_ELIGIBILITIES)
  customerEligibility?: CustomerEligibility;

  @ApiPropertyOptional({ type: [Number] })
  @Ids()
  customerIds?: number[];

  @Omittable()
  @ApiPropertyOptional({
    default: false,
    description: 'Stacking is not supported: only false.',
  })
  @IsIn([false], { message: 'isStackable must be false: coupons do not stack' })
  isStackable?: boolean;

  @Omittable()
  @ApiPropertyOptional({
    default: false,
    description:
      'Listed to customers in the storefront apps. A coupon that is not still works when its code is typed.',
  })
  @IsBoolean()
  isPublic?: boolean;

  @Omittable()
  @ApiPropertyOptional({ enum: SAVED_STATUSES, default: 'DRAFT' })
  @IsIn(SAVED_STATUSES)
  status?: CouponStatus;
}

/**
 * Body of `PATCH /admin/coupons/:id`: only what changes. A list replaces the
 * whole list.
 */
export class UpdateCouponDto extends PartialType(
  OmitType(CreateCouponDto, ['status'] as const),
  { skipNullProperties: false },
) {}

/** Body of `PATCH /admin/coupons/:id/status`. */
export class CouponStatusDto {
  @ApiProperty({ enum: SWITCH_STATUSES })
  @IsIn(SWITCH_STATUSES)
  status: (typeof SWITCH_STATUSES)[number];
}

export class CouponListQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ description: 'Part of the code or the name.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: COUPON_STATUSES,
    description: 'Archived coupons are listed only with `ARCHIVED`.',
  })
  @IsOptional()
  @IsIn(COUPON_STATUSES)
  status?: CouponStatus;

  @ApiPropertyOptional({ enum: COUPON_DISCOUNT_TYPES })
  @IsOptional()
  @IsIn(COUPON_DISCOUNT_TYPES)
  discountType?: CouponDiscountType;

  @ApiPropertyOptional({ enum: COUPON_APPLICABILITY_SCOPES })
  @IsOptional()
  @IsIn(COUPON_APPLICABILITY_SCOPES)
  applicabilityScope?: CouponApplicabilityScope;

  @ApiPropertyOptional({ enum: COUPON_VALIDITIES })
  @IsOptional()
  @IsIn(COUPON_VALIDITIES)
  validity?: (typeof COUPON_VALIDITIES)[number];

  @ApiPropertyOptional({ enum: COUPON_SORTS, default: 'createdAt' })
  @IsOptional()
  @IsIn(COUPON_SORTS)
  sortBy?: (typeof COUPON_SORTS)[number];

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class RedemptionListQueryDto extends AdminPageQueryDto {
  @ApiPropertyOptional({ enum: COUPON_REDEMPTION_STATUSES })
  @IsOptional()
  @IsIn(COUPON_REDEMPTION_STATUSES)
  status?: CouponRedemptionStatus;
}

// Responses.

export class CouponSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: COUPON_DISCOUNT_TYPES })
  discountType: CouponDiscountType;
  @ApiProperty({ example: '10.00' }) discountValue: string;
  @ApiProperty({ example: 'BDT' }) currency: string;
  @ApiProperty({ example: '0.00' }) minimumOrderAmount: string;
  @ApiProperty({ type: String, nullable: true })
  maximumDiscountAmount: string | null;
  @ApiProperty({ type: Date, nullable: true }) startsAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) expiresAt: Date | null;
  @ApiProperty({ type: Number, nullable: true })
  totalUsageLimit: number | null;
  @ApiProperty({ type: Number, nullable: true })
  perCustomerUsageLimit: number | null;
  @ApiProperty() firstOrderOnly: boolean;
  @ApiProperty({ enum: COUPON_APPLICABILITY_SCOPES })
  applicabilityScope: CouponApplicabilityScope;
  @ApiProperty({ enum: COUPON_STATUSES }) status: CouponStatus;
  @ApiProperty() isStackable: boolean;
  @ApiProperty() isPublic: boolean;
  @ApiProperty({ description: 'Uses reserved or redeemed now.' })
  usageCount: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class CouponTargetDto {
  @ApiProperty({ description: 'The public id.' }) id: number;
  @ApiProperty() name: string;
}

export class CouponCustomerDto extends CouponTargetDto {
  @ApiProperty({ type: String, nullable: true }) email: string | null;
}

export class CouponDetailsDto extends CouponSummaryDto {
  @ApiProperty({ type: String, nullable: true }) description: string | null;
  @ApiProperty({ type: () => [CouponTargetDto] }) products: CouponTargetDto[];
  @ApiProperty({ type: () => [CouponTargetDto] })
  categories: CouponTargetDto[];
  @ApiProperty({ enum: CUSTOMER_ELIGIBILITIES })
  customerEligibility: CustomerEligibility;
  @ApiProperty({ type: () => [CouponCustomerDto] })
  customers: CouponCustomerDto[];
  @ApiProperty({ type: Number, nullable: true }) createdBy: number | null;
  @ApiProperty({ type: Number, nullable: true }) updatedBy: number | null;
  @ApiProperty({ type: Date, nullable: true }) archivedAt: Date | null;
}

class PageDto {
  @ApiProperty() pageNumber: number;
  @ApiProperty() pageSize: number;
  @ApiProperty() totalCount: number;
  @ApiProperty() totalPages: number;
}

export class CouponPageDto extends PageDto {
  @ApiProperty({ type: () => [CouponSummaryDto] })
  items: CouponSummaryDto[];
}

export class CouponPageResponseDto extends ApiSuccessResponseDto<CouponPageDto> {
  @ApiProperty({ type: () => CouponPageDto }) data: CouponPageDto;
}

export class CouponResponseDto extends ApiSuccessResponseDto<CouponDetailsDto> {
  @ApiProperty({ type: () => CouponDetailsDto }) data: CouponDetailsDto;
}

export class RedemptionLineDto {
  @ApiProperty({ description: "The line's index in the order's items." })
  lineNumber: number;
  @ApiProperty() productId: number;
  @ApiProperty() variantId: number;
  @ApiProperty() quantity: number;
  @ApiProperty({ example: '200.00' }) lineSubtotal: string;
  @ApiProperty({ example: '20.00' }) discountAmount: string;
}

export class RedemptionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() orderId: number;
  @ApiProperty({ example: 'RS-000001' }) orderNumber: string;
  @ApiProperty({ description: 'What the order costs, in taka.' })
  orderTotal: number;
  @ApiProperty({ type: () => CouponCustomerDto }) customer: CouponCustomerDto;
  @ApiProperty({ enum: COUPON_REDEMPTION_STATUSES })
  status: CouponRedemptionStatus;
  @ApiProperty({ description: 'The code when the order was placed.' })
  couponCode: string;
  @ApiProperty({ enum: COUPON_DISCOUNT_TYPES })
  discountType: CouponDiscountType;
  @ApiProperty({ example: '45.05' }) discountAmount: string;
  @ApiProperty({ example: '0.00' }) shippingDiscountAmount: string;
  @ApiProperty({ example: 'BDT' }) currency: string;
  @ApiProperty() reservedAt: Date;
  @ApiProperty({ type: Date, nullable: true }) redeemedAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) expiresAt: Date | null;
  @ApiProperty({ type: () => [RedemptionLineDto] }) lines: RedemptionLineDto[];
}

export class RedemptionPageDto extends PageDto {
  @ApiProperty({ type: () => [RedemptionDto] }) items: RedemptionDto[];
}

export class CouponStatisticsDto {
  @ApiProperty() reserved: number;
  @ApiProperty() redeemed: number;
  @ApiProperty() released: number;
  @ApiProperty() expired: number;
  @ApiProperty({ description: 'Uses counted against the limits now.' })
  usageCount: number;
  @ApiProperty({ type: Number, nullable: true })
  totalUsageLimit: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Null: no limit.' })
  remainingUses: number | null;
  @ApiProperty({ description: 'Distinct customers among the current uses.' })
  customerCount: number;
  @ApiProperty({ example: '90.10' }) redeemedDiscountTotal: string;
  @ApiProperty({ example: '60.00' }) redeemedShippingDiscountTotal: string;
  @ApiProperty({ example: '45.05' }) reservedDiscountTotal: string;
  @ApiProperty({ example: '0.00' }) reservedShippingDiscountTotal: string;
  @ApiProperty({ type: Date, nullable: true }) lastRedeemedAt: Date | null;
}

export class RedemptionPageResponseDto extends ApiSuccessResponseDto<RedemptionPageDto> {
  @ApiProperty({ type: () => RedemptionPageDto }) data: RedemptionPageDto;
}

export class CouponStatisticsResponseDto extends ApiSuccessResponseDto<CouponStatisticsDto> {
  @ApiProperty({ type: () => CouponStatisticsDto }) data: CouponStatisticsDto;
}
