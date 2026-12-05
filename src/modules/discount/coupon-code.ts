/** How many coupon codes a cart may have applied at once. */
export const MAX_APPLIED_COUPON_CODES = 5;

/** What a coupon code may be made of: letters, digits, `-` and `_`. */
export const COUPON_CODE_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;

export const COUPON_CODE_RULE = '1 to 50 letters, digits, - or _';

/** Coupon codes are kept and compared in upper case, so `save10` is `SAVE10`. */
export const normalizeCouponCode = (code: string): string =>
  code.trim().toUpperCase();
