import { Injectable } from '@nestjs/common';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import { combinationKey } from './combinations.js';
import type {
  VariantCreateDto,
  VariantDto,
  VariantUpdateDto,
} from './dto/variant.dto.js';
import { VariantAxesService, type Axis } from './variant-axes.service.js';
import {
  translatingConstraints,
  VariantErrorCode,
  VariantException,
} from './variants.errors.js';
import {
  VariantsRepository,
  type ProductRef,
  type VariantWithValues,
} from './variants.repository.js';

export interface Choice {
  attributeId: string;
  optionId: string;
}

const invalid = (...details: string[]) =>
  new VariantException(VariantErrorCode.InvalidVariant, ...details);

/** One option per axis, from option codes given in any order. */
export function choose(
  axes: readonly Axis[],
  optionCodes: readonly number[],
): Choice[] {
  const choices: Choice[] = [];
  const used = new Set<number>();
  for (const { attribute, options } of axes) {
    const codes = optionCodes.filter((code) => options.has(code));
    if (codes.length !== 1) {
      throw invalid(`optionIds needs exactly one option of ${attribute.name}`);
    }
    used.add(codes[0]);
    choices.push({
      attributeId: attribute.id,
      optionId: options.get(codes[0])!.id,
    });
  }
  if (used.size !== optionCodes.length) {
    throw invalid('optionIds has an option that belongs to no axis');
  }
  return choices;
}

export const toVariantDto = (
  product: ProductRef,
  row: VariantWithValues,
): VariantDto => ({
  variantId: row.code,
  productId: product.code,
  sku: row.sku,
  barcode: row.barcode,
  status: row.status,
  isDefault: row.isDefault,
  position: row.position,
  combinationKey: row.combinationKey,
  weightGrams: row.weightGrams,
  lengthMm: row.lengthMm,
  widthMm: row.widthMm,
  heightMm: row.heightMm,
  orderMinimumQuantity: row.orderMinimumQuantity,
  orderMaximumQuantity: row.orderMaximumQuantity,
  values: row.values.map((value) => ({
    attributeId: value.attributeCode,
    attributeName: value.attributeName,
    optionId: value.optionCode,
    value: value.value,
    swatchHex: value.swatchHex,
  })),
});

/** The columns a form sets besides the combination. */
export const details = (form: VariantCreateDto) => {
  const minimum = form.orderMinimumQuantity ?? 1;
  const maximum = form.orderMaximumQuantity ?? 10_000;
  if (maximum < minimum) {
    throw invalid(
      'orderMaximumQuantity must not be less than orderMinimumQuantity',
    );
  }
  return {
    sku: form.sku,
    barcode: form.barcode || null,
    weightGrams: form.weightGrams ?? null,
    lengthMm: form.lengthMm ?? null,
    widthMm: form.widthMm ?? null,
    heightMm: form.heightMm ?? null,
    orderMinimumQuantity: minimum,
    orderMaximumQuantity: maximum,
  };
};

