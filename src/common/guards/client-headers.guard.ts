import {
  BadRequestException,
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CLIENT_HEADERS,
  FLUTTER_APP_USER_AGENT_PREFIX,
} from '../../shared/constants/app.constants.js';
import { SKIP_DEVICE_ID_KEY } from '../decorators/client-headers.decorators.js';
import type { RequestWithClientInfo } from '../interfaces/client-info.interface.js';

/** Android IDs, iOS identifierForVendor UUIDs and similar opaque ids. */
const DEVICE_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * Global guard that requires the `deviceId` header (400 when missing or
 * malformed, unless the route has `@SkipDeviceId()`) and records the client
 * on the request for `@Client()`. The `Token` header is handled by the
 * authentication guard.
 */
@Injectable()
export class ClientHeadersGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;

    const request = context.switchToHttp().getRequest<RequestWithClientInfo>();
    const deviceId = this.readHeader(request, CLIENT_HEADERS.DEVICE_ID_KEY);
    const userAgent = this.readHeader(request, 'user-agent');
    const isValidDeviceId =
      deviceId !== null && DEVICE_ID_PATTERN.test(deviceId);

    const skipDeviceId = this.reflector.getAllAndOverride<boolean | undefined>(
      SKIP_DEVICE_ID_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!isValidDeviceId && !skipDeviceId) {
      throw new BadRequestException({
        message: 'Invalid request headers',
        errors: [
          deviceId === null
            ? `${CLIENT_HEADERS.DEVICE_ID} header is required`
            : `${CLIENT_HEADERS.DEVICE_ID} header must be 1-128 letters, digits, ".", "_", ":" or "-"`,
        ],
      });
    }

    request.clientInfo = {
      deviceId: isValidDeviceId ? deviceId : null,
      userAgent,
      isMobileApp:
        userAgent?.toLowerCase().startsWith(FLUTTER_APP_USER_AGENT_PREFIX) ??
        false,
    };
    return true;
  }

  /** A single, trimmed, non-empty header value, or null. */
  private readHeader(
    request: RequestWithClientInfo,
    name: string,
  ): string | null {
    const value = request.headers[name];
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
}
