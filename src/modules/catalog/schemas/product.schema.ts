import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { products } from '../../../database/schema/catalog.js';
import { AttributeControlType } from './attribute-control-type.js';

export { AttributeControlType };

export interface ProductPicture {
  /** Unique within the product; values and combinations refer to it. */
  pictureId: number;
  imageUrl: string;

  /** Falls back to `imageUrl` when not set. */
  thumbImageUrl: string | null;

  /** Falls back to `imageUrl` when not set. */
  fullSizeImageUrl: string | null;
  title: string | null;
  alternateText: string | null;
  displayOrder: number;
}

export interface ProductSpecification {
  name: string;
  value: string;
  displayOrder: number;
}

export interface ProductAttributeValue {
  /** Unique within the product. */
  valueId: number;
  name: string;

  /** For `ColorSquares`, e.g. `#ff0000`. */
  colorRgb: string | null;

  /** Added to the base price (and old price) when this value is selected. */
  priceAdjustment: number;
  isPreSelected: boolean;

  /** A `pictureId` of the product to show when this value is selected. */
  pictureId: number | null;
  displayOrder: number;
}

export interface ProductAttribute {
  /** Unique within the product. */
  attributeId: number;
  name: string;
  controlType: AttributeControlType;
  isRequired: boolean;
  displayOrder: number;
  values: ProductAttributeValue[];
}

export interface CombinationAttribute {
  attributeId: number;
  valueId: number;
}

/**
 * One sellable variant: these values of the attributes it lists. When a
 * product has combinations, its stock is kept per combination, and attributes
 * no combination lists (extras such as gift wrapping) only change the price.
 */
export interface ProductAttributeCombination {
  attributes: CombinationAttribute[];

  /**
   * `attributes` as a key, e.g. `1:12|2:21`, set from them whenever the
   * product is validated. Lets a stock update find the combination in one
   * query.
   */
  attributesKey: string;

  /** Falls back to the product's SKU when not set. */
  sku: string | null;
  stockQuantity: number;

  /**
   * Replaces the base price plus the adjustments of the attributes the
   * combinations cover. Extras (attributes no combination lists) are still
   * added. Without `overriddenOldPrice` the variant has no old price.
   */
  overriddenPrice: number | null;

  /** Replaces the computed old price; extras are still added. */
  overriddenOldPrice: number | null;
  pictureId: number | null;
}

/**
 * A product with its combinations (rows of `product_combinations`). Reads
 * return it whole; the search vector is internal and never returned.
 */
export type Product = WithOptionalTimestamps<
  Omit<typeof products.$inferSelect, 'searchVector'>
> & {
  combinations: ProductAttributeCombination[];
};
