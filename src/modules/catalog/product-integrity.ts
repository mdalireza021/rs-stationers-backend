import { AttributeControlType } from './schemas/attribute-control-type.js';
import type { Product } from './schemas/product.schema.js';

/** The parts of a product its integrity depends on. */
export type ProductIntegrityInput = Pick<
  Product,
  | 'attributes'
  | 'combinations'
  | 'pictures'
  | 'orderMinimumQuantity'
  | 'orderMaximumQuantity'
>;

const duplicates = (ids: readonly number[]): number[] => [
  ...new Set(ids.filter((id, index) => ids.indexOf(id) !== index)),
];

/**
 * Every rule a product breaks that would make its page fail or the product
 * impossible to buy; empty when it is consistent. Checked when a product is
 * validated or saved (the seed validates every product).
 */
export function productIntegrityErrors(
  product: ProductIntegrityInput,
): string[] {
  const errors: string[] = [];
  const pictureIds = new Set(product.pictures.map((p) => p.pictureId));
  const hasPicture = (pictureId: number | null) =>
    pictureId === null || pictureIds.has(pictureId);

  for (const id of duplicates(product.pictures.map((p) => p.pictureId))) {
    errors.push(`Picture id ${id} is used more than once`);
  }
  if (product.orderMinimumQuantity > product.orderMaximumQuantity) {
    errors.push(
      `The minimum quantity (${product.orderMinimumQuantity}) is above the maximum (${product.orderMaximumQuantity})`,
    );
  }

  for (const id of duplicates(product.attributes.map((a) => a.attributeId))) {
    errors.push(`Attribute id ${id} is used more than once`);
  }
  for (const attribute of product.attributes) {
    const label = `Attribute ${attribute.attributeId} (${attribute.name})`;
    if (attribute.isRequired && attribute.values.length === 0) {
      errors.push(`${label} is required but has no values`);
    }
    for (const id of duplicates(attribute.values.map((v) => v.valueId))) {
      errors.push(`${label} uses value id ${id} more than once`);
    }
    for (const value of attribute.values) {
      if (!hasPicture(value.pictureId)) {
        errors.push(
          `${label} value ${value.valueId} shows picture ${value.pictureId}, which the product does not have`,
        );
      }
    }
  }

  const seenCombinations = new Set<string>();
  product.combinations.forEach((combination, index) => {
    const label = `Combination ${index + 1}`;
    if (combination.attributes.length === 0) {
      errors.push(`${label} has no attribute values`);
    }
    const valueCounts = new Map<number, number>();
    for (const { attributeId, valueId } of combination.attributes) {
      const attribute = product.attributes.find(
        (candidate) => candidate.attributeId === attributeId,
      );
      if (!attribute) {
        errors.push(`${label} uses unknown attribute ${attributeId}`);
        continue;
      }
      if (!attribute.values.some((value) => value.valueId === valueId)) {
        errors.push(
          `${label} uses value ${valueId}, which attribute ${attributeId} does not have`,
        );
      }
      valueCounts.set(attributeId, (valueCounts.get(attributeId) ?? 0) + 1);
      if (
        attribute.controlType !== AttributeControlType.Checkboxes &&
        valueCounts.get(attributeId) === 2
      ) {
        errors.push(
          `${label} gives single-choice attribute ${attributeId} several values`,
        );
      }
    }
    if (!hasPicture(combination.pictureId)) {
      errors.push(
        `${label} shows picture ${combination.pictureId}, which the product does not have`,
      );
    }

    const key = combination.attributes
      .map(({ attributeId, valueId }) => `${attributeId}:${valueId}`)
      .sort()
      .join('|');
    if (seenCombinations.has(key)) {
      errors.push(`${label} repeats an earlier combination`);
    }
    seenCombinations.add(key);
  });

  return errors;
}
