import type {
  CatalogAttributeScope,
  CatalogInputType,
} from '../../database/schema/product-catalog.js';

export const MAX_TEXT_VALUE_LENGTH = 5000;
/** `numeric(14,4)`: ten digits before the point, four after. */
export const MAX_NUMBER_VALUE = 9_999_999_999.9999;

/** One specification as the admin sends it; ids are the public numbers. */
export interface SpecificationInput {
  attributeId: number;
  textValue?: string | null;
  numberValue?: number | null;
  booleanValue?: boolean | null;
  optionIds?: number[] | null;
}

/** An attribute of the product's categories, as validation needs it. */
export interface AllowedAttribute {
  id: string;
  code: number;
  name: string;
  inputType: CatalogInputType;
  scope: CatalogAttributeScope;
  required: boolean;
  /** Option code to option row id. */
  options: ReadonlyMap<number, string>;
}

/** A `product_attribute_values` row, without the product. */
export interface SpecificationRow {
  attributeId: string;
  inputType: CatalogInputType;
  optionId?: string;
  valueText?: string;
  valueNumber?: string;
  valueBoolean?: boolean;
  displayOrder: number;
}

const FIELD: Record<CatalogInputType, keyof SpecificationInput> = {
  TEXT: 'textValue',
  NUMBER: 'numberValue',
  BOOLEAN: 'booleanValue',
  SELECT: 'optionIds',
  MULTI_SELECT: 'optionIds',
};
const VALUE_FIELDS = [
  'textValue',
  'numberValue',
  'booleanValue',
  'optionIds',
] as const;

const isNumberValue = (value: number): boolean =>
  Number.isFinite(value) &&
  Math.abs(value) <= MAX_NUMBER_VALUE &&
  Math.abs(value * 10_000 - Math.round(value * 10_000)) < 1e-3;

/**
 * Checks a product's whole specification list against the attributes its
 * categories allow, and turns it into rows. Every problem is reported; the
 * rows are only meaningful when `errors` is empty.
 */
export function validateSpecifications(
  inputs: readonly SpecificationInput[],
  allowed: readonly AllowedAttribute[],
): { rows: SpecificationRow[]; errors: string[] } {
  const byCode = new Map(allowed.map((a) => [a.code, a]));
  const rows: SpecificationRow[] = [];
  const errors: string[] = [];
  const seen = new Set<number>();

  inputs.forEach((input, displayOrder) => {
    const attribute = byCode.get(input.attributeId);
    if (!attribute) {
      errors.push(
        `Attribute ${input.attributeId} is not assigned to this product's categories`,
      );
      return;
    }
    const { name, inputType } = attribute;
    if (attribute.scope !== 'PRODUCT_SPECIFICATION') {
      errors.push(`${name} is a variant option, not a specification`);
      return;
    }
    if (seen.has(attribute.code)) {
      errors.push(`${name} is given more than once`);
      return;
    }
    seen.add(attribute.code);

    const field = FIELD[inputType];
    const given = VALUE_FIELDS.filter((key) => input[key] != null);
    if (given.length !== 1 || given[0] !== field) {
      errors.push(`${name} (${inputType}) takes ${field} only`);
      return;
    }
    const base = { attributeId: attribute.id, inputType, displayOrder };

    switch (inputType) {
      case 'TEXT': {
        const valueText = input.textValue!.trim();
        if (!valueText || valueText.length > MAX_TEXT_VALUE_LENGTH) {
          errors.push(
            `${name} must have 1 to ${MAX_TEXT_VALUE_LENGTH} characters`,
          );
        } else rows.push({ ...base, valueText });
        return;
      }
      case 'NUMBER': {
        const value = input.numberValue!;
        if (!isNumberValue(value)) {
          errors.push(`${name} must be a number with at most 4 decimals`);
        } else rows.push({ ...base, valueNumber: String(value) });
        return;
      }
      case 'BOOLEAN':
        rows.push({ ...base, valueBoolean: input.booleanValue! });
        return;
      case 'SELECT':
      case 'MULTI_SELECT': {
        const codes = input.optionIds!;
        if (codes.length === 0) {
          errors.push(`${name} needs an option`);
        } else if (inputType === 'SELECT' && codes.length > 1) {
          errors.push(`${name} takes one option`);
        } else if (new Set(codes).size !== codes.length) {
          errors.push(`${name} repeats an option`);
        } else {
          for (const code of codes) {
            const optionId = attribute.options.get(code);
            if (optionId) rows.push({ ...base, optionId });
            else errors.push(`${name} has no option ${code}`);
          }
        }
        return;
      }
    }
  });

  for (const attribute of allowed) {
    if (
      attribute.required &&
      attribute.scope === 'PRODUCT_SPECIFICATION' &&
      !seen.has(attribute.code)
    ) {
      errors.push(`${attribute.name} is required`);
    }
  }
  return { rows, errors };
}
