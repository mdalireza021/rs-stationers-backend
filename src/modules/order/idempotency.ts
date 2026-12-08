import { createHash } from 'node:crypto';
import { UnprocessableEntityException } from '@nestjs/common';
import type { Order } from './schemas/order.schema.js';

export const IDEMPOTENCY_KEY_REUSED_MESSAGE =
  'This Idempotency-Key was used for another order';

/** A checkout confirmation, as its `Idempotency-Key` names it. */
export interface IdempotentRequest {
  idempotencyKey: string;
  /** `requestHashOf` the confirmation's body. */
  requestHash: string;
}

/**
 * The value as plain JSON that is the same for the same request: object keys
 * sorted, null and undefined properties left out, text trimmed.
 */
function canonical(value: unknown): unknown {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .flatMap((key) => {
          const entry: unknown = (value as Record<string, unknown>)[key];
          return entry === null || entry === undefined
            ? []
            : [[key, canonical(entry)]];
        }),
    );
  }
  return value;
}

/** SHA-256 (hex) of a request body, the same for the same request. */
export function requestHashOf(body: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonical(body) ?? null))
    .digest('hex');
}

/**
 * The order an earlier request with the same `Idempotency-Key` placed, as the
 * answer to a retry: only if that request had the same body. Orders placed
 * before the hash was stored match any body.
 * @throws UnprocessableEntityException when the key was used for another
 *   body: nothing is placed.
 */
export function retriedOrder(order: Order, requestHash: string): Order {
  if (order.requestHash && order.requestHash !== requestHash) {
    throw new UnprocessableEntityException({
      message: IDEMPOTENCY_KEY_REUSED_MESSAGE,
      errors: [
        'Send a new Idempotency-Key for a new order, and the same body when retrying one',
      ],
    });
  }
  return order;
}
