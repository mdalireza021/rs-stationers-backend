/** One attribute value, as combinations and cart lines refer to it. */
export interface AttributeValuePair {
  attributeId: number;
  valueId: number;
}

/**
 * A stable key for a set of attribute values, e.g. `1:12|2:21`; '' for none.
 * Sorted by attribute, then value, so the order the values were given in
 * does not matter. Cart lines and combinations use the same key, so a stock
 * update can find a combination with one query.
 */
export const attributeValueKey = (
  pairs: readonly AttributeValuePair[],
): string =>
  [...pairs]
    .sort((a, b) => a.attributeId - b.attributeId || a.valueId - b.valueId)
    .map((pair) => `${pair.attributeId}:${pair.valueId}`)
    .join('|');
