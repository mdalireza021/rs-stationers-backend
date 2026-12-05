import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { HomeSlider } from './schemas/home-slider.schema.js';

/** What an administrator saves of a slide. */
export type HomeSliderInput = Omit<
  HomeSlider,
  'sliderId' | 'createdAt' | 'updatedAt'
>;

const IN_ORDER = { displayOrder: 1, sliderId: 1 } as const;

/** MongoDB access for home page slides. Returns plain objects. */
@Injectable()
export class HomeSliderRepository {
  constructor(
    @InjectModel(HomeSlider.name)
    private readonly sliders: Model<HomeSlider>,
    private readonly ids: IdSequenceService,
  ) {}

  /** Every slide, published or not, in display order. */
  findAll(): Promise<HomeSlider[]> {
    return this.sliders.find().sort(IN_ORDER).lean<HomeSlider[]>().exec();
  }

  findById(sliderId: number): Promise<HomeSlider | null> {
    return this.sliders.findOne({ sliderId }).lean<HomeSlider>().exec();
  }

  /** Up to `limit` published slides showing at `now`, in display order. */
  findShowing(now: Date, limit: number): Promise<HomeSlider[]> {
    return this.sliders
      .find({
        published: true,
        $and: [
          { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
          { $or: [{ endDate: null }, { endDate: { $gt: now } }] },
        ],
      })
      .sort(IN_ORDER)
      .limit(limit)
      .lean<HomeSlider[]>()
      .exec();
  }

  async create(input: HomeSliderInput): Promise<HomeSlider> {
    const sliderId = await this.ids.next(ID_SEQUENCES.HOME_SLIDER);
    const created = await this.sliders.create({ ...input, sliderId });
    return created.toObject<HomeSlider>();
  }

  /** Returns null when there is no such slide. */
  replace(
    sliderId: number,
    input: HomeSliderInput,
  ): Promise<HomeSlider | null> {
    return this.sliders
      .findOneAndUpdate(
        { sliderId },
        { $set: input },
        { returnDocument: 'after', runValidators: true },
      )
      .lean<HomeSlider>()
      .exec();
  }

  /** Returns whether there was such a slide. */
  async delete(sliderId: number): Promise<boolean> {
    const result = await this.sliders.deleteOne({ sliderId }).exec();
    return result.deletedCount > 0;
  }
}
