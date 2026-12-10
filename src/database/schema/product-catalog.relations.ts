/**
 * Drizzle relations of the core catalog tables, for the relational query API
 * (`drizzle(client, { schema })`). They add no constraints; the foreign keys
 * are in `product-catalog.ts`.
 */
import { relations } from 'drizzle-orm';
import {
  catalogAttributeDefinitions,
  catalogAttributeOptions,
  catalogBrands,
  catalogCategories,
  catalogCategoryAttributes,
  catalogProductAttributeValues,
  catalogProductCategories,
  catalogProductMedia,
  catalogProducts,
  catalogProductVariantAxes,
  catalogProductVariants,
  catalogVariantAttributeValues,
} from './product-catalog.js';

export const catalogBrandsRelations = relations(catalogBrands, ({ many }) => ({
  products: many(catalogProducts),
}));

export const catalogCategoriesRelations = relations(
  catalogCategories,
  ({ one, many }) => ({
    parent: one(catalogCategories, {
      fields: [catalogCategories.parentId],
      references: [catalogCategories.id],
      relationName: 'categoryTree',
    }),
    children: many(catalogCategories, { relationName: 'categoryTree' }),
    productLinks: many(catalogProductCategories),
    attributeLinks: many(catalogCategoryAttributes),
  }),
);

export const catalogProductsRelations = relations(
  catalogProducts,
  ({ one, many }) => ({
    brand: one(catalogBrands, {
      fields: [catalogProducts.brandId],
      references: [catalogBrands.id],
    }),
    categoryLinks: many(catalogProductCategories),
    media: many(catalogProductMedia),
    specifications: many(catalogProductAttributeValues),
    variantAxes: many(catalogProductVariantAxes),
    variants: many(catalogProductVariants),
  }),
);

export const catalogProductCategoriesRelations = relations(
  catalogProductCategories,
  ({ one }) => ({
    product: one(catalogProducts, {
      fields: [catalogProductCategories.productId],
      references: [catalogProducts.id],
    }),
    category: one(catalogCategories, {
      fields: [catalogProductCategories.categoryId],
      references: [catalogCategories.id],
    }),
  }),
);

export const catalogProductMediaRelations = relations(
  catalogProductMedia,
  ({ one }) => ({
    product: one(catalogProducts, {
      fields: [catalogProductMedia.productId],
      references: [catalogProducts.id],
    }),
    /** Set for a picture of one variant only. */
    variant: one(catalogProductVariants, {
      fields: [catalogProductMedia.variantId],
      references: [catalogProductVariants.id],
    }),
  }),
);

export const catalogAttributeDefinitionsRelations = relations(
  catalogAttributeDefinitions,
  ({ many }) => ({
    options: many(catalogAttributeOptions),
    categoryLinks: many(catalogCategoryAttributes),
    values: many(catalogProductAttributeValues),
  }),
);

export const catalogAttributeOptionsRelations = relations(
  catalogAttributeOptions,
  ({ one }) => ({
    attribute: one(catalogAttributeDefinitions, {
      fields: [catalogAttributeOptions.attributeId],
      references: [catalogAttributeDefinitions.id],
    }),
  }),
);

export const catalogCategoryAttributesRelations = relations(
  catalogCategoryAttributes,
  ({ one }) => ({
    category: one(catalogCategories, {
      fields: [catalogCategoryAttributes.categoryId],
      references: [catalogCategories.id],
    }),
    attribute: one(catalogAttributeDefinitions, {
      fields: [catalogCategoryAttributes.attributeId],
      references: [catalogAttributeDefinitions.id],
    }),
  }),
);

export const catalogProductAttributeValuesRelations = relations(
  catalogProductAttributeValues,
  ({ one }) => ({
    product: one(catalogProducts, {
      fields: [catalogProductAttributeValues.productId],
      references: [catalogProducts.id],
    }),
    attribute: one(catalogAttributeDefinitions, {
      fields: [catalogProductAttributeValues.attributeId],
      references: [catalogAttributeDefinitions.id],
    }),
    option: one(catalogAttributeOptions, {
      fields: [catalogProductAttributeValues.optionId],
      references: [catalogAttributeOptions.id],
    }),
  }),
);

export const catalogProductVariantsRelations = relations(
  catalogProductVariants,
  ({ one, many }) => ({
    product: one(catalogProducts, {
      fields: [catalogProductVariants.productId],
      references: [catalogProducts.id],
    }),
    attributeValues: many(catalogVariantAttributeValues),
    media: many(catalogProductMedia),
  }),
);

export const catalogProductVariantAxesRelations = relations(
  catalogProductVariantAxes,
  ({ one }) => ({
    product: one(catalogProducts, {
      fields: [catalogProductVariantAxes.productId],
      references: [catalogProducts.id],
    }),
    attribute: one(catalogAttributeDefinitions, {
      fields: [catalogProductVariantAxes.attributeId],
      references: [catalogAttributeDefinitions.id],
    }),
  }),
);

export const catalogVariantAttributeValuesRelations = relations(
  catalogVariantAttributeValues,
  ({ one }) => ({
    variant: one(catalogProductVariants, {
      fields: [catalogVariantAttributeValues.variantId],
      references: [catalogProductVariants.id],
    }),
    attribute: one(catalogAttributeDefinitions, {
      fields: [catalogVariantAttributeValues.attributeId],
      references: [catalogAttributeDefinitions.id],
    }),
    option: one(catalogAttributeOptions, {
      fields: [catalogVariantAttributeValues.optionId],
      references: [catalogAttributeOptions.id],
    }),
  }),
);
