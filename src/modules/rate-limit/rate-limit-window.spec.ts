import {
  nextRateLimitWindow,
  rateLimitPipeline,
  type RateLimitWindow,
  toThrottlerRecord,
} from './rate-limit-window.js';

const MINUTE = 60_000;
const t0 = new Date('2026-12-05T12:00:00Z');
const at = (ms: number) => new Date(t0.getTime() + ms);

/** Counts `times` requests, `stepMs` apart, from `start`. */
const count = (
  times: number,
  stepMs: number,
  options: { limit: number; blockMs: number; start?: RateLimitWindow | null },
  startMs = 0,
) => {
  let window = options.start ?? null;
  for (let i = 0; i < times; i++) {
    window = nextRateLimitWindow(
      window,
      MINUTE,
      options.limit,
      options.blockMs,
      at(startMs + i * stepMs),
    );
  }
  return window!;
};

describe('nextRateLimitWindow', () => {
  it('starts a window with the first request', () => {
    expect(nextRateLimitWindow(null, MINUTE, 3, MINUTE, t0)).toEqual({
      hits: 1,
      windowEndsAt: at(MINUTE),
      blockedUntil: null,
      expiresAt: at(MINUTE),
    });
  });

  it('counts within the window, and blocks the request that passes the limit', () => {
    expect(count(3, 1000, { limit: 3, blockMs: 5 * MINUTE })).toMatchObject({
      hits: 3,
      blockedUntil: null,
    });
    expect(count(4, 1000, { limit: 3, blockMs: 5 * MINUTE })).toEqual({
      hits: 4,
      windowEndsAt: at(MINUTE),
      blockedUntil: at(3000 + 5 * MINUTE),
      expiresAt: at(3000 + 5 * MINUTE),
    });
  });

  it('does not count blocked requests', () => {
    const blocked = count(4, 1000, { limit: 3, blockMs: 5 * MINUTE });
    const later = nextRateLimitWindow(
      blocked,
      MINUTE,
      3,
      5 * MINUTE,
      at(2 * MINUTE),
    );

    expect(later).toEqual(blocked);
  });

  it('starts again once the block or the window is over', () => {
    const blocked = count(4, 1000, { limit: 3, blockMs: 5 * MINUTE });
    expect(
      nextRateLimitWindow(blocked, MINUTE, 3, 5 * MINUTE, at(6 * MINUTE)),
    ).toEqual({
      hits: 1,
      windowEndsAt: at(7 * MINUTE),
      blockedUntil: null,
      expiresAt: at(7 * MINUTE),
    });

    const counted = count(2, 1000, { limit: 3, blockMs: MINUTE });
    expect(
      nextRateLimitWindow(counted, MINUTE, 3, MINUTE, at(MINUTE)),
    ).toMatchObject({ hits: 1, windowEndsAt: at(2 * MINUTE) });
  });

  it('blocks until the window ends when there is no block length', () => {
    expect(count(4, 1000, { limit: 3, blockMs: 0 })).toMatchObject({
      blockedUntil: at(MINUTE),
      expiresAt: at(MINUTE),
    });
  });
});

describe('toThrottlerRecord', () => {
  it('gives the times left in whole seconds, rounded up', () => {
    expect(
      toThrottlerRecord(
        { hits: 2, windowEndsAt: at(30_500), blockedUntil: null },
        t0,
      ),
    ).toEqual({
      totalHits: 2,
      timeToExpire: 31,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(
      toThrottlerRecord(
        { hits: 4, windowEndsAt: at(10_000), blockedUntil: at(90_000) },
        t0,
      ),
    ).toEqual({
      totalHits: 4,
      timeToExpire: 10,
      isBlocked: true,
      timeToBlockExpire: 90,
    });
  });

  it('treats a block that has ended as no block', () => {
    expect(
      toThrottlerRecord(
        { hits: 4, windowEndsAt: at(-1000), blockedUntil: at(-1) },
        t0,
      ),
    ).toMatchObject({
      isBlocked: false,
      timeToExpire: 0,
      timeToBlockExpire: 0,
    });
  });
});

describe('rateLimitPipeline', () => {
  it('computes the window from the stored record in three stages', () => {
    const pipeline = rateLimitPipeline(MINUTE, 3, 5 * MINUTE, t0);

    expect(pipeline).toHaveLength(3);
    expect(Object.keys(pipeline[0].$set)).toEqual([
      'hits',
      'windowEndsAt',
      'blockedUntil',
    ]);
    // The block starts now and lasts the block length.
    expect(JSON.stringify(pipeline[1])).toContain(at(5 * MINUTE).toISOString());
    expect(Object.keys(pipeline[2].$set)).toEqual(['expiresAt']);
  });

  it('blocks until the window ends when there is no block length', () => {
    expect(JSON.stringify(rateLimitPipeline(MINUTE, 3, 0, t0)[1])).toContain(
      '"$windowEndsAt"',
    );
  });
});
