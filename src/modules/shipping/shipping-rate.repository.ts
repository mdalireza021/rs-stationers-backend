import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { shippingRates } from '../../database/schema/shipping.js';
import type { ShippingRate } from './schemas/shipping-rate.schema.js';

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

/** Names the unique index on (method, district, city). */
export const SHIPPING_RATE_PLACE_UNIQUE = 'shipping_rates_scope_uq';

const PLACE_ORDER = [
  asc(shippingRates.shippingMethodId),
  asc(shippingRates.districtId),
  asc(shippingRates.cityId),
];

/** PostgreSQL access for shipping rates. */
@Injectable()
export class ShippingRateRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * The rates of these methods that could apply to the address: the city's,
   * the district's and the defaults. `rateFor` picks the most specific.
   */
  async findForAddress(
    shippingMethodIds: readonly number[],
    districtId: number,
    cityId: number | null,
  ): Promise<ShippingRate[]> {
    if (shippingMethodIds.length === 0) return [];
    return this.db
      .select()
      .from(shippingRates)
      .where(
        and(
          inArray(shippingRates.shippingMethodId, [...shippingMethodIds]),
          or(
            cityId === null
              ? undefined
              : and(
                  eq(shippingRates.districtId, districtId),
                  eq(shippingRates.cityId, cityId),
                ),
            and(
              eq(shippingRates.districtId, districtId),
              isNull(shippingRates.cityId),
            ),
            and(isNull(shippingRates.districtId), isNull(shippingRates.cityId)),
          ),
        ),
      );
  }

  /** A page of rates for the admin list, by method and then place. */
  async findPage(
    query: ShippingRateQuery,
    page: PageRequest,
  ): Promise<Page<ShippingRate>> {
    const filters: SQL[] = [];
    if (query.shippingMethodId !== undefined) {
      filters.push(eq(shippingRates.shippingMethodId, query.shippingMethodId));
    }
    if (query.districtId !== undefined) {
      filters.push(eq(shippingRates.districtId, query.districtId));
    }
    const where = and(...filters);

    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(shippingRates)
        .where(where)
        .orderBy(...PLACE_ORDER)
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(shippingRates).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  async findById(shippingRateId: number): Promise<ShippingRate | null> {
    const [rate] = await this.db
      .select()
      .from(shippingRates)
      .where(eq(shippingRates.shippingRateId, shippingRateId));
    return rate ?? null;
  }

  /** @throws DuplicateShippingRateError when the place already has a rate. */
  async create(input: ShippingRateInput): Promise<ShippingRate> {
    const shippingRateId = await this.ids.next(ID_SEQUENCES.SHIPPING_RATE);
    try {
      const [created] = await this.db
        .insert(shippingRates)
        .values({ ...input, shippingRateId })
        .returning();
      return created;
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
      const [updated] = await this.db
        .update(shippingRates)
        .set(input)
        .where(eq(shippingRates.shippingRateId, shippingRateId))
        .returning();
      return updated ?? null;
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
    if (districtIds.length === 0) return [];
    // Used only by the rates that are new; the gaps this leaves are harmless.
    const ids = await this.ids.reserve(
      ID_SEQUENCES.SHIPPING_RATE,
      districtIds.length,
    );
    await this.db
      .insert(shippingRates)
      .values(
        districtIds.map((districtId, index) => ({
          shippingRateId: ids[index],
          shippingMethodId,
          districtId,
          cityId: null,
          rate,
        })),
      )
      .onConflictDoUpdate({
        // The constraint treats a missing district / city as equal (NULLS NOT DISTINCT).
        target: [
          shippingRates.shippingMethodId,
          shippingRates.districtId,
          shippingRates.cityId,
        ],
        set: { rate: sql`excluded.rate` },
      });
    return this.db
      .select()
      .from(shippingRates)
      .where(
        and(
          eq(shippingRates.shippingMethodId, shippingMethodId),
          inArray(shippingRates.districtId, [...districtIds]),
          isNull(shippingRates.cityId),
        ),
      )
      .orderBy(...PLACE_ORDER);
  }

  /** Deletes the method's city rates in these districts; returns how many. */
  async deleteCityRates(
    shippingMethodId: number,
    districtIds: readonly number[],
  ): Promise<number> {
    if (districtIds.length === 0) return 0;
    const deleted = await this.db
      .delete(shippingRates)
      .where(
        and(
          eq(shippingRates.shippingMethodId, shippingMethodId),
          inArray(shippingRates.districtId, [...districtIds]),
          isNotNull(shippingRates.cityId),
        ),
      )
      .returning({ id: shippingRates.shippingRateId });
    return deleted.length;
  }

  /** Deletes the rate; false when there is no such rate. */
  async delete(shippingRateId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(shippingRates)
      .where(eq(shippingRates.shippingRateId, shippingRateId))
      .returning({ id: shippingRates.shippingRateId });
    return deleted.length > 0;
  }

  /** How many rates, of any method, are for the district or the city. */
  async countForPlace(
    place: { districtId: number } | { cityId: number },
  ): Promise<number> {
    const [total] = await this.db
      .select({ value: count() })
      .from(shippingRates)
      .where(
        'districtId' in place
          ? eq(shippingRates.districtId, place.districtId)
          : eq(shippingRates.cityId, place.cityId),
      );
    return total.value;
  }

  /** Deletes every rate of a method; returns how many. */
  async deleteByMethod(shippingMethodId: number): Promise<number> {
    const deleted = await this.db
      .delete(shippingRates)
      .where(eq(shippingRates.shippingMethodId, shippingMethodId))
      .returning({ id: shippingRates.shippingRateId });
    return deleted.length;
  }

  private duplicateOr(error: unknown, input: ShippingRateInput): unknown {
    return isDuplicateKeyOn(error, SHIPPING_RATE_PLACE_UNIQUE)
      ? new DuplicateShippingRateError(input)
      : error;
  }
}
