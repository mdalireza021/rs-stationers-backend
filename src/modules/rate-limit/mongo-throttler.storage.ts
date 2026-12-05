import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { Model } from 'mongoose';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  rateLimitPipeline,
  type ThrottlerRecord,
  toThrottlerRecord,
} from './rate-limit-window.js';
import { RateLimit } from './schemas/rate-limit.schema.js';

/**
 * `@nestjs/throttler` storage in MongoDB, so the limits hold across
 * serverless instances. One atomic upsert per counted request; the TTL index
 * removes records once their window and block are over.
 */
@Injectable()
export class MongoThrottlerStorage implements ThrottlerStorage {
  constructor(
    @InjectModel(RateLimit.name) private readonly limits: Model<RateLimit>,
  ) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): Promise<ThrottlerRecord> {
    const now = new Date();
    // The first requests of a new caller may race to create the record; the
    // loser counts on the record the winner created.
    for (let attempt = 0; ; attempt++) {
      try {
        const window = await this.limits
          .findOneAndUpdate(
            { _id: key },
            rateLimitPipeline(ttl, limit, blockDuration, now),
            { upsert: true, returnDocument: 'after', updatePipeline: true },
          )
          .lean<RateLimit>()
          .exec();
        if (!window) throw new Error(`Rate limit ${key} was not saved`);
        return toThrottlerRecord(window, now);
      } catch (error) {
        if (attempt > 0 || !isDuplicateKeyOn(error, '_id')) throw error;
      }
    }
  }
}
