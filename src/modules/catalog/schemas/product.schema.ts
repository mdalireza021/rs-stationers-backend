import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { attributeValueKey } from '../attribute-key.js';
import { productIntegrityErrors } from '../product-integrity.js';
import { AttributeControlType } from './attribute-control-type.js';

export { AttributeControlType };

@Schema({ _id: false })
export class ProductPicture {
  /** Unique within the product; values and combinations refer to it. */
  @Prop({ type: Number, required: true })
  pictureId: number;

  @Prop({ type: String, required: true, trim: true })
  imageUrl: string;

  /** Falls back to `imageUrl` when not set. */
  @Prop({ type: String, default: null, trim: true })
  thumbImageUrl: string | null;

  /** Falls back to `imageUrl` when not set. */
  @Prop({ type: String, default: null, trim: true })
  fullSizeImageUrl: string | null;

  @Prop({ type: String, default: null, trim: true })
  title: string | null;

  @Prop({ type: String, default: null, trim: true })
  alternateText: string | null;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;
}

@Schema({ _id: false })
export class ProductSpecification {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true, trim: true })
  value: string;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;
}

@Schema({ _id: false })
export class ProductAttributeValue {
  /** Unique within the product. */
  @Prop({ type: Number, required: true })
  valueId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  /** For `ColorSquares`, e.g. `#ff0000`. */
  @Prop({ type: String, default: null, trim: true })
  colorRgb: string | null;

  /** Added to the base price (and old price) when this value is selected. */
  @Prop({ type: Number, default: 0 })
  priceAdjustment: number;

  @Prop({ type: Boolean, default: false })
  isPreSelected: boolean;

  /** A `pictureId` of the product to show when this value is selected. */
  @Prop({ type: Number, default: null })
  pictureId: number | null;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;
}

export const ProductAttributeValueSchema = SchemaFactory.createForClass(
  ProductAttributeValue,
);

@Schema({ _id: false })
export class ProductAttribute {
  /** Unique within the product. */
  @Prop({ type: Number, required: true })
  attributeId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({
    type: String,
    enum: Object.values(AttributeControlType),
    default: AttributeControlType.DropdownList,
  })
  controlType: AttributeControlType;

  @Prop({ type: Boolean, default: false })
  isRequired: boolean;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;

  @Prop({ type: [ProductAttributeValueSchema], default: [] })
  values: ProductAttributeValue[];
}

@Schema({ _id: false })
export class CombinationAttribute {
  @Prop({ type: Number, required: true })
  attributeId: number;

  @Prop({ type: Number, required: true })
  valueId: number;
}

export const CombinationAttributeSchema =
  SchemaFactory.createForClass(CombinationAttribute);

/**
 * One sellable variant: these values of the attributes it lists. When a
 * product has combinations, its stock is kept per combination, and attributes
 * no combination lists (extras such as gift wrapping) only change the price.
 */
@Schema({ _id: false })
export class ProductAttributeCombination {
  @Prop({ type: [CombinationAttributeSchema], default: [] })
  attributes: CombinationAttribute[];

  /**
   * `attributes` as a key, e.g. `1:12|2:21`, set from them whenever the
   * product is validated. Lets a stock update find the combination in one
   * query.
   */
  @Prop({ type: String, default: '' })
  attributesKey: string;

  /** Falls back to the product's SKU when not set. */
  @Prop({ type: String, default: null, trim: true })
  sku: string | null;

  @Prop({ type: Number, default: 0, min: 0 })
  stockQuantity: number;

  /**
   * Replaces the base price plus the adjustments of the attributes the
   * combinations cover. Extras (attributes no combination lists) are still
   * added. Without `overriddenOldPrice` the variant has no old price.
   */
  @Prop({ type: Number, default: null, min: 0 })
  overriddenPrice: number | null;

  /** Replaces the computed old price; extras are still added. */
  @Prop({ type: Number, default: null, min: 0 })
  overriddenOldPrice: number | null;

