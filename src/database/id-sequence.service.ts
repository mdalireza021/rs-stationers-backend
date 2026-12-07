import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Counter } from './schemas/counter.schema.js';

/**
 * Named sequences in the `counters` collection. Each name is one document;
 * existing ones must keep their name (customers use `customerId`).
 */
export const ID_SEQUENCES = {
  CUSTOMER: 'customerId',
  DISTRICT: 'districtId',
  CITY: 'cityId',
  CATEGORY: 'categoryId',
  MANUFACTURER: 'manufacturerId',
  PRODUCT: 'productId',
  SHIPPING_METHOD: 'shippingMethodId',
  SHIPPING_RATE: 'shippingRateId',
  ORDER: 'orderId',
  DISCOUNT: 'discountId',
  QUEUED_EMAIL: 'queuedEmailId',
  ACTIVITY_LOG: 'activityLogId',
  TOPIC: 'topicId',
  HOME_SLIDER: 'sliderId',
  MOBILE_DEVICE: 'mobileDeviceId',
} as const;

export type IdSequenceName = (typeof ID_SEQUENCES)[keyof typeof ID_SEQUENCES];

/**
 * Hands out the public numeric ids (`customerId`, `districtId`, ...) that
 * clients see instead of MongoDB `_id`s. Atomic, so concurrent requests on
 * different serverless instances never get the same id.
 */
@Injectable()
export class IdSequenceService {
  constructor(
    @InjectModel(Counter.name) private readonly counters: Model<Counter>,
  ) {}

  /** The next id of the sequence: 1, 2, 3, ... */
  async next(name: IdSequenceName): Promise<number> {
    const counter = await this.counters
      .findOneAndUpdate(
        { _id: name },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      )
      .lean<Counter>()
      .exec();
    return counter.seq;
  }

  /**
   * The next `count` ids of the sequence in one round trip, e.g. [8, 9] for
   * 2 when 7 was the last one handed out. Empty for 0.
   */
  async reserve(name: IdSequenceName, count: number): Promise<number[]> {
    if (count <= 0) return [];
    const counter = await this.counters
      .findOneAndUpdate(
        { _id: name },
        { $inc: { seq: count } },
        { upsert: true, returnDocument: 'after' },
      )
      .lean<Counter>()
      .exec();
    const first = counter.seq - count + 1;
    return Array.from({ length: count }, (_, i) => first + i);
  }

  /**
   * Moves the sequence up to at least `value`, never down. Seed scripts that
   * insert fixed ids call it, so later `next()` calls do not hand them out
   * again.
   */
  async ensureAtLeast(name: IdSequenceName, value: number): Promise<void> {
    await this.counters
      .updateOne({ _id: name }, { $max: { seq: value } }, { upsert: true })
      .exec();
  }
}
