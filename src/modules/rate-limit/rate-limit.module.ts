import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MongoThrottlerStorage } from './mongo-throttler.storage.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RateLimit, RateLimitSchema } from './schemas/rate-limit.schema.js';

/**
 * Rate limiting. There is no global guard: only the routes marked
 * `@RateLimit()` are counted, so other requests cost no extra database round
 * trip. Counts live in MongoDB, never in memory. Global, because the guard
 * is instantiated in the module of each controller that uses `@RateLimit()`.
 */
@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: RateLimit.name, schema: RateLimitSchema },
    ]),
  ],
  providers: [MongoThrottlerStorage, RateLimitGuard],
  exports: [MongoThrottlerStorage, RateLimitGuard],
})
export class RateLimitModule {}
