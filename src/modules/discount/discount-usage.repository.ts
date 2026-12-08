import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { DiscountUsage } from './schemas/discount-usage.schema.js';

/** MongoDB access for the discount usage history. Returns plain objects. */
@Injectable()
export class DiscountUsageRepository {
  constructor(
    @InjectModel(DiscountUsage.name)
    private readonly usages: Model<DiscountUsage>,
  ) {}

  /** How often the customer used each of these discounts. */
  async countByCustomer(
    discountIds: readonly number[],
    customerId: number,
    session?: ClientSession,
  ): Promise<Map<number, number>> {
    if (discountIds.length === 0) return new Map();
    return this.countBy(
      { discountId: { $in: [...discountIds] }, customerId },
      session,
    );
  }

  /** How often each of these discounts was used, by all customers. */
  countByDiscount(
    discountIds: readonly number[],
  ): Promise<Map<number, number>> {
    if (discountIds.length === 0) {
      return Promise.resolve(new Map<number, number>());
    }
    return this.countBy({ discountId: { $in: [...discountIds] } });
  }

  async create(
    usages: readonly DiscountUsage[],
    session: ClientSession,
  ): Promise<void> {
    if (usages.length === 0) return;
    await this.usages.insertMany([...usages], { session });
  }

  /** Deletes the order's uses and returns them. */
  async deleteByOrder(
    orderId: number,
    session: ClientSession,
  ): Promise<DiscountUsage[]> {
    const usages = await this.usages
      .find({ orderId }, null, { session })
      .lean<DiscountUsage[]>()
      .exec();
    if (usages.length > 0) {
      await this.usages.deleteMany({ orderId }, { session }).exec();
    }
    return usages;
  }

  /** A page of a discount's uses, newest first. */
  async findPage(
    discountId: number,
    page: PageRequest,
  ): Promise<Page<DiscountUsage>> {
    const [items, totalCount] = await Promise.all([
      this.usages
        .find({ discountId })
        .sort({ createdAt: -1, orderId: -1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<DiscountUsage[]>()
        .exec(),
      this.usages.countDocuments({ discountId }).exec(),
    ]);
    return { items, totalCount };
  }

  private async countBy(
    match: Record<string, unknown>,
    session?: ClientSession,
  ): Promise<Map<number, number>> {
    const rows = await this.usages
      .aggregate<{ _id: number; count: number }>([
        { $match: match },
        { $group: { _id: '$discountId', count: { $sum: 1 } } },
      ])
      .session(session ?? null)
      .exec();
    return new Map(rows.map((row) => [row._id, row.count]));
  }
}
