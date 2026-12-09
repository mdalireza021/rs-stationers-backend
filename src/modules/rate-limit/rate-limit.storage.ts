import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { rateLimits } from '../../database/schema/system.js';
import {
  nextRateLimitWindow,
  type ThrottlerRecord,
  toThrottlerRecord,
} from './rate-limit-window.js';

const EPOCH = sql`'epoch'::timestamptz`;

/**
 * The rate limit counts in PostgreSQL, so the limits hold across serverless
 * instances. One atomic upsert per counted request; the purge job removes
 * records once their window and block are over.
 */
@Injectable()
export class RateLimitStorage {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): Promise<ThrottlerRecord> {
    const now = new Date();
    // A caller's first request inserts this record (the window the first
    // request opens); every later one runs the update below. Both follow
    // `nextRateLimitWindow`, so the two cannot drift apart.
    const first = nextRateLimitWindow(null, ttl, limit, blockDuration, now);

    const t = rateLimits;
    const blocked = sql`coalesce(${t.blockedUntil}, ${EPOCH}) > ${now}`;
    const restart = sql`(${t.windowEndsAt} <= ${now} or ${t.blockedUntil} is not null)`;
    const hits = sql`(case when ${blocked} then ${t.hits} when ${restart} then 1 else ${t.hits} + 1 end)`;
    const windowEndsAt = sql`(case when ${blocked} then ${t.windowEndsAt} when ${restart} then ${new Date(now.getTime() + ttl)}::timestamptz else ${t.windowEndsAt} end)`;
    const blockEnd =
      blockDuration > 0
        ? sql`${new Date(now.getTime() + blockDuration)}::timestamptz`
        : windowEndsAt;
    const blockedUntil = sql`(case when ${blocked} then ${t.blockedUntil} when ${hits} > ${limit} then ${blockEnd} else null end)`;

    const [window] = await this.db
      .insert(rateLimits)
      .values({ key, ...first })
      .onConflictDoUpdate({
        target: t.key,
        set: {
          hits,
          windowEndsAt,
          blockedUntil,
          expiresAt: sql`greatest(${windowEndsAt}, coalesce(${blockedUntil}, ${EPOCH}))`,
        },
      })
      .returning({
        hits: t.hits,
        windowEndsAt: t.windowEndsAt,
        blockedUntil: t.blockedUntil,
      });
    return toThrottlerRecord(window, now);
  }

  /** Deletes the records whose window and block are over; returns how many. */
  async deleteExpired(now: Date): Promise<number> {
    const deleted = await this.db
      .delete(rateLimits)
      .where(sql`${rateLimits.expiresAt} <= ${now}`)
      .returning({ key: rateLimits.key });
    return deleted.length;
  }
}