/** Manual management of a product's variants. */
@Injectable()
export class VariantsService {
  constructor(
    private readonly variants: VariantsRepository,
    private readonly axes: VariantAxesService,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(productCode: number): Promise<VariantDto[]> {
    const product = await this.axes.requireProduct(productCode);
    const rows = await this.variants.list(product.id);
    return rows.map((row) => toVariantDto(product, row));
  }

  async get(productCode: number, variantCode: number): Promise<VariantDto> {
    const product = await this.axes.requireProduct(productCode);
    const row = this.find(await this.variants.list(product.id), variantCode);
    return toVariantDto(product, row);
  }

  async create(
    productCode: number,
    form: VariantCreateDto,
  ): Promise<VariantDto> {
    const code = await this.ids.next(ID_SEQUENCES.CATALOG_VARIANT);
    await this.write(productCode, async (product, live, tx) => {
      if (product.productType === 'SIMPLE' && live.length > 0) {
        throw new VariantException(VariantErrorCode.SimpleHasVariant);
      }
      const choices = await this.choicesFor(product, form.optionIds ?? [], tx);
      const key = combinationKey(choices);
      this.refuseExisting(live, key);

      const isDefault = live.length === 0 || form.isDefault === true;
      if (isDefault) await this.variants.clearDefault(product.id, tx);
      const id = await this.variants.insert(
        {
          ...details(form),
          code,
          productId: product.id,
          combinationKey: key,
          status: form.status ?? 'ACTIVE',
          isDefault,
          position:
            form.position ?? Math.max(-1, ...live.map((v) => v.position)) + 1,
        },
        tx,
      );
      await this.variants.addValues(
        choices.map((c) => ({ ...c, variantId: id, productId: product.id })),
        tx,
      );
    });
    return this.get(productCode, code);
  }

  /** Replaces a variant. `optionIds`, `status`, `position` stay if left out. */
  async update(
    productCode: number,
    variantCode: number,
    form: VariantUpdateDto,
  ): Promise<VariantDto> {
    await this.write(productCode, async (product, live, tx) => {
      const variant = this.find(live, variantCode);
      const change = {
        ...details(form),
        status: form.status ?? variant.status,
        position: form.position ?? variant.position,
      };
      if (form.optionIds) {
        const choices = await this.choicesFor(product, form.optionIds, tx);
        const key = combinationKey(choices);
        if (key !== variant.combinationKey) {
          this.refuseExisting(live, key);
          await this.variants.removeValues(variant.id, tx);
          await this.variants.addValues(
            choices.map((c) => ({
              ...c,
              variantId: variant.id,
              productId: product.id,
            })),
            tx,
          );
          Object.assign(change, { combinationKey: key });
        }
      }
      // The default only moves to another variant, so there is always one.
      if (form.isDefault && !variant.isDefault) {
        await this.variants.clearDefault(product.id, tx);
        Object.assign(change, { isDefault: true });
      }
      await this.variants.update(variant.id, change, tx);
    });
    return this.get(productCode, variantCode);
  }

  async setStatus(
    productCode: number,
    variantCode: number,
    status: VariantDto['status'],
  ): Promise<VariantDto> {
    await this.write(productCode, async (_, live, tx) => {
      const variant = this.find(live, variantCode);
      await this.variants.update(variant.id, { status }, tx);
    });
    return this.get(productCode, variantCode);
  }

  /** Soft delete: the SKU stays reserved. The next variant becomes default. */
  async delete(productCode: number, variantCode: number): Promise<void> {
    await this.write(productCode, async (_, live, tx) => {
      const variant = this.find(live, variantCode);
      await this.variants.update(
        variant.id,
        { deletedAt: new Date(), isDefault: false },
        tx,
      );
      const next = live.find((v) => v.id !== variant.id);
      if (variant.isDefault && next) {
        await this.variants.update(next.id, { isDefault: true }, tx);
      }
    });
  }

  /** A change to a product's variants, with the product locked. */
  private async write(
    productCode: number,
    work: (
      product: ProductRef,
      live: VariantWithValues[],
      tx: Transaction,
    ) => Promise<void>,
  ): Promise<void> {
    await translatingConstraints(() =>
      this.transactions.run(async (tx) => {
        const product = await this.axes.requireProduct(productCode, tx, true);
        await work(product, await this.variants.list(product.id, tx), tx);
      }),
    );
  }

  private async choicesFor(
    product: ProductRef,
    optionCodes: readonly number[],
    tx: Transaction,
  ): Promise<Choice[]> {
    const rows = await this.variants.axes(product.id, tx);
    if (product.productType === 'VARIABLE' && rows.length === 0) {
      throw invalid('Set the variant axes of this product first');
    }
    const axes = await this.axes.resolve(
      product,
      rows.map((row) => row.attribute.code),
      tx,
    );
    return choose(axes, optionCodes);
  }

  private find(
    live: readonly VariantWithValues[],
    code: number,
  ): VariantWithValues {
    const variant = live.find((v) => v.code === code);
    if (!variant) {
      throw new VariantException(VariantErrorCode.VariantNotFound);
    }
    return variant;
  }

  private refuseExisting(
    live: readonly VariantWithValues[],
    key: string,
  ): void {
    const existing = live.find((v) => v.combinationKey === key);
    if (existing) {
      throw new VariantException(
        VariantErrorCode.CombinationExists,
        `Variant ${existing.code} (${existing.sku}) has this combination`,
      );
    }
  }
}
