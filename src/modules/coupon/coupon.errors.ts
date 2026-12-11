import { HttpException, HttpStatus } from '@nestjs/common';

/** Codes clients branch on: `ErrorCode` (storefront) or `code` (admin). */
export const CouponErrorCode = {
  NotFound: 'COUPON_NOT_FOUND',
  Inactive: 'COUPON_INACTIVE',
  NotStarted: 'COUPON_NOT_STARTED',
  Expired: 'COUPON_EXPIRED',
  UsageLimitReached: 'COUPON_USAGE_LIMIT_REACHED',
  CustomerUsageLimitReached: 'COUPON_CUSTOMER_USAGE_LIMIT_REACHED',
  MinimumOrderNotMet: 'COUPON_MINIMUM_ORDER_NOT_MET',
  AlreadyUsed: 'COUPON_ALREADY_USED',
  NotApplicable: 'COUPON_NOT_APPLICABLE',
  CustomerNotEligible: 'COUPON_CUSTOMER_NOT_ELIGIBLE',
  ProductNotEligible: 'COUPON_PRODUCT_NOT_ELIGIBLE',
} as const;

export type CouponErrorCode =
  (typeof CouponErrorCode)[keyof typeof CouponErrorCode];

const Code = CouponErrorCode;

const ERRORS: Record<CouponErrorCode, [HttpStatus, string]> = {
  [Code.NotFound]: [HttpStatus.NOT_FOUND, 'Coupon not found'],
  [Code.Inactive]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'This coupon is not active',
  ],
  [Code.NotStarted]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'This coupon cannot be used yet',
  ],
  [Code.Expired]: [HttpStatus.UNPROCESSABLE_ENTITY, 'This coupon has expired'],
  [Code.UsageLimitReached]: [
    HttpStatus.CONFLICT,
    'This coupon has no uses left',
  ],
  [Code.CustomerUsageLimitReached]: [
    HttpStatus.CONFLICT,
    'You have no uses of this coupon left',
  ],
  [Code.MinimumOrderNotMet]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'The order is below this coupon’s minimum',
  ],
  [Code.AlreadyUsed]: [
    HttpStatus.CONFLICT,
    'You have already used this coupon',
  ],
  [Code.NotApplicable]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'This coupon cannot be applied to this order',
  ],
  [Code.CustomerNotEligible]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'This coupon is not available to you',
  ],
  [Code.ProductNotEligible]: [
    HttpStatus.UNPROCESSABLE_ENTITY,
    'No item in your cart qualifies for this coupon',
  ],
};

/** Why a coupon was refused, with its code, status and message. */
export class CouponException extends HttpException {
  constructor(
    readonly code: CouponErrorCode,
    detail: string,
  ) {
    const [status, message] = ERRORS[code];
    super({ message, errors: [detail], code }, status);
  }
}
