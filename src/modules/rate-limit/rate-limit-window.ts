import type { PipelineStage } from 'mongoose';

/** One caller's count on one rate-limited route. */
export interface RateLimitWindow {
  hits: number;
  windowEndsAt: Date;
  blockedUntil: Date | null;
  /** When the record is no longer needed: the later of the two dates. */
  expiresAt: Date;
}

/** What the storage answers for one counted request. */
export interface ThrottlerRecord {
  /** Requests counted in the current window, this one included. */
  totalHits: number;
  /** Seconds until the window ends. */
  timeToExpire: number;
  /** Whether the caller is past the limit and refused. */
  isBlocked: boolean;
  /** Seconds until the block ends; 0 when not blocked. */
  timeToBlockExpire: number;
}

const EPOCH = new Date(0);

/** When a block that starts now ends: with no block length, with the window. */
const blockEnd = (
  windowEndsAt: Date,
  blockDurationMs: number,
  now: Date,
): Date =>
  blockDurationMs > 0
    ? new Date(now.getTime() + blockDurationMs)
    : new Date(windowEndsAt);

const laterOf = ({
  windowEndsAt,
  blockedUntil,
}: Pick<RateLimitWindow, 'windowEndsAt' | 'blockedUntil'>): Date =>
  blockedUntil && blockedUntil > windowEndsAt ? blockedUntil : windowEndsAt;

/**
 * Counts one request in fixed
 * windows: requests count until the window of `ttlMs` ends, and the request
 * that passes `limit` blocks the caller for `blockDurationMs`. Blocked
 * requests are not counted; the first request after a block starts a new
 * window. `rateLimitPipeline` does the same in MongoDB, in one atomic update.
 */
export function nextRateLimitWindow(
  previous: Omit<RateLimitWindow, 'expiresAt'> | null,
  ttlMs: number,
  limit: number,
  blockDurationMs: number,
  now: Date,
): RateLimitWindow {
  if (previous?.blockedUntil && previous.blockedUntil > now) {
    return { ...previous, expiresAt: laterOf(previous) };
  }
  const restart =
    !previous || previous.windowEndsAt <= now || previous.blockedUntil !== null;
  const hits = restart ? 1 : previous.hits + 1;
  const windowEndsAt = restart
    ? new Date(now.getTime() + ttlMs)
    : previous.windowEndsAt;
  const blockedUntil =
    hits > limit ? blockEnd(windowEndsAt, blockDurationMs, now) : null;
  return {
    hits,
    windowEndsAt,
    blockedUntil,
    expiresAt: laterOf({ windowEndsAt, blockedUntil }),
  };
}

/** `nextRateLimitWindow` as a MongoDB update pipeline, for an upsert. */
export function rateLimitPipeline(
  ttlMs: number,
  limit: number,
  blockDurationMs: number,
  now: Date,
): PipelineStage.Set[] {
  const blocked = { $gt: [{ $ifNull: ['$blockedUntil', EPOCH] }, now] };
  const restart = {
    $or: [
      { $lte: [{ $ifNull: ['$windowEndsAt', EPOCH] }, now] },
      // A block that has ended.
      { $ne: [{ $ifNull: ['$blockedUntil', null] }, null] },
    ],
  };
  return [
    {
      $set: {
        hits: {
          $cond: [
            blocked,
            '$hits',
            { $cond: [restart, 1, { $add: ['$hits', 1] }] },
          ],
        },
        windowEndsAt: {
          $cond: [
            blocked,
            '$windowEndsAt',
            {
              $cond: [
                restart,
                new Date(now.getTime() + ttlMs),
                '$windowEndsAt',
              ],
            },
          ],
        },
        blockedUntil: { $cond: [blocked, '$blockedUntil', null] },
      },
    },
    {
      $set: {
        blockedUntil: {
          $cond: [
            {
              $and: [
                { $eq: ['$blockedUntil', null] },
                { $gt: ['$hits', limit] },
              ],
            },
            blockDurationMs > 0
              ? new Date(now.getTime() + blockDurationMs)
              : '$windowEndsAt',
            '$blockedUntil',
          ],
        },
      },
    },
    {
      $set: {
        expiresAt: {
          $max: ['$windowEndsAt', { $ifNull: ['$blockedUntil', EPOCH] }],
        },
      },
    },
  ];
}

const secondsUntil = (at: Date, now: Date): number =>
  Math.max(0, Math.ceil((at.getTime() - now.getTime()) / 1000));

/** What `ThrottlerGuard` needs to know about a window, in seconds. */
export function toThrottlerRecord(
  window: Pick<RateLimitWindow, 'hits' | 'windowEndsAt' | 'blockedUntil'>,
  now: Date,
): ThrottlerRecord {
  const blockedUntil =
    window.blockedUntil && window.blockedUntil > now
      ? window.blockedUntil
      : null;
  return {
    totalHits: window.hits,
    timeToExpire: secondsUntil(window.windowEndsAt, now),
    isBlocked: blockedUntil !== null,
    timeToBlockExpire: blockedUntil ? secondsUntil(blockedUntil, now) : 0,
  };
}
