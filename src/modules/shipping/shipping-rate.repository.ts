import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { ShippingRate } from './schemas/shipping-rate.schema.js';

/** What an administrator sets on a shipping rate. */
export type ShippingRateInput = Pick<
  ShippingRate,
  'shippingMethodId' | 'districtId' | 'cityId' | 'rate'
>;

/** Filters of the admin rate list. */
export interface ShippingRateQuery {
  shippingMethodId?: number;
  districtId?: number;
}

/** The shipping method already has a rate for this place. */
export class DuplicateShippingRateError extends Error {
  constructor(readonly input: ShippingRateInput) {
    super('The shipping method already has a rate for this place');
  }
}

const PLACE_ORDER = { shippingMethodId: 1, districtId: 1, cityId: 1 } as const;

/** MongoDB access for shipping rates. Returns plain objects. */
@Injectable()
export class ShippingRateRepository {
  constructor(
    @InjectModel(ShippingRate.name)
    private readonly rates: Model<ShippingRate>,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * The rates of these methods that could apply to the address: the city's,
   * the district's and the defaults. `rateFor` picks the most specific.
   */
  findForAddress(
    shippingMethodIds: readonly number[],
    districtId: number,
    cityId: number | null,
  ): Promise<ShippingRate[]> {
    if (shippingMethodIds.length === 0) return Promise.resolve([]);
    return this.rates
      .find({
        shippingMethodId: { $in: [...shippingMethodIds] },
        $or: [
          ...(cityId === null ? [] : [{ districtId, cityId }]),
          { districtId, cityId: null },
          { districtId: null, cityId: null },
        ],
      })
      .lean<ShippingRate[]>()
      .exec();
  }

  /** A page of rates for the admin list, by method and then place. */
  async findPage(
    query: ShippingRateQuery,
    page: PageRequest,
  ): Promise<Page<ShippingRate>> {
    const filter: QueryFilter<ShippingRate> = {};
    if (query.shippingMethodId !== undefined) {
      filter.shippingMethodId = query.shippingMethodId;
    }
    if (query.districtId !== undefined) filter.districtId = query.districtId;

    const [items, totalCount] = await Promise.all([
      this.rates
        .find(filter)
        .sort(PLACE_ORDER)
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<ShippingRate[]>()
        .exec(),
      this.rates.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }

  findById(shippingRateId: number): Promise<ShippingRate | null> {
    return this.rates.findOne({ shippingRateId }).lean<ShippingRate>().exec();
  }

  /** @throws DuplicateShippingRateError when the place already has a rate. */
  async create(input: ShippingRateInput): Promise<ShippingRate> {
    const shippingRateId = await this.ids.next(ID_SEQUENCES.SHIPPING_RATE);
    try {
      const created = await this.rates.create({ ...input, shippingRateId });
      return created.toObject<ShippingRate>();
    } catch (error) {
      throw this.duplicateOr(error, input);
    }
  }

  /**
   * Replaces the rate; null when there is no such rate.
   * @throws DuplicateShippingRateError when another rate has the place.
   */
  async update(
    shippingRateId: number,
    input: ShippingRateInput,
  ): Promise<ShippingRate | null> {
    try {
      return await this.rates
        .findOneAndUpdate(
          { shippingRateId },
          { $set: input },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<ShippingRate>()
        .exec();
    } catch (error) {
      throw this.duplicateOr(error, input);
    }
  }

  /**
   * Gives each district this district-wide rate of the method, creating the
   * rate or replacing its amount, and returns them by district. Safe to
   * repeat and to run at the same time as another request.
   */
  async upsertDistrictRates(
    shippingMethodId: number,
    districtIds: readonly number[],
    rate: number,
  ): Promise<ShippingRate[]> {
    // Used only by the rates that are new; the gaps this leaves are harmless.
    const ids = await this.ids.reserve(
      ID_SEQUENCES.SHIPPING_RATE,
      districtIds.length,
    );
    await this.rates.bulkWrite(
      districtIds.map((districtId, index) => ({
        updateOne: {
          filter: { shippingMethodId, districtId, cityId: null },
          update: {
            $set: { rate },
            $setOnInsert: { shippingRateId: ids[index] },
          },
          upsert: true,
        },
      })),
    );
    return this.rates
      .find({
        shippingMethodId,
        districtId: { $in: [...districtIds] },
        cityId: null,
      })
      .sort(PLACE_ORDER)
      .lean<ShippingRate[]>()
      .exec();
  }

  /** Deletes the method's city rates in these districts; returns how many. */
  async deleteCityRates(
    shippingMethodId: number,
    districtIds: readonly number[],
  ): Promise<number> {
    const result = await this.rates
      .deleteMany({
        shippingMethodId,
        districtId: { $in: [...districtIds] },
        cityId: { $ne: null },
      })
      .exec();
    return result.deletedCount;
  }

  /** Deletes the rate; false when there is no such rate. */
  async delete(shippingRateId: number): Promise<boolean> {
    const result = await this.rates.deleteOne({ shippingRateId }).exec();
    return result.deletedCount > 0;
  }

  /** How many rates, of any method, are for the district or the city. */
  countForPlace(
    place: { districtId: number } | { cityId: number },
  ): Promise<number> {
    return this.rates.countDocuments(place).exec();
  }

  /** Deletes every rate of a method; returns how many. */
  async deleteByMethod(shippingMethodId: number): Promise<number> {
    const result = await this.rates.deleteMany({ shippingMethodId }).exec();
    return result.deletedCount;
  }

  private duplicateOr(error: unknown, input: ShippingRateInput): unknown {
    return isDuplicateKeyOn(error, 'shippingMethodId')
      ? new DuplicateShippingRateError(input)
      : error;
  }
}
