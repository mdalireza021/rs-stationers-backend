import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { DiscountLimitation, type DiscountType } from './discount-type.js';
import { Discount } from './schemas/discount.schema.js';

/** What an administrator sets on a discount. */
export type DiscountInput = Omit<
  Discount,
  'discountId' | 'usageCount' | 'createdAt' | 'updatedAt'
>;

/** Filters of the admin discount list. */
export interface DiscountQuery {
  discountType?: DiscountType;
  active?: boolean;
  /** Part of the name or the coupon code. */
  q?: string;
}

/** Another discount has the coupon code. */
export class DuplicateCouponCodeError extends Error {
  constructor(readonly couponCode: string) {
    super(`Coupon code ${couponCode} is taken`);
  }
}

/** MongoDB access for discounts. Returns plain objects. */
@Injectable()
export class DiscountRepository {
  constructor(
    @InjectModel(Discount.name) private readonly discounts: Model<Discount>,
    private readonly ids: IdSequenceService,
  ) {}

  /** The active discounts whose dates include `now`. */
  findCurrent(now: Date): Promise<Discount[]> {
    return this.discounts
      .find({
        active: true,
        $and: [
          { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
          { $or: [{ endDate: null }, { endDate: { $gte: now } }] },
        ],
      })
      .sort({ discountId: 1 })
      .lean<Discount[]>()
      .exec();
  }

  /** The discounts with these coupon codes, whatever their state. */
  findByCouponCodes(couponCodes: readonly string[]): Promise<Discount[]> {
    if (couponCodes.length === 0) return Promise.resolve([]);
    return this.discounts
      .find({ couponCode: { $in: [...couponCodes] } })
      .lean<Discount[]>()
      .exec();
  }

  findByIds(
    discountIds: readonly number[],
    session?: ClientSession,
  ): Promise<Discount[]> {
    if (discountIds.length === 0) return Promise.resolve([]);
    return this.discounts
      .find({ discountId: { $in: [...discountIds] } }, null, { session })
      .lean<Discount[]>()
      .exec();
  }

  findById(discountId: number): Promise<Discount | null> {
    return this.discounts.findOne({ discountId }).lean<Discount>().exec();
  }

  /** A page of discounts for the admin list, newest first. */
  async findPage(
    query: DiscountQuery,
    page: PageRequest,
  ): Promise<Page<Discount>> {
    const filter: QueryFilter<Discount> = {};
    if (query.discountType !== undefined) {
      filter.discountType = query.discountType;
    }
    if (query.active !== undefined) filter.active = query.active;
    if (query.q) {
      const text = new RegExp(escapeRegex(query.q), 'i');
      filter.$or = [{ name: text }, { couponCode: text }];
    }
    const [items, totalCount] = await Promise.all([
      this.discounts
        .find(filter)
        .sort({ discountId: -1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<Discount[]>()
        .exec(),
      this.discounts.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }

  /** @throws DuplicateCouponCodeError when another discount has the code. */
  async create(input: DiscountInput): Promise<Discount> {
    const discountId = await this.ids.next(ID_SEQUENCES.DISCOUNT);
    try {
      const created = await this.discounts.create({ ...input, discountId });
      return created.toObject<Discount>();
    } catch (error) {
      throw this.duplicateOr(error, input);
    }
  }

  /**
   * Replaces the discount, keeping its usage count; null when there is no
   * such discount.
   * @throws DuplicateCouponCodeError when another discount has the code.
   */
  async update(
    discountId: number,
    input: DiscountInput,
  ): Promise<Discount | null> {
    try {
      return await this.discounts
        .findOneAndUpdate(
          { discountId },
          { $set: input },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<Discount>()
        .exec();
    } catch (error) {
      throw this.duplicateOr(error, input);
    }
  }

  /** Deletes the discount; false when there is no such discount. */
  async delete(discountId: number): Promise<boolean> {
    const result = await this.discounts.deleteOne({ discountId }).exec();
    return result.deletedCount > 0;
  }

  /**
   * Counts one more use of a limited discount, in the order's transaction:
   * false when it is gone, inactive, or (`NTimesOnly`) used up. Writing the
   * discount also makes concurrent orders using it take turns, so a
   * per-customer count read in the same transaction stays true.
   */
  async takeUse(discountId: number, session: ClientSession): Promise<boolean> {
    const result = await this.discounts
      .updateOne(
        {
          discountId,
          active: true,
          $expr: {
            $or: [
              { $ne: ['$discountLimitation', DiscountLimitation.NTimesOnly] },
              { $lt: ['$usageCount', '$limitationTimes'] },
            ],
          },
        },
        { $inc: { usageCount: 1 } },
        { session },
      )
      .exec();
    return result.modifiedCount > 0;
  }

  /**
   * Takes a deleted product, category or brand off every discount that is
   * limited to it.
   */
  async removeTarget(
    field: 'productIds' | 'categoryIds' | 'manufacturerIds',
    id: number,
  ): Promise<void> {
    await this.discounts
      .updateMany({ [field]: id }, { $pull: { [field]: id } })
      .exec();
  }

  /**
   * Gives back one use of each discount, e.g. for a cancelled order. With
   * `onlyIfLimited`, only to discounts that are limited now.
   */
  async giveBackUses(
    discountIds: readonly number[],
    session: ClientSession,
    { onlyIfLimited = false }: { onlyIfLimited?: boolean } = {},
  ): Promise<void> {
    if (discountIds.length === 0) return;
    await this.discounts
      .updateMany(
        {
          discountId: { $in: [...discountIds] },
          ...(onlyIfLimited
            ? { discountLimitation: { $ne: DiscountLimitation.Unlimited } }
            : {}),
          usageCount: { $gt: 0 },
        },
        { $inc: { usageCount: -1 } },
        { session },
      )
      .exec();
  }

  private duplicateOr(error: unknown, input: DiscountInput): unknown {
    return isDuplicateKeyOn(error, 'couponCode') && input.couponCode !== null
      ? new DuplicateCouponCodeError(input.couponCode)
      : error;
  }
}
