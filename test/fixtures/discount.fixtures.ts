import {
  DiscountLimitation,
  DiscountType,
} from '../../src/modules/discount/discount-type.js';
import type { Discount } from '../../src/modules/discount/schemas/discount.schema.js';

/** 10% off the Notebooks category (3), for anyone, without a coupon code. */
export const discountOf = (change: Partial<Discount> = {}): Discount => ({
  discountId: 1,
  name: '10% off notebooks',
  discountType: DiscountType.AssignedToCategories,
  usePercentage: true,
  discountPercentage: 10,
  discountAmount: 0,
  maximumDiscountAmount: null,
  startDate: null,
  endDate: null,
  requiresCouponCode: false,
  couponCode: null,
  discountLimitation: DiscountLimitation.Unlimited,
  limitationTimes: 1,
  usageCount: 0,
  isCumulative: false,
  productIds: [],
  categoryIds: [3],
  manufacturerIds: [],
  minimumSubTotal: null,
  customerRoles: [],
  active: true,
  ...change,
});

/** tk 100 off subtotals of tk 1,000 or more, once per customer, with WELCOME100. */
export const welcomeCoupon = (change: Partial<Discount> = {}): Discount =>
  discountOf({
    discountId: 2,
    name: 'Welcome tk 100 off',
    discountType: DiscountType.AssignedToOrderSubTotal,
    usePercentage: false,
    discountPercentage: 0,
    discountAmount: 100,
    categoryIds: [],
    requiresCouponCode: true,
    couponCode: 'WELCOME100',
    minimumSubTotal: 1000,
    discountLimitation: DiscountLimitation.NTimesPerCustomer,
    limitationTimes: 1,
    ...change,
  });
