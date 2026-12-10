import { Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import {
  AttributeRepository,
  type AttributeRow,
  type Executor,
  type OptionRow,
} from '../attributes/attribute.repository.js';
import { CategoryAttributeRepository } from '../attributes/category-attribute.repository.js';
import { combinationKey, MAX_AXES } from './combinations.js';
import type { VariantAxisDto, VariantAxisFormDto } from './dto/variant.dto.js';
import { VariantErrorCode, VariantException } from './variants.errors.js';
import { VariantsRepository, type ProductRef } from './variants.repository.js';

/** An axis with the options its variants may take, by option code. */
export interface Axis {
  attribute: AttributeRow;
  options: Map<number, OptionRow>;
}

const invalid = (...details: string[]) =>
  new VariantException(VariantErrorCode.InvalidAxes, ...details);

/** What a product's variants differ by. */
@Injectable()
export class VariantAxesService {
  constructor(
    private readonly variants: VariantsRepository,
    private readonly links: CategoryAttributeRepository,
    private readonly attributes: AttributeRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  async get(productCode: number): Promise<VariantAxisDto[]> {
    const product = await this.requireProduct(productCode);
    const rows = await this.variants.axes(product.id);
    return rows.map(({ attribute, position }) => ({
      attributeId: attribute.code,
      key: attribute.key,
      name: attribute.name,
      position,
    }));
  }

  /**
   * Sets the axes, in order. While there are variants an axis cannot be
   * removed, and a new one needs the option those variants get.
   */
  async set(
    productCode: number,
    form: VariantAxisFormDto[],
  ): Promise<VariantAxisDto[]> {
    await this.transactions.run(async (tx) => {
      const product = await this.requireProduct(productCode, tx, true);
      const current = await this.variants.axes(product.id, tx);
      const live = await this.variants.list(product.id, tx);
      // An empty list clears the axes, which needs no required ones.
      const next =
        form.length === 0
          ? []
          : await this.resolve(
              product,
              form.map((axis) => axis.attributeId),
              tx,
            );

      const kept = new Set(next.map((axis) => axis.attribute.id));
      const removed = current.filter((a) => !kept.has(a.attribute.id));
      if (removed.length > 0 && live.length > 0) {
        throw new VariantException(
          VariantErrorCode.AxesInUse,
          ...removed.map(
            (a) => `${a.attribute.name} cannot be removed while variants exist`,
          ),
        );
      }
      for (const axis of removed) {
        await this.variants.removeAxis(product.id, axis.attribute.id, tx);
      }

      const had = new Set(current.map((a) => a.attribute.id));
      const given: { attributeId: string; optionId: string }[] = [];
      for (const [position, axis] of next.entries()) {
        const { attribute, options } = axis;
        await this.variants.saveAxis(product.id, attribute.id, position, tx);
        if (had.has(attribute.id) || live.length === 0) continue;
        const code = form[position].existingVariantsOptionId;
        const option = code == null ? undefined : options.get(code);
        if (!option) {
          throw invalid(
            `${attribute.name} needs existingVariantsOptionId, one of its options, for the existing variants`,
          );
        }
        given.push({ attributeId: attribute.id, optionId: option.id });
      }
      if (given.length === 0) return;

      for (const variant of live) {
        await this.variants.addValues(
          given.map((value) => ({
            ...value,
            variantId: variant.id,
            productId: product.id,
          })),
          tx,
        );
        await this.variants.update(
          variant.id,
          { combinationKey: combinationKey([...variant.values, ...given]) },
          tx,
        );
      }
    });
    return this.get(productCode);
  }

  /**
   * The axes for the given attributes, in that order, checked against the
   * product: variant options of its categories, with the required ones.
   */
  async resolve(
    product: ProductRef,
    attributeCodes: readonly number[],
    executor: Executor,
  ): Promise<Axis[]> {
    if (product.productType === 'SIMPLE') {
      if (attributeCodes.length === 0) return [];
      throw invalid('A SIMPLE product has no variant axes');
    }
    if (attributeCodes.length === 0) {
      throw invalid('A VARIABLE product needs at least one axis');
    }
    if (attributeCodes.length > MAX_AXES) {
      throw invalid(`A product has at most ${MAX_AXES} axes`);
    }
    if (new Set(attributeCodes).size !== attributeCodes.length) {
      throw invalid('An attribute is given more than once');
    }

    const { allowed, required } = await this.available(product.id, executor);
    const problems = [
      ...attributeCodes
        .filter((code) => !allowed.has(code))
        .map(
          (code) =>
            `Attribute ${code} is not a variant option of this product's categories`,
        ),
      ...[...required]
        .filter((code) => !attributeCodes.includes(code))
        .map((code) => `${allowed.get(code)!.name} is a required axis`),
    ];
    if (problems.length > 0) throw invalid(...problems);

    const chosen = attributeCodes.map((code) => allowed.get(code)!);
    const options = await this.attributes.optionsOf(
      chosen.map((attribute) => attribute.id),
      executor,
    );
    return chosen.map((attribute) => ({
      attribute,
      options: new Map(
        options
          .filter((option) => option.attributeId === attribute.id)
          .map((option) => [option.code, option]),
      ),
    }));
  }

  async requireProduct(
    code: number,
    executor?: Executor,
    lock = false,
  ): Promise<ProductRef> {
    const product = await this.variants.product(code, executor, lock);
    if (!product) {
      throw new VariantException(VariantErrorCode.ProductNotFound);
    }
    return product;
  }

  /** The variant options of all the product's categories, by attribute code. */
  private async available(productId: string, executor: Executor) {
    const allowed = new Map<number, AttributeRow>();
    const required = new Set<number>();
    const categoryIds = await this.variants.categoryIds(productId, executor);
    for (const categoryId of categoryIds) {
      for (const item of await this.links.effective(categoryId, executor)) {
        if (item.attribute.scope !== 'VARIANT_OPTION') continue;
        allowed.set(item.attribute.code, item.attribute);
        if (item.isRequired) required.add(item.attribute.code);
      }
    }
    return { allowed, required };
  }
}
