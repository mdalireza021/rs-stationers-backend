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
