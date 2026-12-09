import { Injectable, NotFoundException } from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { deviceTypeName } from './device-type.js';
import type {
  AdminMobileDeviceDto,
  AdminMobileDevicePageDto,
  AdminMobileDeviceQueryDto,
} from './dto/admin-mobile-device.dto.js';
import { MobileDeviceRepository } from './mobile-device.repository.js';
import type { MobileDevice } from './schemas/mobile-device.schema.js';

const GUEST = 'Guest';

/** The registered devices, with who is on each. */
@Injectable()
export class MobileDeviceAdminService {
  constructor(
    private readonly devices: MobileDeviceRepository,
    private readonly customers: CustomerRepository,
  ) {}

  async list(
    query: AdminMobileDeviceQueryDto,
  ): Promise<AdminMobileDevicePageDto> {
    const { pageNumber, pageSize, deviceType, subscriptionId, email } = query;
    const customerIds = email
      ? await this.customers.findIdsByEmailPrefix(email)
      : undefined;
    const page = await this.devices.findPage(
      { deviceType, subscriptionId, customerIds },
      { pageNumber, pageSize },
    );
    return {
      items: await this.describe(page.items),
      pageNumber,
      pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, pageSize),
    };
  }

  /** @throws NotFoundException when there is no such device. */
  async get(mobileDeviceId: number): Promise<AdminMobileDeviceDto> {
    const device = await this.devices.findById(mobileDeviceId);
    if (!device) {
      throw new NotFoundException({
        message: 'Mobile device not found',
        errors: [`There is no mobile device ${mobileDeviceId}`],
      });
    }
    const [described] = await this.describe([device]);
    return described;
  }

  /** The devices with their customers' emails, read in one query. */
  private async describe(
    devices: MobileDevice[],
  ): Promise<AdminMobileDeviceDto[]> {
    const contacts = await this.customers.findContacts(
      devices.flatMap((d) => (d.customerId === null ? [] : [d.customerId])),
    );
    const emails = new Map(contacts.map((c) => [c.customerId, c.email]));
    return devices.map((device) => {
      const guest = device.customerId === null;
      return {
        mobileDeviceId: device.mobileDeviceId,
        customerType: guest ? GUEST : 'Registered',
        customerId: device.customerId,
        customerEmail: guest ? GUEST : (emails.get(device.customerId!) ?? null),
        deviceType: device.deviceType,
        deviceTypeName: deviceTypeName(device.deviceType),
        deviceId: device.deviceId,
        subscriptionId: device.subscriptionId,
        createdOn: device.createdAt as Date, // stamped by the database
        updatedOn: device.updatedAt as Date, // stamped by the database
      };
    });
  }
}
