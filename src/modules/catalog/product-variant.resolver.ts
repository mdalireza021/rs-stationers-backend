import { Injectable } from '@nestjs/common';
import { attributeValueKey } from './attribute-key.js';
import { byDisplayOrder } from './display-order.js';
import { roundMoney } from './price.formatter.js';
import {
  AttributeControlType,
  type Product,
  type ProductAttribute,
  type ProductAttributeValue,
} from './schemas/product.schema.js';

/** The values a customer picked for one attribute. */
export interface AttributeSelection {
  attributeId: number;
  valueIds: number[];
}

/** What a product costs and whether it can be bought, for one selection. */
export interface ResolvedVariant {
  /** The selection without empty entries or repeated values, sorted by id. */
  selections: AttributeSelection[];
  /** The same selection as a stable key, e.g. `1:12|2:21`; '' for none. */
  selectionKey: string;
  /** Required attributes with no value selected, in display order. */
  missingAttributeIds: number[];
  isSelectionComplete: boolean;
  /**
   * False when no combination sells this selection: a complete selection
   * that is not a combination, or a partial one that no combination extends.
   */
  isAvailable: boolean;
  price: number;
  /** Null when the product has no old price. */
  oldPrice: number | null;
  sku: string | null;
  /**
   * Stock of the selected variant. For a partial selection of a product with
   * combinations: the total stock of every combination still possible.
   */
  stockQuantity: number;
  inStock: boolean;
  /**
   * Where the variant's stock is kept: the `attributesKey` of its
   * combination, or null for the product's own `stockQuantity` (a product
   * without combinations). Also null when no single combination matches.
   */
  stockKey: string | null;
  pictureId: number | null;
}

export type VariantResolution =
  { ok: true; variant: ResolvedVariant } | { ok: false; errors: string[] };

interface ChosenAttribute {
  attribute: ProductAttribute;
  values: ProductAttributeValue[];
}

const pairKey = attributeValueKey;

const sum = (amounts: readonly number[]): number =>
  amounts.reduce((total, amount) => total + amount, 0);

/**
 * Works out the price, SKU, stock and picture of a product for the attribute
 * values a customer selected. Pure: the product page, the attribute change
 * and the cart all go through it, so they always agree.
 */
@Injectable()
export class ProductVariantResolver {
  /** The values marked pre-selected: what the product page starts with. */
  preselected(product: Product): AttributeSelection[] {
    return product.attributes.flatMap((attribute) => {
      const ids = byDisplayOrder(attribute.values)
        .filter((value) => value.isPreSelected)
        .map((value) => value.valueId);
      const valueIds =
        attribute.controlType === AttributeControlType.Checkboxes
          ? ids
          : ids.slice(0, 1);
      return valueIds.length > 0
        ? [{ attributeId: attribute.attributeId, valueIds }]
        : [];
    });
  }

  /**
   * Resolves a selection, which may be partial. Fails, listing every problem,
   * when an attribute or value is not the product's, an attribute is sent
   * twice, or a single-choice attribute gets several values.
   */
  resolve(
    product: Product,
    selections: readonly AttributeSelection[],
  ): VariantResolution {
    const errors: string[] = [];
    const chosen = new Map<number, ChosenAttribute>();

    for (const selection of selections) {
      const attribute = product.attributes.find(
        (candidate) => candidate.attributeId === selection.attributeId,
      );
      if (!attribute) {
        errors.push(
          `Attribute ${selection.attributeId} does not belong to this product`,
        );
        continue;
      }
      if (chosen.has(attribute.attributeId)) {
        errors.push(`${attribute.name} was sent more than once`);
        continue;
      }

      const valueIds = [...new Set(selection.valueIds)];
      const values: ProductAttributeValue[] = [];
      for (const valueId of valueIds) {
        const value = attribute.values.find(
          (candidate) => candidate.valueId === valueId,
        );
        if (value) values.push(value);
        else errors.push(`Value ${valueId} is not a ${attribute.name} option`);
      }
      if (
        attribute.controlType !== AttributeControlType.Checkboxes &&
        valueIds.length > 1
      ) {
        errors.push(`Choose only one ${attribute.name}`);
      }
      chosen.set(attribute.attributeId, { attribute, values });
    }

    if (errors.length > 0) return { ok: false, errors };
    return { ok: true, variant: this.price(product, chosen) };
  }

