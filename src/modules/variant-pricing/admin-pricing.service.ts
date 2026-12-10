import { Injectable } from '@nestjs/common';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import {
  translatingConstraints,
  VariantErrorCode,
  VariantException,
} from '../variants/variants.errors.js';
import {
  VariantsRepository,
  type ProductRef,
  type VariantRow,
} from '../variants/variants.repository.js';
import type {
  BulkPriceDto,
  PriceDto,
  PriceFormDto,
  VariantPriceDto,
} from './dto/price.dto.js';
import { effectivePrice } from './effective-price.js';
import { toMinor } from './money.js';
import { PricingErrorCode, PricingException } from './pricing.errors.js';
import {
  PricingRepository,
  type PriceRow,
  type PriceValues,
} from './pricing.repository.js';

const invalid = (...details: string[]) =>
  new PricingException(PricingErrorCode.Invalid, ...details);

/** The rules between fields, as columns to save. */
export function toValues(form: PriceFormDto): PriceValues {
  const salePrice = form.salePrice ?? null;
  const saleStartAt = form.saleStartAt ? new Date(form.saleStartAt) : null;
  const saleEndAt = form.saleEndAt ? new Date(form.saleEndAt) : null;
  const problems: string[] = [];
  if (salePrice !== null && toMinor(salePrice) > toMinor(form.regularPrice)) {
    problems.push('salePrice must not be more than regularPrice');
  }
  if (salePrice === null && (saleStartAt || saleEndAt)) {
    problems.push('Sale dates need a salePrice');
  }
  if (saleStartAt && saleEndAt && saleEndAt <= saleStartAt) {
    problems.push('saleEndAt must be after saleStartAt');
  }
  if (problems.length > 0) throw invalid(...problems);
  return {
    regularPrice: form.regularPrice,
    salePrice,
    costPrice: form.costPrice ?? null,
    currency: form.currency ?? 'BDT',
    saleStartAt,
    saleEndAt,
  };
}

const toPriceDto = (row: PriceRow, at: Date): PriceDto => ({
  regularPrice: row.regularPrice,
  salePrice: row.salePrice,
  costPrice: row.costPrice,
  currency: row.currency,
  saleStartAt: row.saleStartAt?.toISOString() ?? null,
  saleEndAt: row.saleEndAt?.toISOString() ?? null,
  ...effectivePrice(row, { at }),
});

/** Setting and reading prices, cost included, for administrators. */
@Injectable()
export class AdminPricingService {
  constructor(
    private readonly variants: VariantsRepository,
    private readonly prices: PricingRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(productCode: number): Promise<VariantPriceDto[]> {
    const product = await this.requireProduct(productCode);
    const live = await this.variants.list(product.id);
    return this.toDtos(live);
  }

  async get(
    productCode: number,
    variantCode: number,
  ): Promise<VariantPriceDto> {
    const product = await this.requireProduct(productCode);
    const variant = this.find(
      await this.variants.list(product.id),
      variantCode,
    );
    const [dto] = await this.toDtos([variant]);
    return dto;
  }

  async set(
    productCode: number,
    variantCode: number,
    form: PriceFormDto,
  ): Promise<VariantPriceDto> {
    const values = toValues(form);
    await this.write(productCode, async (live, tx) => {
      await this.prices.save(this.find(live, variantCode).id, values, tx);
    });
    return this.get(productCode, variantCode);
  }

  /** Sets the listed variants' prices, all or none. */
  async setMany(
    productCode: number,
    forms: BulkPriceDto[],
  ): Promise<VariantPriceDto[]> {
    const planned = forms.map((form) => {
      try {
        return { variantCode: form.variantId, values: toValues(form) };
      } catch (error) {
        if (!(error instanceof PricingException)) throw error;
        const { errors } = error.getResponse() as { errors: string[] };
        throw invalid(...errors.map((e) => `Variant ${form.variantId}: ${e}`));
      }
    });
    if (new Set(forms.map((f) => f.variantId)).size !== forms.length) {
      throw invalid('A variant is listed more than once');
    }
    await this.write(productCode, async (live, tx) => {
      for (const { variantCode, values } of planned) {
        await this.prices.save(this.find(live, variantCode).id, values, tx);
      }
    });
    return this.list(productCode);
  }

  async delete(productCode: number, variantCode: number): Promise<void> {
    await this.write(productCode, async (live, tx) => {
      const { id } = this.find(live, variantCode);
      if (!(await this.prices.find([id], tx)).has(id)) {
        throw new PricingException(PricingErrorCode.NotFound);
      }
      await this.prices.delete(id, tx);
    });
  }

  private async toDtos(
    live: readonly VariantRow[],
  ): Promise<VariantPriceDto[]> {
    const found = await this.prices.find(live.map((v) => v.id));
    const at = new Date();
    return live.map((variant) => {
      const row = found.get(variant.id);
      return {
        variantId: variant.code,
        sku: variant.sku,
        price: row ? toPriceDto(row, at) : null,
      };
    });
  }

  /** A change to a product's prices, with the product locked. */
  private async write(
    productCode: number,
    work: (live: VariantRow[], tx: Transaction) => Promise<void>,
  ): Promise<void> {
    await translatingConstraints(() =>
      this.transactions.run(async (tx) => {
        const product = await this.requireProduct(productCode, tx);
        await work(await this.variants.list(product.id, tx), tx);
      }),
    );
  }

  /** Given a transaction, the product is locked for it. */
  private async requireProduct(
    code: number,
    tx?: Transaction,
  ): Promise<ProductRef> {
    const product = await this.variants.product(code, tx, tx !== undefined);
    if (!product) {
      throw new VariantException(VariantErrorCode.ProductNotFound);
    }
    return product;
  }

  private find(live: readonly VariantRow[], code: number): VariantRow {
    const variant = live.find((v) => v.code === code);
    if (!variant) {
      throw new VariantException(VariantErrorCode.VariantNotFound);
    }
    return variant;
  }
}
