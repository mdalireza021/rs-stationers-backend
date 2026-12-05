import {
  describeRateLimit,
  RATE_LIMITS,
  rateLimitTracker,
} from './rate-limit.decorator.js';

describe('rateLimitTracker', () => {
  it('counts a signed-in customer as the customer, anyone else by IP address', () => {
    expect(
      rateLimitTracker({ user: { customerId: 5 }, ip: '203.0.113.7' }),
    ).toBe('customer:5');
    expect(rateLimitTracker({ user: null, ip: '203.0.113.7' })).toBe(
      'ip:203.0.113.7',
    );
    expect(rateLimitTracker({})).toBe('ip:unknown');
  });
});

describe('describeRateLimit', () => {
  it('reads as a sentence for the docs', () => {
    expect(describeRateLimit(RATE_LIMITS.signIn)).toBe(
      '20 requests a minute per IP address',
    );
    expect(describeRateLimit(RATE_LIMITS.passwordRecovery)).toBe(
      '5 requests in 15 minutes per IP address',
    );
  });
});