  private price(
    product: Product,
    chosen: ReadonlyMap<number, ChosenAttribute>,
  ): ResolvedVariant {
    const attributes = byDisplayOrder(product.attributes);
    const selectedValues = attributes.flatMap((attribute) =>
      byDisplayOrder(chosen.get(attribute.attributeId)?.values ?? []).map(
        (value) => ({ attributeId: attribute.attributeId, value }),
      ),
    );
    const missingAttributeIds = [
      ...new Set(
        attributes
          .filter(
            (attribute) =>
              attribute.isRequired &&
              !chosen.get(attribute.attributeId)?.values.length,
          )
          .map((attribute) => attribute.attributeId),
      ),
    ];

    const selections = [...chosen.values()]
      .filter(({ values }) => values.length > 0)
      .map(({ attribute, values }) => ({
        attributeId: attribute.attributeId,
        valueIds: values.map((value) => value.valueId).sort((a, b) => a - b),
      }))
      .sort((a, b) => a.attributeId - b.attributeId);
    const pairs = selections.flatMap(({ attributeId, valueIds }) =>
      valueIds.map((valueId) => ({ attributeId, valueId })),
    );
    const selectionKey = pairKey(pairs);
    const isSelectionComplete = missingAttributeIds.length === 0;

    // Combinations are matched on the attributes they cover only, so an
    // extra such as gift wrapping changes the price but not the variant.
    const coveredAttributeIds = new Set(
      product.combinations.flatMap((combination) =>
        combination.attributes.map((pair) => pair.attributeId),
      ),
    );
    const variantPairs = pairs.filter((pair) =>
      coveredAttributeIds.has(pair.attributeId),
    );
    const adjustmentOf = (covered: boolean): number =>
      sum(
        selectedValues
          .filter(
            ({ attributeId }) =>
              coveredAttributeIds.has(attributeId) === covered,
          )
          .map(({ value }) => value.priceAdjustment),
      );
    const variantAdjustment = adjustmentOf(true);
    const extrasAdjustment = adjustmentOf(false);
    const computedPrice = product.price + variantAdjustment + extrasAdjustment;
    const computedOldPrice =
      product.oldPrice === null
        ? null
        : product.oldPrice + variantAdjustment + extrasAdjustment;

    const valuePictureId =
      selectedValues.findLast(({ value }) => value.pictureId !== null)?.value
        .pictureId ?? null;
    const pictureId =
      valuePictureId ?? byDisplayOrder(product.pictures)[0]?.pictureId ?? null;

    const base = {
      selections,
      selectionKey,
      missingAttributeIds,
      isSelectionComplete,
      price: computedPrice,
      oldPrice: computedOldPrice,
      sku: product.sku,
      stockKey: null,
      pictureId,
    };
    let variant: Omit<ResolvedVariant, 'inStock'>;

    if (product.combinations.length === 0) {
      variant = {
        ...base,
        isAvailable: true,
        stockQuantity: product.stockQuantity,
      };
    } else if (isSelectionComplete) {
      const variantKey = pairKey(variantPairs);
      const combination = product.combinations.find(
        (candidate) => pairKey(candidate.attributes) === variantKey,
      );
      variant = combination
        ? {
            ...base,
            isAvailable: true,
            // An overridden price replaces the base price and the variant's
            // own adjustments; extras are still added on top.
            price:
              combination.overriddenPrice === null
                ? computedPrice
                : combination.overriddenPrice + extrasAdjustment,
            // An overridden price has no old price unless one is given, so
            // the product's old price never fakes a discount.
            oldPrice:
              combination.overriddenOldPrice !== null
                ? combination.overriddenOldPrice + extrasAdjustment
                : combination.overriddenPrice !== null
                  ? null
                  : computedOldPrice,
            sku: combination.sku ?? product.sku,
            stockQuantity: combination.stockQuantity,
            stockKey: variantKey,
            pictureId: combination.pictureId ?? pictureId,
          }
        : { ...base, isAvailable: false, stockQuantity: 0 };
    } else {
      const possible = product.combinations.filter((combination) => {
        const keys = new Set(
          combination.attributes.map(
            (pair) => `${pair.attributeId}:${pair.valueId}`,
          ),
        );
        return variantPairs.every((pair) =>
          keys.has(`${pair.attributeId}:${pair.valueId}`),
        );
      });
      variant = {
        ...base,
        isAvailable: possible.length > 0,
        stockQuantity: sum(
          possible.map((combination) => combination.stockQuantity),
        ),
      };
    }

    return {
      ...variant,
      price: roundMoney(Math.max(0, variant.price)),
      oldPrice:
        variant.oldPrice === null
          ? null
          : roundMoney(Math.max(0, variant.oldPrice)),
      inStock: variant.isAvailable && variant.stockQuantity > 0,
    };
  }
}
