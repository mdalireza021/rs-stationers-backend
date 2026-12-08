import { byDisplayOrder } from './display-order.js';
import { roundMoney } from './price.formatter.js';
import type {
  AttributeSelection,
  ProductVariantResolver,
  ResolvedVariant,
} from './product-variant.resolver.js';
import type {
  CombinationAttribute,
  Product,
  ProductAttribute,
  ProductAttributeValue,
} from './schemas/product.schema.js';

/** The price a product list shows for a product. */
export interface OverviewPrice {
  /** The lowest price the product sells at. */
  price: number;
  /** The old price of that variant, if any. */
  oldPrice: number | null;
  /** True when other choices cost more: the list shows "From" the price. */
  priceVaries: boolean;
}

/** The value with the lowest price adjustment; the first in display order on a tie. */
const cheapestValue = (attribute: ProductAttribute): ProductAttributeValue =>
  byDisplayOrder(attribute.values).reduce((cheapest, value) =>
    value.priceAdjustment < cheapest.priceAdjustment ? value : cheapest,
  );

/** A combination's values as selections, one per attribute. */
const toSelections = (
  pairs: readonly CombinationAttribute[],
): AttributeSelection[] => {
  const byAttribute = new Map<number, number[]>();
  for (const { attributeId, valueId } of pairs) {
    byAttribute.set(attributeId, [
      ...(byAttribute.get(attributeId) ?? []),
      valueId,
    ]);
  }
  return [...byAttribute].map(([attributeId, valueIds]) => ({
    attributeId,
    valueIds,
  }));
};

/**
 * The lowest price the product can be bought at, for product lists, as
 * nopCommerce's "From" price. Each combination the store sells is a
 * candidate (whatever its stock); required attributes no combination covers
 * take their cheapest value, and optional extras none. A product whose
 * candidates cannot be resolved shows its base price.
 */
export function overviewPrice(
  product: Product,
  resolver: ProductVariantResolver,
): OverviewPrice {
  const covered = new Set(
    product.combinations.flatMap((combination) =>
      combination.attributes.map((pair) => pair.attributeId),
    ),
  );
  const uncovered = product.attributes.filter(
    (attribute) =>
      !covered.has(attribute.attributeId) && attribute.values.length > 0,
  );
  const requiredExtras: AttributeSelection[] = uncovered
    .filter((attribute) => attribute.isRequired)
    .map((attribute) => ({
      attributeId: attribute.attributeId,
      valueIds: [cheapestValue(attribute).valueId],
    }));

  const bases =
    product.combinations.length > 0
      ? product.combinations.map((combination) =>
          toSelections(combination.attributes),
        )
      : [[]];
  const candidates: ResolvedVariant[] = [];
  for (const base of bases) {
    const resolution = resolver.resolve(product, [...base, ...requiredExtras]);
    if (
      resolution.ok &&
      resolution.variant.isSelectionComplete &&
      resolution.variant.isAvailable
    ) {
      candidates.push(resolution.variant);
    }
  }

  if (candidates.length === 0) {
    return {
      price: roundMoney(product.price),
      oldPrice: product.oldPrice === null ? null : roundMoney(product.oldPrice),
      priceVaries: false,
    };
  }

  const lowest = candidates.reduce((best, variant) =>
    variant.price < best.price ? variant : best,
  );
  // Choices outside the combinations change the price too: another value
  // of a required attribute, or any priced optional extra.
  const extrasVary = uncovered.some((attribute) => {
    const base = attribute.isRequired
      ? cheapestValue(attribute).priceAdjustment
      : 0;
    return attribute.values.some((value) => value.priceAdjustment !== base);
  });

  return {
    price: lowest.price,
    oldPrice: lowest.oldPrice,
    priceVaries:
      extrasVary ||
      candidates.some((variant) => variant.price !== lowest.price),
  };
}

/** Whether any combination, or the product itself without them, has stock. */
export function hasStock(product: Product): boolean {
  return product.combinations.length > 0
    ? product.combinations.some((combination) => combination.stockQuantity > 0)
    : product.stockQuantity > 0;
}
