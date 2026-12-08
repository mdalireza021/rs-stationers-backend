import type { Request } from 'express';

/** What the API knows about the calling client, from its request headers. */
export interface ClientInfo {
  /** The `deviceId` header. Null only on routes that skip the check. */
  deviceId: string | null;
  /** The `User-Agent` header, if sent. */
  userAgent: string | null;
  /** True when the `User-Agent` identifies the Flutter app. */
  isMobileApp: boolean;
}

export interface RequestWithClientInfo extends Request {
  clientInfo?: ClientInfo;
}
