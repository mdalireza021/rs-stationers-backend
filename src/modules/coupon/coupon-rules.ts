/** The rules of a coupon's configuration that span several of its fields. */
import type {
  CouponApplicabilityScope,
  CouponDiscountType,
  CouponStatus,
} from '../../database/schema/coupon.js';
import { toMinor } from '../variant-pricing/money.js';

export const CUSTOMER_ELIGIBILITIES = [
  'ALL_CUSTOMERS',
  'SPECIFIC_CUSTOMERS',
] as const;
export type CustomerEligibility = (typeof CUSTOMER_ELIGIBILITIES)[number];

/** A coupon as it is about to be saved. Lists hold public ids. */
export interface CouponDraft {
  code: string;
  name: string;
  description: string | null;
  discountType: CouponDiscountType;
  discountValue: string;
  minimumOrderAmount: string;
  maximumDiscountAmount: string | null;
  startsAt: Date | null;
  expiresAt: Date | null;
  totalUsageLimit: number | null;
  perCustomerUsageLimit: number | null;
  firstOrderOnly: boolean;
  applicabilityScope: CouponApplicabilityScope;
  productIds: number[];
  categoryIds: number[];
  customerEligibility: CustomerEligibility;
  customerIds: number[];
  status: CouponStatus;
  isPublic: boolean;
}

/** Every rule the draft breaks; empty when it can be saved. */
export function couponProblems(draft: CouponDraft): string[] {
  const problems: string[] = [];
  const value = toMinor(draft.discountValue);
  const percentage = draft.discountType === 'PERCENTAGE';

  if (percentage && (value <= 0n || value > 100_00n)) {
    problems.push('discountValue must be above 0 and at most 100 percent');
  }
  if (draft.discountType === 'FIXED_AMOUNT' && value <= 0n) {
    problems.push('discountValue must be above 0');
  }
  if (draft.discountType === 'FREE_SHIPPING' && value !== 0n) {
    problems.push('discountValue must be 0 or left out for free shipping');
  }
  const cap = draft.maximumDiscountAmount;
  if (cap !== null && !percentage) {
    problems.push('maximumDiscountAmount is only for percentage coupons');
  } else if (cap !== null && toMinor(cap) <= 0n) {
    problems.push('maximumDiscountAmount must be above 0');
  }
  if (draft.startsAt && draft.expiresAt && draft.expiresAt <= draft.startsAt) {
    problems.push('expiresAt must be after startsAt');
  }
  const { totalUsageLimit: total, perCustomerUsageLimit: each } = draft;
  if (total !== null && each !== null && each > total) {
    problems.push('perCustomerUsageLimit cannot exceed totalUsageLimit');
  }

  const list = (
    field: string,
    ids: number[],
    wanted: boolean,
    when: string,
  ) => {
    if (wanted && ids.length === 0) {
      problems.push(`${field} needs at least one id when ${when}`);
    }
    if (!wanted && ids.length > 0) {
      problems.push(`${field} is only for ${when}`);
    }
  };
  list(
    'productIds',
    draft.productIds,
    draft.applicabilityScope === 'SPECIFIC_PRODUCTS',
    'applicabilityScope is SPECIFIC_PRODUCTS',
  );
  list(
    'categoryIds',
    draft.categoryIds,
    draft.applicabilityScope === 'SPECIFIC_CATEGORIES',
    'applicabilityScope is SPECIFIC_CATEGORIES',
  );
  list(
    'customerIds',
    draft.customerIds,
    draft.customerEligibility === 'SPECIFIC_CUSTOMERS',
    'customerEligibility is SPECIFIC_CUSTOMERS',
  );
  return problems;
}
