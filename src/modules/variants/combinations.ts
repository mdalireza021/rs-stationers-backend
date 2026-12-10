/** Most combinations one preview or save may have. */
export const MAX_COMBINATIONS = 200;
export const MAX_AXES = 5;
export const MAX_SKU_LENGTH = 100;

/**
 * The canonical key of a combination: `attributeId:optionId` pairs sorted by
 * attribute id, so the order they are given in does not matter. The database
 * recomputes it from the value rows (migration `0011`); keep the two alike.
 */
export const combinationKey = (
  pairs: readonly { attributeId: string; optionId: string }[],
): string =>
  [...pairs]
    .sort((a, b) => (a.attributeId < b.attributeId ? -1 : 1))
    .map((pair) => `${pair.attributeId}:${pair.optionId}`)
    .join(',');

/** Every way of taking one item from each list; the first list changes slowest. */
export const cartesian = <T>(lists: readonly (readonly T[])[]): T[][] =>
  lists.reduce<T[][]>(
    (rows, list) => rows.flatMap((row) => list.map((item) => [...row, item])),
    [[]],
  );

const skuPart = (text: string): string =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * A suggested SKU such as `TSHIRT-BLACK-M`. A value with no Latin letters or
 * digits (Bangla, say) is replaced by its option code, so SKUs stay distinct.
 */
export function suggestSku(
  prefix: string,
  options: readonly { value: string; code: number }[],
): string {
  const parts = [
    skuPart(prefix) || 'SKU',
    ...options.map((option) => skuPart(option.value) || String(option.code)),
  ];
  return parts.join('-').slice(0, MAX_SKU_LENGTH).replace(/-+$/, '');
}
