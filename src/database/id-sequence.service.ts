import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from './database.constants.js';
import type { Database } from './database.module.js';
import { counters } from './schema/counters.js';

/**
 * Named sequences in the `counters` table. Each name is one row; existing
 * ones must keep their name (customers use `customerId`).
 */
export const ID_SEQUENCES = {
  CUSTOMER: 'customerId',
  DISTRICT: 'districtId',
  CITY: 'cityId',
  CATEGORY: 'categoryId',
  MANUFACTURER: 'manufacturerId',
  PRODUCT: 'productId',
  SHIPPING_METHOD: 'shippingMethodId',
  ORDER: 'orderId',
  QUEUED_EMAIL: 'queuedEmailId',
  ACTIVITY_LOG: 'activityLogId',
  TOPIC: 'topicId',
  HOME_SLIDER: 'sliderId',
  MOBILE_DEVICE: 'mobileDeviceId',
  PUSH_TEMPLATE: 'pushTemplateId',
  PUSH_NOTIFICATION: 'pushNotificationId',
  CATALOG_ATTRIBUTE: 'catalogAttributeId',
  CATALOG_ATTRIBUTE_OPTION: 'catalogAttributeOptionId',
  CATALOG_VARIANT: 'catalogVariantId',
  CATALOG_MEDIA: 'catalogMediaId',
  CATALOG_RESERVATION: 'catalogReservationId',
  CATALOG_BRAND: 'catalogBrandId',
  CATALOG_CATEGORY: 'catalogCategoryId',
  CATALOG_PRODUCT: 'catalogProductId',
  WIDGET_ZONE: 'widgetZoneId',
  SYSTEM_JOB: 'systemJobId',
  SYSTEM_BACKUP: 'systemBackupId',
  SYSTEM_DEPLOYMENT: 'systemDeploymentId',
} as const;

export type IdSequenceName = (typeof ID_SEQUENCES)[keyof typeof ID_SEQUENCES];

/**
 * Hands out the public numeric ids (`customerId`, `districtId`, ...) that
 * clients see. Atomic (one upsert statement), so concurrent requests on
 * different serverless instances never get the same id. Runs outside any
 * transaction on purpose: a rolled-back request leaves a gap, never a clash.
 */
@Injectable()
export class IdSequenceService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The next id of the sequence: 1, 2, 3, ... */
  async next(name: IdSequenceName): Promise<number> {
    const [id] = await this.reserve(name, 1);
    return id;
  }

  /**
   * The next `count` ids of the sequence in one round trip, e.g. [8, 9] for
   * 2 when 7 was the last one handed out. Empty for 0.
   */
  async reserve(name: IdSequenceName, count: number): Promise<number[]> {
    if (count <= 0) return [];
    const [row] = await this.db
      .insert(counters)
      .values({ name, seq: count })
      .onConflictDoUpdate({
        target: counters.name,
        set: { seq: sql`${counters.seq} + ${count}` },
      })
      .returning({ seq: counters.seq });
    const first = row.seq - count + 1;
    return Array.from({ length: count }, (_, i) => first + i);
  }

  /**
   * Moves the sequence up to at least `value`, never down. Seed scripts that
   * insert fixed ids call it, so later `next()` calls do not hand them out
   * again.
   */
  async ensureAtLeast(name: IdSequenceName, value: number): Promise<void> {
    await this.db
      .insert(counters)
      .values({ name, seq: value })
      .onConflictDoUpdate({
        target: counters.name,
        set: { seq: sql`greatest(${counters.seq}, ${value})` },
      });
  }
}
