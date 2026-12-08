import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/** System names compare without case, as administrators and apps type them. */
export const SYSTEM_NAME_COLLATION = { locale: 'en', strength: 2 } as const;

/**
 * A content page, as nopCommerce's topics: About us, the privacy notice,
 * shipping information and so on. The site shows it at `/page/<seName>`;
 * the apps find it by its system name.
 */
@Schema({ collection: 'topics', timestamps: true })
export class Topic {
  @Prop({ type: Number, required: true, unique: true })
  topicId: number;

  /** How apps and code find the topic, e.g. `AboutUs`. Unique, ignoring case. */
  @Prop({ type: String, required: true, trim: true })
  systemName: string;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  /** HTML, sanitized when saved. */
  @Prop({ type: String, default: '' })
  body: string;

  /** The page is `/page/<seName>`. Unique among topics only. */
  @Prop({ type: String, required: true, unique: true })
  seName: string;

  /** Unpublished topics are hidden from customers. */
  @Prop({ type: Boolean, default: true })
  published: boolean;

  @Prop({ type: Boolean, default: false })
  includeInFooter: boolean;

  @Prop({ type: Boolean, default: false })
  includeInTopMenu: boolean;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;

  @Prop({ type: String, default: null })
  metaTitle: string | null;

  @Prop({ type: String, default: null })
  metaDescription: string | null;

  @Prop({ type: String, default: null })
  metaKeywords: string | null;

  /**
   * A topic the store relies on (seeded): it cannot be deleted, and its
   * system name cannot change.
   */
  @Prop({ type: Boolean, default: false })
  system: boolean;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type TopicDocument = HydratedDocument<Topic>;
export const TopicSchema = SchemaFactory.createForClass(Topic);

TopicSchema.index(
  { systemName: 1 },
  { unique: true, collation: SYSTEM_NAME_COLLATION, name: 'systemName_unique' },
);
