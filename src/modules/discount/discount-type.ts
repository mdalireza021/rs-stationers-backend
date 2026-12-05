/**
 * What a discount reduces, as nopCommerce's discount types. Product
 * discounts lower the unit price of the products they target; the others
 * reduce one part of the order.
 */
export enum DiscountType {
  /** The order total: subtotal, shipping and payment fee together. */
  AssignedToOrderTotal = 'AssignedToOrderTotal',
  /** The products listed in `productIds`. */
  AssignedToSkus = 'AssignedToSkus',
  /** The products in the categories listed in `categoryIds`. */
  AssignedToCategories = 'AssignedToCategories',
  /** The products of the brands listed in `manufacturerIds`. */
  AssignedToManufacturers = 'AssignedToManufacturers',
  /** The shipping charge. */
  AssignedToShipping = 'AssignedToShipping',
  /** The subtotal: what the products cost together. */
  AssignedToOrderSubTotal = 'AssignedToOrderSubTotal',
}

/** Types that lower the price of products. */
export const PRODUCT_DISCOUNT_TYPES: readonly DiscountType[] = [
  DiscountType.AssignedToSkus,
  DiscountType.AssignedToCategories,
  DiscountType.AssignedToManufacturers,
];

export const isProductDiscountType = (type: DiscountType): boolean =>
  PRODUCT_DISCOUNT_TYPES.includes(type);

/** How often a discount may be used, as nopCommerce's limitation types. */
export enum DiscountLimitation {
  Unlimited = 'Unlimited',
  /** `limitationTimes` orders in all. */
  NTimesOnly = 'NTimesOnly',
  /** `limitationTimes` orders per customer; guests cannot use it. */
  NTimesPerCustomer = 'NTimesPerCustomer',
}
