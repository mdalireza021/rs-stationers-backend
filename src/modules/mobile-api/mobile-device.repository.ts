import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import type { DeviceType } from './device-type.js';
import { MobileDevice } from './schemas/mobile-device.schema.js';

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

const isRaceLost = (error: unknown): boolean =>
  isDuplicateKeyOn(error, 'deviceId') ||
  isDuplicateKeyOn(error, 'subscriptionId');

/** MongoDB access for registered mobile devices. Returns plain objects. */
@Injectable()
export class MobileDeviceRepository {
  constructor(
    @InjectModel(MobileDevice.name)
    private readonly devices: Model<MobileDevice>,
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
    return this.transactions.run(async (session) => {
      const matches = await this.devices
        .find({ $or: [{ subscriptionId }, { deviceId }] })
        .session(session)
        .lean<MobileDevice[]>()
        .exec();
      const keep =
        matches.find((d) => d.subscriptionId === subscriptionId) ??
        matches.find((d) => d.deviceId === deviceId);

      if (!keep) {
        const mobileDeviceId = await this.ids.next(ID_SEQUENCES.MOBILE_DEVICE);
        await this.devices.create([{ ...registration, mobileDeviceId }], {
          session,
        });
        return;
      }
      const stale = matches.filter(
        (d) => d.mobileDeviceId !== keep.mobileDeviceId,
      );
      if (stale.length) {
        await this.devices
          .deleteMany({
            mobileDeviceId: { $in: stale.map((d) => d.mobileDeviceId) },
          })
          .session(session)
          .exec();
      }
      await this.devices
        .updateOne(
          { mobileDeviceId: keep.mobileDeviceId },
          { $set: registration },
          { session, runValidators: true },
        )
        .exec();
    });
  }

  /** Puts the customer on the device; nothing when it never registered. */
  async linkCustomer(deviceId: string, customerId: number): Promise<void> {
    await this.devices.updateOne({ deviceId }, { $set: { customerId } }).exec();
  }

  /** Makes the device a guest's again. */
  async unlinkDevice(deviceId: string): Promise<void> {
    await this.devices
      .updateOne(
        { deviceId, customerId: { $ne: null } },
        { $set: { customerId: null } },
      )
      .exec();
  }

  /** Makes the customer's devices guests' again, but `exceptDeviceId`. */
  async unlinkCustomer(
    customerId: number,
    exceptDeviceId?: string | null,
  ): Promise<void> {
    await this.devices
      .updateMany(
        {
          customerId,
          ...(exceptDeviceId ? { deviceId: { $ne: exceptDeviceId } } : {}),
        },
        { $set: { customerId: null } },
      )
      .exec();
  }

  /** A page of devices, last updated first. */
  async findPage(
    query: MobileDeviceQuery,
    page: PageRequest,
  ): Promise<Page<MobileDevice>> {
    const filter: QueryFilter<MobileDevice> = {};
    if (query.deviceType !== undefined) filter.deviceType = query.deviceType;
    if (query.subscriptionId) {
      filter.subscriptionId = {
        $regex: `^${escapeRegex(query.subscriptionId)}`,
      };
    }
    if (query.customerIds) {
      filter.customerId = { $in: [...query.customerIds] };
    }
    const [items, totalCount] = await Promise.all([
      this.devices
        .find(filter)
        .sort({ updatedAt: -1, mobileDeviceId: -1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<MobileDevice[]>()
        .exec(),
      this.devices.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }

  findById(mobileDeviceId: number): Promise<MobileDevice | null> {
    return this.devices.findOne({ mobileDeviceId }).lean<MobileDevice>().exec();
  }
}
