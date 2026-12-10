import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import type { ResolvedShipping } from '../shipping/shipping-resolver.service.js';
import {
  ShippingErrorCode,
  ShippingException,
} from '../shipping/shipping.errors.js';

/** How long a quote can place an order. */
export const SHIPPING_QUOTE_TTL_MS = 15 * 60 * 1000;

/** A signed offer to deliver at a method's charge. */
export interface SignedShippingQuote {
  token: string;
  expiresAt: Date;
}

interface QuotePayload {
  /** The cart owner it was made for. */
  o: string;
  /** Shipping method id. */
  m: number;
  /** Price version. */
  v: number;
  /** Charge. */
  c: number;
  /** Expiry, in epoch milliseconds. */
  e: number;
}

const isPayload = (value: unknown): value is QuotePayload => {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.o === 'string' &&
    [p.m, p.v, p.c, p.e].every((n) => typeof n === 'number')
  );
};

/**
 * Shipping quotes without server-side state: the app keeps the signed token
 * from the summary and sends it back to place the order, which is refused
 * when the token expired or the method or its charge changed since.
 */
@Injectable()
export class ShippingQuoteService {
  private readonly key: Buffer;

  constructor(config: ConfigService<AppConfig, true>) {
    // A key of its own, so a quote can never pass for a sign-in token.
    this.key = createHmac(
      'sha256',
      config.get('auth.jwtSecret', { infer: true }),
    )
      .update('shipping-quote:v1')
      .digest();
  }

  sign(
    ownerKey: string,
    shipping: ResolvedShipping,
    now: Date,
  ): SignedShippingQuote {
    const expiresAt = new Date(now.getTime() + SHIPPING_QUOTE_TTL_MS);
    const payload: QuotePayload = {
      o: ownerKey,
      m: shipping.shippingMethodId,
      v: shipping.priceVersion,
      c: shipping.charge,
      e: expiresAt.getTime(),
    };
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return { token: `${body}.${this.signature(body)}`, expiresAt };
  }

  /**
   * @throws ShippingException SHIPPING_QUOTE_REQUIRED without a token,
   *   SHIPPING_QUOTE_INVALID for one this store did not give this customer,
   *   SHIPPING_QUOTE_EXPIRED, SHIPPING_METHOD_CHANGED or
   *   SHIPPING_PRICE_CHANGED. `data` goes with all of them.
   */
  verify(
    token: string | null | undefined,
    ownerKey: string,
    shipping: ResolvedShipping,
    now: Date,
    data?: object,
  ): void {
    const fail = (code: ShippingErrorCode, detail: string) =>
      new ShippingException(code, detail, data);
    if (!token) {
      throw fail(
        ShippingErrorCode.QuoteRequired,
        'Data.ShippingQuote is required: take it from the checkout summary',
      );
    }
    const payload = this.read(token);
    if (!payload || payload.o !== ownerKey) {
      throw fail(
        ShippingErrorCode.QuoteInvalid,
        'Get a new quote and try again',
      );
    }
    if (now.getTime() >= payload.e) {
      throw fail(
        ShippingErrorCode.QuoteExpired,
        'Review the order and confirm it again',
      );
    }
    if (payload.m !== shipping.shippingMethodId) {
      throw fail(
        ShippingErrorCode.MethodChanged,
        `Delivery to this address is now ${shipping.name}; review the order and confirm it again`,
      );
    }
    if (payload.v !== shipping.priceVersion || payload.c !== shipping.charge) {
      throw fail(
        ShippingErrorCode.PriceChanged,
        'Review the new shipping charge and confirm the order again',
      );
    }
  }

  private read(token: string): QuotePayload | null {
    const [body, signature, extra] = token.split('.');
    if (!body || !signature || extra !== undefined) return null;
    const expected = Buffer.from(this.signature(body));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      return null;
    }
    try {
      const payload: unknown = JSON.parse(
        Buffer.from(body, 'base64url').toString('utf8'),
      );
      return isPayload(payload) ? payload : null;
    } catch {
      return null;
    }
  }

  private signature(body: string): string {
    return createHmac('sha256', this.key).update(body).digest('base64url');
  }
}
