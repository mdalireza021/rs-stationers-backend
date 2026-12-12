import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { ApiTooManyRequestsResponse } from '@nestjs/swagger';
import {
  ApiErrorResponseDto,
  MobileErrorResponseDto,
} from '../../common/dto/api-response.dto.js';
import {
  RATE_LIMIT_POLICY_KEY,
  RateLimitGuard,
  type RateLimitPolicy,
} from './rate-limit.guard.js';

export {
  rateLimitTracker,
  TOO_MANY_REQUESTS_MESSAGE,
  type RateLimitPolicy,
} from './rate-limit.guard.js';

const MINUTE_MS = 60_000;

/**
 * The limits of the routes that are worth guessing at or flooding. Requests
 * past a limit are refused until the window ends. Mobile networks put many
 * customers behind one IP address, so limits per IP address leave room.
 */
export const RATE_LIMITS = {
  /** Wrong passwords also lock the account (see CustomerService). */
  signIn: { limit: 20, windowMs: MINUTE_MS, per: 'IP address' },
  register: { limit: 10, windowMs: 10 * MINUTE_MS, per: 'IP address' },
  passwordRecovery: { limit: 5, windowMs: 15 * MINUTE_MS, per: 'IP address' },
  passwordRecoveryConfirm: {
    limit: 10,
    windowMs: 15 * MINUTE_MS,
    per: 'IP address',
  },
  /** Above the 5 wrong passwords that lock the account, so the lock shows. */
  changePassword: { limit: 10, windowMs: 15 * MINUTE_MS, per: 'customer' },
  /** Once a start, but many phones share a mobile network's address. */
  appStart: {
    limit: 60,
    windowMs: MINUTE_MS,
    per: 'customer, or IP address for guests',
  },
  /** Adding to the cart and the card steppers: a person taps a few times a minute. Generous, as many phones share a mobile network's address. */
  cartWrite: {
    limit: 240,
    windowMs: MINUTE_MS,
    per: 'customer, or IP address for guests',
  },
  placeOrder: { limit: 10, windowMs: MINUTE_MS, per: 'customer' },
  /** Against guessing codes. */
  couponCode: { limit: 20, windowMs: MINUTE_MS, per: 'customer' },
  /** Reading the system dashboards and job lists. */
  systemRead: { limit: 120, windowMs: MINUTE_MS, per: 'customer' },
  /** Starting a backup, a recovery point, an upload or a validation. */
  systemWrite: { limit: 10, windowMs: MINUTE_MS, per: 'customer' },
  /** Restore, deletion and redeploy: slow and destructive. */
  systemSensitive: { limit: 5, windowMs: 10 * MINUTE_MS, per: 'customer' },
} as const satisfies Record<string, RateLimitPolicy>;

/** How a limit reads in the docs, e.g. "20 requests a minute per IP address". */
export function describeRateLimit(policy: RateLimitPolicy): string {
  const window =
    policy.windowMs === MINUTE_MS
      ? 'a minute'
      : `in ${policy.windowMs / MINUTE_MS} minutes`;
  return `${policy.limit} requests ${window} per ${policy.per}`;
}

/**
 * Limits the route to `policy`, counted in PostgreSQL so every serverless
 * instance shares the count. A request past the limit is a 429 with a
 * `Retry-After` header (seconds). Also documents the 429 in Swagger, with
 * `description` (e.g. other reasons for a 429) before the limit.
 */
export function RateLimit(
  policy: RateLimitPolicy,
  options: {
    errorType?: typeof ApiErrorResponseDto | typeof MobileErrorResponseDto;
    description?: string;
  } = {},
) {
  const limitText = `At most ${describeRateLimit(policy)}; wait \`Retry-After\` seconds.`;
  return applyDecorators(
    SetMetadata(RATE_LIMIT_POLICY_KEY, policy),
    UseGuards(RateLimitGuard),
    ApiTooManyRequestsResponse({
      description: options.description
        ? `${options.description} ${limitText}`
        : `Too many requests. ${limitText}`,
      type: options.errorType ?? ApiErrorResponseDto,
      headers: {
        'Retry-After': {
          description: 'Seconds until the caller may try again.',
          schema: { type: 'integer' },
        },
      },
    }),
  );
}
