import { attributeValueKey } from './attribute-key.js';
import type { ProductInput } from './product.repository.js';
import type {
  Product,
  ProductAttributeCombination,
} from './schemas/product.schema.js';

/**
 * What an admin form sets on a product. A null `published` or stock keeps
 * the stored value: orders take stock all the time, so a form that leaves
 * stock out must never write back the stock it read earlier.
 */
export type ProductReplacement = Omit<
  ProductInput,
  'published' | 'stockQuantity' | 'combinations'
> & {
  published: boolean | null;
  stockQuantity: number | null;
  combinations: CombinationReplacement[];
};

export type CombinationReplacement = Omit<
  ProductAttributeCombination,
  'stockQuantity'
> & {
  /** Null keeps the stock of the stored combination with the same values. */
  stockQuantity: number | null;
};

/** What a replacement keeps from the stored product. */
export type StoredValues = Pick<
  Product,
  'published' | 'stockQuantity' | 'combinations'
>;

/**
 * The product to save: the replacement, with the stored values where it has
 * none. Without a stored product (a new one), it is published with no stock.
 * A combination's stock is found by its values, so it follows the
 * combination even when the form reorders them; a new combination has none.
 */
export function withStoredValues(
  replacement: ProductReplacement,
  stored: StoredValues | null,
): ProductInput {
  const storedStock = new Map(
    (stored?.combinations ?? []).map((combination) => [
      attributeValueKey(combination.attributes),
      combination.stockQuantity,
    ]),
  );
  return {
    ...replacement,
    published: replacement.published ?? stored?.published ?? true,
    stockQuantity: replacement.stockQuantity ?? stored?.stockQuantity ?? 0,
    combinations: replacement.combinations.map((combination) => ({
      ...combination,
      stockQuantity:
        combination.stockQuantity ??
        storedStock.get(attributeValueKey(combination.attributes)) ??
        0,
    })),
  };
}
