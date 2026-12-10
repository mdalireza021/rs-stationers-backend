import { Inject, Injectable } from '@nestjs/common';
import { asc, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  districtShippingMethods,
  shippingMethods,
  shippingPriceHistory,
} from '../../database/schema/shipping.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type {
  DistrictMapping,
  ShippingMethod,
  ShippingPriceChange,
} from './schemas/shipping-method.schema.js';

/** What an administrator sets on a new shipping method. */
export type ShippingMethodInput = Pick<
  ShippingMethod,
  'name' | 'description' | 'displayOrder' | 'active' | 'charge'
>;

/** The fields that can change after a method is created. */
export type ShippingMethodChange = Partial<
  ShippingMethodInput & Pick<ShippingMethod, 'priceVersion' | 'archivedAt'>
>;

/** How a row is locked until the transaction ends. */
export type RowLock = 'share' | 'update';

export type NewPriceChange = Omit<ShippingPriceChange, 'createdAt'>;

/** Another method that is not archived has the name. */
export class DuplicateShippingMethodNameError extends Error {
  constructor(readonly name: string) {
    super('Another shipping method has the name');
  }
}

const NAME_UNIQUE = 'shipping_methods_name_uq';

const DISPLAY_ORDER = [
  asc(shippingMethods.displayOrder),
  asc(shippingMethods.name),
  asc(shippingMethods.shippingMethodId),
];

const MAPPING = {
  districtId: districtShippingMethods.districtId,
  shippingMethodId: districtShippingMethods.shippingMethodId,
};

/**
 * PostgreSQL access for shipping methods, their price history and the
 * districts they deliver to.
 */
@Injectable()
export class ShippingMethodRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** Methods in display order, then by name; archived ones only when asked. */
  findAll(includeArchived = false): Promise<ShippingMethod[]> {
    return this.db
      .select()
      .from(shippingMethods)
      .where(includeArchived ? undefined : isNull(shippingMethods.archivedAt))
      .orderBy(...DISPLAY_ORDER);
  }

  async findById(
    shippingMethodId: number,
    tx?: Transaction,
    lock?: RowLock,
  ): Promise<ShippingMethod | null> {
    const query = (tx ?? this.db)
      .select()
      .from(shippingMethods)
      .where(eq(shippingMethods.shippingMethodId, shippingMethodId));
    const [method] = await (lock ? query.for(lock) : query);
    return method ?? null;
  }

  nextId(): Promise<number> {
    return this.ids.next(ID_SEQUENCES.SHIPPING_METHOD);
  }

  /** @throws DuplicateShippingMethodNameError */
  async create(
    shippingMethodId: number,
    input: ShippingMethodInput,
    tx: Transaction,
  ): Promise<ShippingMethod> {
    return this.named(input.name, async () => {
      const [created] = await tx
        .insert(shippingMethods)
        .values({ ...input, shippingMethodId })
        .returning();
      return created;
    });
  }

  /**
   * Changes the given fields; null when there is no such method.
   * @throws DuplicateShippingMethodNameError
   */
  async update(
    shippingMethodId: number,
    change: ShippingMethodChange,
    tx: Transaction,
  ): Promise<ShippingMethod | null> {
    return this.named(change.name ?? '', async () => {
      const [updated] = await tx
        .update(shippingMethods)
        .set(change)
        .where(eq(shippingMethods.shippingMethodId, shippingMethodId))
        .returning();
      return updated ?? null;
    });
  }

  async addPriceChange(change: NewPriceChange, tx: Transaction): Promise<void> {
    await tx.insert(shippingPriceHistory).values(change);
  }

  /** Newest first. */
  findPriceHistory(shippingMethodId: number): Promise<ShippingPriceChange[]> {
    return this.db
      .select()
      .from(shippingPriceHistory)
      .where(eq(shippingPriceHistory.shippingMethodId, shippingMethodId))
      .orderBy(desc(shippingPriceHistory.priceVersion));
  }

  findMappings(): Promise<DistrictMapping[]> {
    return this.db
      .select(MAPPING)
      .from(districtShippingMethods)
      .orderBy(asc(districtShippingMethods.districtId));
  }

  async findMapping(
    districtId: number,
    tx?: Transaction,
    lock?: RowLock,
  ): Promise<DistrictMapping | null> {
    const query = (tx ?? this.db)
      .select(MAPPING)
      .from(districtShippingMethods)
      .where(eq(districtShippingMethods.districtId, districtId));
    const [mapping] = await (lock ? query.for(lock) : query);
    return mapping ?? null;
  }

  async countMappings(
    shippingMethodId: number,
    tx?: Transaction,
  ): Promise<number> {
    const [total] = await (tx ?? this.db)
      .select({ value: count() })
      .from(districtShippingMethods)
      .where(eq(districtShippingMethods.shippingMethodId, shippingMethodId));
    return total.value;
  }

  /**
   * Maps each district to the method, replacing any method it had. Safe to
   * repeat and to run at the same time as another assignment.
   */
  async assignDistricts(
    shippingMethodId: number,
    districtIds: readonly number[],
    tx: Transaction,
  ): Promise<void> {
    if (districtIds.length === 0) return;
    // In id order, so two assignments cannot deadlock on each other.
    const ordered = [...districtIds].sort((a, b) => a - b);
    await tx
      .insert(districtShippingMethods)
      .values(ordered.map((districtId) => ({ districtId, shippingMethodId })))
      .onConflictDoUpdate({
        target: districtShippingMethods.districtId,
        set: { shippingMethodId, updatedAt: sql`now()` },
      });
  }

  /** False when the district had no method. */
  async removeMapping(districtId: number): Promise<boolean> {
    const removed = await this.db
      .delete(districtShippingMethods)
      .where(eq(districtShippingMethods.districtId, districtId))
      .returning({ id: districtShippingMethods.districtId });
    return removed.length > 0;
  }

  private async named<T>(name: string, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isDuplicateKeyOn(error, NAME_UNIQUE)) {
        throw new DuplicateShippingMethodNameError(name);
      }
      throw error;
    }
  }
}