  @Prop({ type: Number, default: null })
  pictureId: number | null;
}

@Schema({ collection: 'products', timestamps: true })
export class Product {
  /** Public numeric id, used in URLs and carts. */
  @Prop({ type: Number, required: true, unique: true })
  productId: number;

  /** URL slug for the website, e.g. `classic-canvas-sneaker`. */
  @Prop({
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  })
  seName: string;

  @Prop({ type: Boolean, default: true })
  published: boolean;

  /**
   * Soft delete: hidden from the store and the admin lists, but kept, since
   * carts and orders refer to it.
   */
  @Prop({ type: Boolean, default: false })
  deleted: boolean;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, default: null })
  shortDescription: string | null;

  /** HTML. */
  @Prop({ type: String, default: null })
  fullDescription: string | null;

  @Prop({ type: String, default: null, trim: true })
  sku: string | null;

  @Prop({ type: Number, required: true, min: 0 })
  price: number;

  /** The price before the discount, shown struck through. */
  @Prop({ type: Number, default: null, min: 0 })
  oldPrice: number | null;

  /** Stock of a product without attribute combinations. */
  @Prop({ type: Number, default: 0, min: 0 })
  stockQuantity: number;

  @Prop({ type: Number, default: 1, min: 1 })
  orderMinimumQuantity: number;

  @Prop({ type: Number, default: 10000, min: 1 })
  orderMaximumQuantity: number;

  @Prop({ type: Boolean, default: false })
  disableBuyButton: boolean;

  @Prop({ type: Boolean, default: false })
  isFreeShipping: boolean;

  /** Delivery estimate shown to customers, e.g. `2-3 days`. */
  @Prop({ type: String, default: null, trim: true })
  deliveryDate: string | null;

  @Prop({ type: [SchemaFactory.createForClass(ProductPicture)], default: [] })
  pictures: ProductPicture[];

  @Prop({ type: [Number], default: [] })
  manufacturerIds: number[];

  /** The categories the product is listed in. */
  @Prop({ type: [Number], default: [] })
  categoryIds: number[];

  /** Listed among the featured products on the home page. */
  @Prop({ type: Boolean, default: false })
  showOnHomepage: boolean;

  /** Shown with a "new" badge in product lists. */
  @Prop({ type: Boolean, default: false })
  markAsNew: boolean;

  /** Position in category and brand lists, lowest first. */
  @Prop({ type: Number, default: 0 })
  displayOrder: number;

  @Prop({
    type: [SchemaFactory.createForClass(ProductSpecification)],
    default: [],
  })
  specifications: ProductSpecification[];

  @Prop({ type: [String], default: [] })
  tags: string[];

  @Prop({
    type: [SchemaFactory.createForClass(ProductAttribute)],
    default: [],
  })
  attributes: ProductAttribute[];

  @Prop({
    type: [SchemaFactory.createForClass(ProductAttributeCombination)],
    default: [],
  })
  combinations: ProductAttributeCombination[];

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);

// Keys each combination by its values, then rejects products whose page would
// fail or that could never be bought. Runs on `validate()`, `create()` and
// `save()`, not on query updates: write whole products through documents.
ProductSchema.pre('validate', function (this: ProductDocument) {
  for (const combination of this.combinations) {
    combination.attributesKey = attributeValueKey(combination.attributes);
  }
  const errors = productIntegrityErrors(this);
  if (errors.length > 0) this.invalidate('attributes', errors.join('; '));
});

// Catalog search: names weigh most, then SKUs and tags.
ProductSchema.index(
  { name: 'text', sku: 'text', tags: 'text', shortDescription: 'text' },
  {
    name: 'product_text',
    weights: { name: 10, sku: 8, tags: 4, shortDescription: 1 },
  },
);
ProductSchema.index({ categoryIds: 1 });
ProductSchema.index({ manufacturerIds: 1 });
ProductSchema.index({ price: 1 });
ProductSchema.index({ showOnHomepage: 1 });
