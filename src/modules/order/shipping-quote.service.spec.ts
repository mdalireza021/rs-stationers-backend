import {
  SHIPPING_QUOTE_TTL_MS,
  ShippingQuoteService,
} from './shipping-quote.service.js';

const serviceWith = (secret: string) =>
  new ShippingQuoteService({
    get: () => secret,
  } as unknown as ConstructorParameters<typeof ShippingQuoteService>[0]);

const now = new Date('2026-12-04T12:00:00Z');
const shipping = {
  shippingMethodId: 1,
  name: 'Inside Dhaka',
  description: null,
  charge: 80,
  priceVersion: 2,
};

describe('ShippingQuoteService', () => {
  const quotes = serviceWith('unit-test-secret-of-at-least-32-bytes');
  const { token, expiresAt } = quotes.sign('customer:5', shipping, now);
  const verify = (
    given: string | null,
    { owner = 'customer:5', at = now, current = shipping } = {},
  ) => quotes.verify(given, owner, current, at);
  const codeOf = (run: () => void): unknown => {
    try {
      run();
    } catch (error) {
      return (error as { code?: string }).code;
    }
    return 'accepted';
  };

  it('accepts its own quote until it expires', () => {
    expect(expiresAt.getTime()).toBe(now.getTime() + SHIPPING_QUOTE_TTL_MS);
    const last = new Date(expiresAt.getTime() - 1);

    expect(codeOf(() => verify(token, { at: last }))).toBe('accepted');
    expect(codeOf(() => verify(token, { at: expiresAt }))).toBe(
      'SHIPPING_QUOTE_EXPIRED',
    );
  });

  it('refuses a missing quote', () => {
    expect(codeOf(() => verify(null))).toBe('SHIPPING_QUOTE_REQUIRED');
    expect(codeOf(() => verify(''))).toBe('SHIPPING_QUOTE_REQUIRED');
  });

  it("refuses an altered, foreign or another customer's quote", () => {
    const [body, signature] = token.split('.');
    const cheaper = Buffer.from(
      JSON.stringify({
        ...(JSON.parse(Buffer.from(body, 'base64url').toString()) as object),
        c: 0,
      }),
    ).toString('base64url');
    const foreign = serviceWith('another-secret-of-at-least-32-bytes!!').sign(
      'customer:5',
      shipping,
      now,
    ).token;

    for (const given of [
      `${cheaper}.${signature}`,
      `${body}.${signature}x`,
      `${token}.extra`,
      'not-a-token',
      foreign,
    ]) {
      expect(codeOf(() => verify(given))).toBe('SHIPPING_QUOTE_INVALID');
    }
    expect(codeOf(() => verify(token, { owner: 'customer:6' }))).toBe(
      'SHIPPING_QUOTE_INVALID',
    );
  });

  it('says whether the method or the charge changed', () => {
    expect(
      codeOf(() =>
        verify(token, { current: { ...shipping, shippingMethodId: 2 } }),
      ),
    ).toBe('SHIPPING_METHOD_CHANGED');
    expect(
      codeOf(() =>
        verify(token, {
          current: { ...shipping, charge: 90, priceVersion: 3 },
        }),
      ),
    ).toBe('SHIPPING_PRICE_CHANGED');
  });
});
