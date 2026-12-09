import { Global, Module } from '@nestjs/common';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RateLimitStorage } from './rate-limit.storage.js';

/**
 * Rate limiting. There is no global guard: only the routes marked
 * `@RateLimit()` are counted, so other requests cost no extra database round
 * trip. Counts live in PostgreSQL, never in memory. Global, because the guard
 * is instantiated in the module of each controller that uses `@RateLimit()`.
 */
@Global()
@Module({
  providers: [RateLimitStorage, RateLimitGuard],
  exports: [RateLimitStorage, RateLimitGuard],
})
export class RateLimitModule {}
