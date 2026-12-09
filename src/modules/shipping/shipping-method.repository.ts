import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { shippingMethods } from '../../database/schema/shipping.js';
import type { ShippingMethod } from './schemas/shipping-method.schema.js';

/** What an administrator sets on a shipping method. */
export type ShippingMethodInput = Pick<
  ShippingMethod,
  'name' | 'description' | 'displayOrder' | 'active'
>;

const DISPLAY_ORDER = [
  asc(shippingMethods.displayOrder),
  asc(shippingMethods.name),
];

/** PostgreSQL access for shipping methods. */
@Injectable()
export class ShippingMethodRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** The methods offered to customers, in display order, then by name. */
  findActive(): Promise<ShippingMethod[]> {
    return this.db
      .select()
      .from(shippingMethods)
      .where(eq(shippingMethods.active, true))
      .orderBy(...DISPLAY_ORDER);
  }

  /** Every method, active or not, in display order, then by name. */
  findAll(): Promise<ShippingMethod[]> {
    return this.db
      .select()
      .from(shippingMethods)
      .orderBy(...DISPLAY_ORDER);
  }

  async findById(shippingMethodId: number): Promise<ShippingMethod | null> {
    const [method] = await this.db
      .select()
      .from(shippingMethods)
      .where(eq(shippingMethods.shippingMethodId, shippingMethodId));
    return method ?? null;
  }

  async create(input: ShippingMethodInput): Promise<ShippingMethod> {
    const shippingMethodId = await this.ids.next(ID_SEQUENCES.SHIPPING_METHOD);
    const [created] = await this.db
      .insert(shippingMethods)
      .values({ ...input, shippingMethodId })
      .returning();
    return created;
  }

  /** Replaces what an administrator sets; null when there is no such method. */
  async update(
    shippingMethodId: number,
    input: ShippingMethodInput,
  ): Promise<ShippingMethod | null> {
    const [updated] = await this.db
      .update(shippingMethods)
      .set(input)
      .where(eq(shippingMethods.shippingMethodId, shippingMethodId))
      .returning();
    return updated ?? null;
  }

  /** Deletes the method; false when there is no such method. */
  async delete(shippingMethodId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(shippingMethods)
      .where(eq(shippingMethods.shippingMethodId, shippingMethodId))
      .returning({ id: shippingMethods.shippingMethodId });
    return deleted.length > 0;
  }
}
