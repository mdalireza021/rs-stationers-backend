import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * A product category, as nopCommerce's. Categories form a tree through
 * `parentCategoryId`; products refer to them by `categoryId`.
 */
@Schema({ collection: 'categories', timestamps: true })
export class Category {
  @Prop({ type: Number, required: true, unique: true })
  categoryId: number;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  /** URL slug for the website, e.g. `notebooks`. */
  @Prop({
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  })
  seName: string;

  /** HTML shown on the category page. */
  @Prop({ type: String, default: null })
  description: string | null;

  /** Null for a top-level category. */
  @Prop({ type: Number, default: null })
  parentCategoryId: number | null;

  @Prop({ type: String, default: null, trim: true })
  pictureUrl: string | null;

  /** An unpublished category hides its subcategories too. */
  @Prop({ type: Boolean, default: true })
  published: boolean;

  /**
   * Soft delete: hidden from the store and the admin lists, but kept. Its
   * subcategories move up to its parent.
   */
  @Prop({ type: Boolean, default: false })
  deleted: boolean;

  /** Position among its sibling categories, lowest first. */
  @Prop({ type: Number, default: 0 })
  displayOrder: number;

  /** Listed among the home page categories. */
  @Prop({ type: Boolean, default: false })
  showOnHomepage: boolean;

  /** Shown in the website's top menu. */
  @Prop({ type: Boolean, default: true })
  includeInTopMenu: boolean;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type CategoryDocument = HydratedDocument<Category>;
export const CategorySchema = SchemaFactory.createForClass(Category);
