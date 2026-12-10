/**
 * Money as decimal text, matching `numeric(12,2)`. Compared as whole poisha in
 * `BigInt`, so no amount passes through floating point.
 */
export const MONEY_PATTERN = /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/;

/** The amount in hundredths. The text must match `MONEY_PATTERN`. */
export function toMinor(amount: string): bigint {
  if (!MONEY_PATTERN.test(amount)) {
    throw new RangeError(`Not an amount of money: ${amount}`);
  }
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
