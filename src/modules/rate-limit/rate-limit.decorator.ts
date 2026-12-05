import { applyDecorators, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiTooManyRequestsResponse } from '@nestjs/swagger';
import {
  ApiErrorResponseDto,
  MobileErrorResponseDto,
} from '../../common/dto/api-response.dto.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';

export const TOO_MANY_REQUESTS_MESSAGE = 'Too many requests; try again later';

const MINUTE_MS = 60_000;

/** How many requests one caller may make to a route in a window. */
export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
  /** Who counts as one caller, for the docs. */
  per: 'IP address' | 'customer, or IP address for guests' | 'customer';
}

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
  applyCoupon: {
    limit: 10,
    windowMs: MINUTE_MS,
    per: 'customer, or IP address for guests',
  },
  placeOrder: { limit: 10, windowMs: MINUTE_MS, per: 'customer' },
} as const satisfies Record<string, RateLimitPolicy>;

/**
 * Who counts as one caller: the signed-in customer, else the IP address.
 * Rate-limited routes run their guard after authentication, so the customer
 * is known here.
 */
export function rateLimitTracker(request: Record<string, unknown>): string {
  const user = request.user as AuthenticatedCustomer | null | undefined;
  if (user?.customerId) return `customer:${user.customerId}`;
  return `ip:${typeof request.ip === 'string' ? request.ip : 'unknown'}`;
}

/** How a limit reads in the docs, e.g. "20 requests a minute per IP address". */
export function describeRateLimit(policy: RateLimitPolicy): string {
  const window =
    policy.windowMs === MINUTE_MS
      ? 'a minute'
      : `in ${policy.windowMs / MINUTE_MS} minutes`;
  return `${policy.limit} requests ${window} per ${policy.per}`;
}

/**
 * Limits the route to `policy`, counted in MongoDB so every serverless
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
    UseGuards(ThrottlerGuard),
    Throttle({ default: { limit: policy.limit, ttl: policy.windowMs } }),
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
