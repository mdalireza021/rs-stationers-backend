import { Injectable, Logger } from '@nestjs/common';
import { redactCredentials } from '../../common/utils/redact.util.js';
import { MobileDeviceRepository } from './mobile-device.repository.js';

/**
 * Keeps who is on a registered device up to date as customers sign in and
 * out. Best effort: signing in, signing out and account changes never fail
 * because of it, and the app's next start puts the record right.
 */
@Injectable()
export class DeviceAssociationService {
  private readonly logger = new Logger(DeviceAssociationService.name);

  constructor(private readonly devices: MobileDeviceRepository) {}

  /** The customer signed in on the device. */
  async signedIn(
    deviceId: string | null | undefined,
    customerId: number,
  ): Promise<void> {
    if (!deviceId) return;
    await this.attempt(() => this.devices.linkCustomer(deviceId, customerId));
  }

  /** Whoever was on the device signed out. */
  async signedOut(deviceId: string | null | undefined): Promise<void> {
    if (!deviceId) return;
    await this.attempt(() => this.devices.unlinkDevice(deviceId));
  }

  /**
   * The customer's tokens stopped working, so their devices are signed out:
   * all of them, or all but `exceptDeviceId`.
   */
  async signedOutEverywhere(
    customerId: number,
    exceptDeviceId?: string | null,
  ): Promise<void> {
    await this.attempt(() =>
      this.devices.unlinkCustomer(customerId, exceptDeviceId),
    );
  }

  private async attempt(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Could not update a mobile device: ${redactCredentials(reason)}`,
      );
    }
  }
}
