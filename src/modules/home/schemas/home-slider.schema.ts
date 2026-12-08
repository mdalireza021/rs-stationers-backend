import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { SliderLinkType } from '../home-slider-link.js';

/**
 * A slide of the home page slider, as nopCommerce's Nivo slider: a picture
 * that may lead to a product, category, brand, topic or URL, shown while
 * published and between its dates.
 */
@Schema({ collection: 'home_sliders', timestamps: true })
export class HomeSlider {
  @Prop({ type: Number, required: true, unique: true })
  sliderId: number;

  /** An https URL. */
  @Prop({ type: String, required: true })
  pictureUrl: string;

  /** A picture for phones; the apps fall back to `pictureUrl`. */
  @Prop({ type: String, default: null })
  mobilePictureUrl: string | null;

  @Prop({ type: String, default: null })
  title: string | null;

  @Prop({
    type: String,
    enum: Object.values(SliderLinkType),
    default: SliderLinkType.None,
  })
  linkType: SliderLinkType;

  /** The product, category, brand or topic id of an item link. */
  @Prop({ type: Number, default: null })
  entityId: number | null;

  /** The address of a Url link. */
  @Prop({ type: String, default: null })
  url: string | null;

  @Prop({ type: Number, default: 0 })
  displayOrder: number;

  @Prop({ type: Boolean, default: true })
  published: boolean;

  /** Shown from then; null: from when published. */
  @Prop({ type: Date, default: null })
  startDate: Date | null;

  /** Shown until then; null: until unpublished. */
  @Prop({ type: Date, default: null })
  endDate: Date | null;

  /** Set by `timestamps`. */
  createdAt?: Date;
  updatedAt?: Date;
}

export type HomeSliderDocument = HydratedDocument<HomeSlider>;
export const HomeSliderSchema = SchemaFactory.createForClass(HomeSlider);

// The storefront reads the published slides in display order.
HomeSliderSchema.index({ published: 1, displayOrder: 1, sliderId: 1 });
