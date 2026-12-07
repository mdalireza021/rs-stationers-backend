import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import type {
  AppStartRequestDto,
  AppStartResponseDto,
} from './dto/app-start.dto.js';
import { MobileDeviceRepository } from './mobile-device.repository.js';

export const DEVICE_REGISTERED_MESSAGE = 'Device registered successfully.';

/** Registers the phone the app starts on. */
@Injectable()
export class AppStartService {
  constructor(
    private readonly devices: MobileDeviceRepository,
    private readonly sessions: CustomerSessionService,
  ) {}

  /**
   * Registers the device, or updates it: as the signed-in customer's with a
   * Token, as a guest's without one.
   * @throws UnauthorizedException for a token that outlived its account.
   */
  async register(
    request: AppStartRequestDto,
    session: CustomerTokenClaims | null | undefined,
    client: ClientInfo | undefined,
  ): Promise<AppStartResponseDto> {
    const customerId = session
      ? (await this.sessions.load(session)).customerId
      : null;
    await this.devices.register({
      // ClientHeadersGuard refuses the request without it.
      deviceId: client!.deviceId!,
      deviceType: request.deviceType,
      subscriptionId: request.subscriptionId,
      customerId,
    });
    return { Data: true, Message: DEVICE_REGISTERED_MESSAGE, ErrorList: [''] };
  }
}
