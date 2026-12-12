/** Drizzle relations of the coupon tables, for the relational query API. */
import { relations } from 'drizzle-orm';
import {
  couponCategories,
  couponCustomers,
  couponProducts,
  couponRedemptionItems,
  couponRedemptions,
  coupons,
} from './coupon.js';
import { customers } from './customer.js';
import { orders } from './order.js';
import {
  catalogCategories,
  catalogProducts,
  catalogProductVariants,
} from './product-catalog.js';

export const couponsRelations = relations(coupons, ({ many }) => ({
  products: many(couponProducts),
  categories: many(couponCategories),
  customers: many(couponCustomers),
  redemptions: many(couponRedemptions),
}));

export const couponProductsRelations = relations(couponProducts, ({ one }) => ({
  coupon: one(coupons, {
    fields: [couponProducts.couponId],
    references: [coupons.id],
  }),
  product: one(catalogProducts, {
    fields: [couponProducts.productId],
    references: [catalogProducts.id],
  }),
}));

export const couponCategoriesRelations = relations(
  couponCategories,
  ({ one }) => ({
    coupon: one(coupons, {
      fields: [couponCategories.couponId],
      references: [coupons.id],
    }),
    category: one(catalogCategories, {
      fields: [couponCategories.categoryId],
      references: [catalogCategories.id],
    }),
  }),
);

export const couponCustomersRelations = relations(
  couponCustomers,
  ({ one }) => ({
    coupon: one(coupons, {
      fields: [couponCustomers.couponId],
      references: [coupons.id],
    }),
    customer: one(customers, {
      fields: [couponCustomers.customerId],
      references: [customers.customerId],
    }),
  }),
);

export const couponRedemptionsRelations = relations(
  couponRedemptions,
  ({ one, many }) => ({
    coupon: one(coupons, {
      fields: [couponRedemptions.couponId],
      references: [coupons.id],
    }),
    customer: one(customers, {
      fields: [couponRedemptions.customerId],
      references: [customers.customerId],
    }),
    order: one(orders, {
      fields: [couponRedemptions.orderId],
      references: [orders.orderId],
    }),
    items: many(couponRedemptionItems),
  }),
);

export const couponRedemptionItemsRelations = relations(
  couponRedemptionItems,
  ({ one }) => ({
    redemption: one(couponRedemptions, {
      fields: [couponRedemptionItems.redemptionId],
      references: [couponRedemptions.id],
    }),
    product: one(catalogProducts, {
      fields: [couponRedemptionItems.productId],
      references: [catalogProducts.id],
    }),
    variant: one(catalogProductVariants, {
      fields: [couponRedemptionItems.variantId],
      references: [catalogProductVariants.id],
    }),
  }),
);
