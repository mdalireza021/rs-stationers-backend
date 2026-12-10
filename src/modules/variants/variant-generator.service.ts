import { Injectable } from '@nestjs/common';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import type { Executor } from '../attributes/attribute.repository.js';
import {
  cartesian,
  combinationKey,
  MAX_COMBINATIONS,
  suggestSku,
} from './combinations.js';
import type {
  GenerateResultDto,
  GenerateVariantsDto,
  PreviewDto,
  PreviewVariantsDto,
} from './dto/generator.dto.js';
import { VariantAxesService, type Axis } from './variant-axes.service.js';
import {
  translatingConstraints,
  VariantErrorCode,
  VariantException,
} from './variants.errors.js';
import { VariantsRepository, type ProductRef } from './variants.repository.js';
import { choose, details, toVariantDto } from './variants.service.js';

const invalid = (...problems: string[]) =>
  new VariantException(VariantErrorCode.InvalidVariant, ...problems);

/** Builds the combinations of chosen options: preview first, then save. */
@Injectable()
export class VariantGeneratorService {
  constructor(
    private readonly variants: VariantsRepository,
    private readonly axes: VariantAxesService,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  /** Every combination of the chosen options. Writes nothing. */
  async preview(
    productCode: number,
    form: PreviewVariantsDto,
  ): Promise<PreviewDto> {
    const { product, axes, live } = await this.transactions.run(async (tx) => {
      const found = await this.axes.requireProduct(productCode, tx);
      return {
        product: found,
        axes: await this.axesFor(
          found,
          form.axes.map((axis) => axis.attributeId),
          tx,
        ),
        live: await this.variants.list(found.id, tx),
      };
    });

    const chosen = axes.map(({ attribute, options }) => {
      const codes = form.axes.find(
        (axis) => axis.attributeId === attribute.code,
      )!.optionIds;
      const unknown = codes.filter((code) => !options.has(code));
      if (unknown.length > 0) {
        throw invalid(
          ...unknown.map((code) => `${attribute.name} has no option ${code}`),
        );
      }
      return [...new Set(codes)].map((code) => ({
        attribute,
        option: options.get(code)!,
      }));
    });
    const total = chosen.reduce((n, list) => n * list.length, 1);
    if (total > MAX_COMBINATIONS) {
      throw invalid(
        `That is ${total} combinations; at most ${MAX_COMBINATIONS} at once`,
      );
    }

    const byKey = new Map(live.map((v) => [v.combinationKey, v]));
    const suggested = new Set<string>();
    const rows = cartesian(chosen).map((picks) => {
      const key = combinationKey(
        picks.map((p) => ({
          attributeId: p.attribute.id,
          optionId: p.option.id,
        })),
      );
      const existing = byKey.get(key);
      let sku = existing?.sku;
      if (!sku) {
        sku = suggestSku(
          form.skuPrefix || product.slug,
          picks.map((p) => p.option),
        );
        // Two values can reduce to the same letters; the codes tell them apart.
        if (suggested.has(sku)) {
          sku = `${sku}-${picks.map((p) => p.option.code).join('-')}`;
        }
        suggested.add(sku);
      }
      return { picks, key, existing, sku };
    });
    const taken = await this.variants.takenSkus([...suggested]);

    return {
      total: rows.length,
      newCount: rows.filter((row) => !row.existing).length,
      combinations: rows.map(({ picks, key, existing, sku }) => ({
        optionIds: picks.map((p) => p.option.code),
        combinationKey: key,
        values: picks.map((p) => ({
          attributeId: p.attribute.code,
          attributeName: p.attribute.name,
          optionId: p.option.code,
          value: p.option.value,
          swatchHex: p.option.swatchHex,
        })),
        sku,
        exists: existing !== undefined,
        variantId: existing?.code ?? null,
        skuTaken: !existing && taken.has(sku.toUpperCase()),
      })),
    };
  }

  /**
   * Saves the listed combinations that do not exist yet, all or none. Existing
   * variants are never changed or removed; they are reported as skipped.
   */
  async generate(
    productCode: number,
    form: GenerateVariantsDto,
  ): Promise<GenerateResultDto> {
    const codes = await this.ids.reserve(
      ID_SEQUENCES.CATALOG_VARIANT,
      form.variants.length,
    );
    const result = await translatingConstraints(() =>
      this.transactions.run(async (tx) => {
        const product = await this.axes.requireProduct(productCode, tx, true);
        const axes = await this.axesFor(product, form.axes, tx);
        const live = await this.variants.list(product.id, tx);
        const byKey = new Map(live.map((v) => [v.combinationKey, v]));

        // Check the whole request before writing any of it.
        const seen = new Set<string>();
        const planned = form.variants.map((variant) => {
          const choices = choose(axes, variant.optionIds);
          const key = combinationKey(choices);
          if (seen.has(key)) {
            throw invalid(`${variant.sku} repeats a combination of the list`);
          }
          seen.add(key);
          return { variant, choices, key };
        });

        for (const [position, axis] of axes.entries()) {
          await this.variants.saveAxis(
            product.id,
            axis.attribute.id,
            position,
            tx,
          );
        }

        const created: number[] = [];
        const skipped: GenerateResultDto['skipped'] = [];
        let position = Math.max(-1, ...live.map((v) => v.position));
        let needsDefault = live.length === 0;
        for (const [index, { variant, choices, key }] of planned.entries()) {
          const existing = byKey.get(key);
          if (existing) {
            skipped.push({
              optionIds: variant.optionIds,
              variantId: existing.code,
              sku: existing.sku,
            });
            continue;
          }
          const id = await this.variants.insert(
            {
              ...details(variant),
              code: codes[index],
              productId: product.id,
              combinationKey: key,
              status: variant.status ?? 'ACTIVE',
              isDefault: needsDefault,
              position: ++position,
            },
            tx,
          );
          needsDefault = false;
          await this.variants.addValues(
            choices.map((c) => ({
              ...c,
              variantId: id,
              productId: product.id,
            })),
            tx,
          );
          created.push(codes[index]);
        }
        return { product, created, skipped };
      }),
    );

    const rows = await this.variants.list(result.product.id);
    return {
      created: rows
        .filter((row) => result.created.includes(row.code))
        .map((row) => toVariantDto(result.product, row)),
      skipped: result.skipped,
    };
  }

  /**
   * The axes of a generation: the product's own, which the request must name,
   * or the requested ones for a product that has none yet.
   */
  private async axesFor(
    product: ProductRef,
    requested: readonly number[],
    executor: Executor,
  ): Promise<Axis[]> {
    if (product.productType !== 'VARIABLE') {
      throw invalid('Only VARIABLE products generate variants');
    }
    const current = (await this.variants.axes(product.id, executor)).map(
      (row) => row.attribute.code,
    );
    const same =
      current.length === requested.length &&
      requested.every((code) => current.includes(code));
    if (current.length > 0 && !same) {
      throw new VariantException(
        VariantErrorCode.InvalidAxes,
        'Use the axes of this product, or change them first',
      );
    }
    return this.axes.resolve(
      product,
      current.length > 0 ? current : requested,
      executor,
    );
  }
}
