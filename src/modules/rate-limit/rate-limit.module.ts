import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule } from '@nestjs/throttler';
import type { AppConfig } from '../../config/configuration.js';
import { MongoThrottlerStorage } from './mongo-throttler.storage.js';
import {
  rateLimitTracker,
  TOO_MANY_REQUESTS_MESSAGE,
} from './rate-limit.decorator.js';
import { RateLimit, RateLimitSchema } from './schemas/rate-limit.schema.js';

/** The MongoDB storage the throttler counts in. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: RateLimit.name, schema: RateLimitSchema },
    ]),
  ],
  providers: [MongoThrottlerStorage],
  exports: [MongoThrottlerStorage],
})
export class RateLimitStorageModule {}

/**
 * Rate limiting with `@nestjs/throttler`. There is no global guard: only the
 * routes marked `@RateLimit()` are counted, so other requests cost no extra
 * database round trip. Counts live in MongoDB, never in memory.
 * `RATE_LIMIT_ENABLED=false` turns it off, e.g. for load tests.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [RateLimitStorageModule],
      inject: [ConfigService, MongoThrottlerStorage],
      useFactory: (
        config: ConfigService<AppConfig, true>,
        storage: MongoThrottlerStorage,
      ) => {
        const enabled = config.get('rateLimit.enabled', { infer: true });
        return {
          storage,
          // Each `@RateLimit()` route replaces these numbers with its own.
          throttlers: [{ name: 'default', ttl: 60_000, limit: 60 }],
          getTracker: rateLimitTracker,
          skipIf: () => !enabled,
          errorMessage: TOO_MANY_REQUESTS_MESSAGE,
        };
      },
    }),
  ],
})
export class RateLimitModule {}
