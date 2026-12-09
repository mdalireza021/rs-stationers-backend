import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  like,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { prefixPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { mobileDevices } from '../../database/schema/system.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { DeviceType } from './device-type.js';
import type { MobileDevice } from './schemas/mobile-device.schema.js';

/** What a device registers itself with. */
export type DeviceRegistration = Pick<
  MobileDevice,
  'deviceId' | 'subscriptionId' | 'deviceType' | 'customerId'
>;

/** Filters of the admin device list. */
export interface MobileDeviceQuery {
  deviceType?: DeviceType;
  /** The start of the FCM token. */
  subscriptionId?: string;
  /** Devices of these customers only; none matches when empty. */
  customerIds?: readonly number[];
}

/** Registrations of one device or token that arrive at once collide. */
const REGISTER_ATTEMPTS = 3;

/** Names of the unique indexes a lost registration race trips. */
export const MOBILE_DEVICE_ID_UNIQUE = 'mobile_devices_device_uq';
export const MOBILE_SUBSCRIPTION_UNIQUE = 'mobile_devices_subscription_uq';

const isRaceLost = (error: unknown): boolean =>
  isDuplicateKeyOn(error, MOBILE_DEVICE_ID_UNIQUE) ||
  isDuplicateKeyOn(error, MOBILE_SUBSCRIPTION_UNIQUE);

/** PostgreSQL access for registered mobile devices. */
@Injectable()
export class MobileDeviceRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  /**
   * Saves the registration without ever holding a token or a `deviceId`
   * twice. The record with the same token is updated; failing that, the one
   * with the same `deviceId` (the token changed). When they are two records,
   * the other one is out of date and goes. Otherwise a record is created.
   */
  async register(registration: DeviceRegistration): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.save(registration);
        return;
      } catch (error) {
        // The request that won has committed: the next run updates its record.
        if (attempt >= REGISTER_ATTEMPTS || !isRaceLost(error)) throw error;
      }
    }
  }

  private save(registration: DeviceRegistration): Promise<void> {
    const { deviceId, subscriptionId } = registration;
    return this.transactions.run(async (tx) => {
      const matches = await tx
        .select()
        .from(mobileDevices)
        .where(
          or(
            eq(mobileDevices.subscriptionId, subscriptionId),
            eq(mobileDevices.deviceId, deviceId),
          ),
        );
      const keep =
        matches.find((d) => d.subscriptionId === subscriptionId) ??
        matches.find((d) => d.deviceId === deviceId);

      if (!keep) {
        const mobileDeviceId = await this.ids.next(ID_SEQUENCES.MOBILE_DEVICE);
        await tx
          .insert(mobileDevices)
          .values({ ...registration, mobileDeviceId });
        return;
      }
      const stale = matches.filter(
        (d) => d.mobileDeviceId !== keep.mobileDeviceId,
      );
      if (stale.length) {
        await tx.delete(mobileDevices).where(
          inArray(
            mobileDevices.mobileDeviceId,
            stale.map((d) => d.mobileDeviceId),
          ),
        );
      }
      await tx
        .update(mobileDevices)
        .set(registration)
        .where(eq(mobileDevices.mobileDeviceId, keep.mobileDeviceId));
    });
  }

  /** Puts the customer on the device; nothing when it never registered. */
  async linkCustomer(deviceId: string, customerId: number): Promise<void> {
    await this.db
      .update(mobileDevices)
      .set({ customerId })
      .where(eq(mobileDevices.deviceId, deviceId));
  }

  /** Makes the device a guest's again. */
  async unlinkDevice(deviceId: string): Promise<void> {
    await this.db
      .update(mobileDevices)
      .set({ customerId: null })
      .where(
        and(
          eq(mobileDevices.deviceId, deviceId),
          isNotNull(mobileDevices.customerId),
        ),
      );
  }

  /** Makes the customer's devices guests' again, but `exceptDeviceId`. */
  async unlinkCustomer(
    customerId: number,
    exceptDeviceId?: string | null,
  ): Promise<void> {
    await this.db
      .update(mobileDevices)
      .set({ customerId: null })
      .where(
        and(
          eq(mobileDevices.customerId, customerId),
          exceptDeviceId
            ? ne(mobileDevices.deviceId, exceptDeviceId)
            : undefined,
        ),
      );
  }

  /** A page of devices, last updated first. */
  async findPage(
    query: MobileDeviceQuery,
    page: PageRequest,
  ): Promise<Page<MobileDevice>> {
    const filters: (SQL | undefined)[] = [];
    if (query.deviceType !== undefined) {
      filters.push(eq(mobileDevices.deviceType, query.deviceType));
    }
    if (query.subscriptionId) {
      filters.push(
        like(mobileDevices.subscriptionId, prefixPattern(query.subscriptionId)),
      );
    }
    if (query.customerIds) {
      filters.push(
        query.customerIds.length === 0
          ? sqlFalse
          : inArray(mobileDevices.customerId, [...query.customerIds]),
      );
    }
    const where = and(...filters);
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(mobileDevices)
        .where(where)
        .orderBy(
          desc(mobileDevices.updatedAt),
          desc(mobileDevices.mobileDeviceId),
        )
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(mobileDevices).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  /**
   * Android devices to push to, by id ascending after `afterId`, with the
   * token only: the push goes to Android alone for now. `customerId` limits
   * it to one customer's devices.
   */
  findAndroidTokens(options: {
    afterId: number;
    limit: number;
    customerId?: number;
  }): Promise<{ mobileDeviceId: number; subscriptionId: string }[]> {
    return this.db
      .select({
        mobileDeviceId: mobileDevices.mobileDeviceId,
        subscriptionId: mobileDevices.subscriptionId,
      })
      .from(mobileDevices)
      .where(
        and(
          eq(mobileDevices.deviceType, DeviceType.Android),
          gt(mobileDevices.mobileDeviceId, options.afterId),
          options.customerId === undefined
            ? undefined
            : eq(mobileDevices.customerId, options.customerId),
        ),
      )
      .orderBy(asc(mobileDevices.mobileDeviceId))
      .limit(options.limit);
  }

  /** How many Android devices a push to them would reach. */
  async countAndroid(customerId?: number): Promise<number> {
    const [row] = await this.db
      .select({ value: count() })
      .from(mobileDevices)
      .where(
        and(
          eq(mobileDevices.deviceType, DeviceType.Android),
          customerId === undefined
            ? undefined
            : eq(mobileDevices.customerId, customerId),
        ),
      );
    return row.value;
  }

  /** The Android device registered with the token, if any. */
  async findAndroidBySubscriptionId(
    subscriptionId: string,
  ): Promise<MobileDevice | null> {
    const [device] = await this.db
      .select()
      .from(mobileDevices)
      .where(
        and(
          eq(mobileDevices.subscriptionId, subscriptionId),
          eq(mobileDevices.deviceType, DeviceType.Android),
        ),
      );
    return device ?? null;
  }

  /** Forgets devices whose tokens FCM says are gone. */
  async deleteBySubscriptionIds(
    subscriptionIds: readonly string[],
  ): Promise<void> {
    if (subscriptionIds.length === 0) return;
    await this.db
      .delete(mobileDevices)
      .where(inArray(mobileDevices.subscriptionId, [...subscriptionIds]));
  }

  async findById(mobileDeviceId: number): Promise<MobileDevice | null> {
    const [device] = await this.db
      .select()
      .from(mobileDevices)
      .where(eq(mobileDevices.mobileDeviceId, mobileDeviceId));
    return device ?? null;
  }
}

const sqlFalse = sql`false`;
