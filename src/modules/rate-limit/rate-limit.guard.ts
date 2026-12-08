import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { AppConfig } from '../../config/configuration.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { MongoThrottlerStorage } from './mongo-throttler.storage.js';

export const TOO_MANY_REQUESTS_MESSAGE = 'Too many requests; try again later';

/** Metadata key of the policy `@RateLimit()` puts on a route. */
export const RATE_LIMIT_POLICY_KEY = 'rate-limit:policy';

/** How many requests one caller may make to a route in a window. */
export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
  /** Who counts as one caller, for the docs. */
  per: 'IP address' | 'customer, or IP address for guests' | 'customer';
}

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

/** Each route counts separately: the key names the route and the caller. */
function rateLimitKey(context: ExecutionContext, tracker: string): string {
  return createHash('sha256')
    .update(
      `${context.getClass().name}-${context.getHandler().name}-default-${tracker}`,
    )
    .digest('hex');
}

type CountedRequest = IncomingMessage & Record<string, unknown>;

/**
 * Counts the requests of routes marked `@RateLimit()` in MongoDB and answers
 * 429 with `Retry-After` (seconds) once a caller is past the limit. Other
 * routes pass without a database round trip. `RATE_LIMIT_ENABLED=false`
 * turns it off, e.g. for load tests.
 *
 * Written here rather than taken from `@nestjs/throttler`: that package is
 * CommonJS and `require()`s the ES module `@nestjs/common`, which Vercel's
 * Node runtime does not allow.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly storage: MongoThrottlerStorage,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.config.get('rateLimit.enabled', { infer: true })) return true;
    const policy = this.reflector.getAllAndOverride<
      RateLimitPolicy | undefined
    >(RATE_LIMIT_POLICY_KEY, [context.getHandler(), context.getClass()]);
    if (!policy) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<CountedRequest>();
    const response = http.getResponse<ServerResponse>();

    const key = rateLimitKey(context, rateLimitTracker(request));
    const record = await this.storage.increment(
      key,
      policy.windowMs,
      policy.limit,
      0,
    );

    if (record.isBlocked) {
      response.setHeader('Retry-After', record.timeToBlockExpire);
      throw new HttpException(
        TOO_MANY_REQUESTS_MESSAGE,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    response.setHeader('X-RateLimit-Limit', policy.limit);
    response.setHeader(
      'X-RateLimit-Remaining',
      Math.max(0, policy.limit - record.totalHits),
    );
    response.setHeader('X-RateLimit-Reset', record.timeToExpire);
    return true;
  }
}
