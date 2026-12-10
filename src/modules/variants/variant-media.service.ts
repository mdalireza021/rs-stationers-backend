import { Injectable } from '@nestjs/common';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import type {
  VariantImageDto,
  VariantImageFormDto,
} from './dto/variant-image.dto.js';
import { VariantAxesService } from './variant-axes.service.js';
import { VariantErrorCode, VariantException } from './variants.errors.js';
import {
  VariantsRepository,
  type MediaRow,
  type ProductRef,
} from './variants.repository.js';

export const toImageDto = (row: MediaRow): VariantImageDto => ({
  imageId: row.code,
  url: row.url,
  thumbUrl: row.thumbUrl,
  fullSizeUrl: row.fullSizeUrl,
  altText: row.altText,
  title: row.title,
  isPrimary: row.isPrimary,
  displayOrder: row.displayOrder,
});

export const imageColumns = (form: VariantImageFormDto) => ({
  url: form.url,
  thumbUrl: form.thumbUrl || null,
  fullSizeUrl: form.fullSizeUrl || null,
  altText: form.altText || null,
  title: form.title || null,
});

/**
 * The pictures of one variant. A variant that has pictures has one primary.
 * The files themselves are uploaded through the picture routes.
 */
@Injectable()
export class VariantMediaService {
  constructor(
    private readonly variants: VariantsRepository,
    private readonly products: VariantAxesService,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(
    productCode: number,
    variantCode: number,
  ): Promise<VariantImageDto[]> {
    return this.transactions.run(async (tx) => {
      const { variantId } = await this.target(productCode, variantCode, tx);
      return (await this.variants.images(variantId, tx)).map(toImageDto);
    });
  }

  async add(
    productCode: number,
    variantCode: number,
    form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    const code = await this.ids.next(ID_SEQUENCES.CATALOG_MEDIA);
    await this.transactions.run(async (tx) => {
      const { product, variantId } = await this.target(
        productCode,
        variantCode,
        tx,
      );
      const images = await this.variants.images(variantId, tx);
      const isPrimary = images.length === 0 || form.isPrimary === true;
      if (isPrimary) await this.variants.clearPrimaryImage(variantId, tx);
      await this.variants.insertImage(
        {
          ...imageColumns(form),
          code,
          productId: product.id,
          variantId,
          isPrimary,
          displayOrder:
            form.displayOrder ??
            Math.max(-1, ...images.map((i) => i.displayOrder)) + 1,
        },
        tx,
      );
    });
    return this.list(productCode, variantCode);
  }

  async update(
    productCode: number,
    variantCode: number,
    imageCode: number,
    form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    await this.transactions.run(async (tx) => {
      const { variantId } = await this.target(productCode, variantCode, tx);
      const image = this.find(
        await this.variants.images(variantId, tx),
        imageCode,
      );
      const becomesPrimary = form.isPrimary === true && !image.isPrimary;
      if (becomesPrimary) {
        await this.variants.clearPrimaryImage(variantId, tx);
      }
      await this.variants.updateImage(
        image.id,
        {
          ...imageColumns(form),
          displayOrder: form.displayOrder ?? image.displayOrder,
          ...(becomesPrimary ? { isPrimary: true } : {}),
        },
        tx,
      );
    });
    return this.list(productCode, variantCode);
  }

  async delete(
    productCode: number,
    variantCode: number,
    imageCode: number,
  ): Promise<VariantImageDto[]> {
    await this.transactions.run(async (tx) => {
      const { variantId } = await this.target(productCode, variantCode, tx);
      const images = await this.variants.images(variantId, tx);
      const image = this.find(images, imageCode);
      await this.variants.deleteImage(image.id, tx);
      const next = images.find((i) => i.id !== image.id);
      if (image.isPrimary && next) {
        await this.variants.updateImage(next.id, { isPrimary: true }, tx);
      }
    });
    return this.list(productCode, variantCode);
  }

  /** The variant, with its product locked for the transaction. */
  private async target(
    productCode: number,
    variantCode: number,
    tx: Transaction,
  ): Promise<{ product: ProductRef; variantId: string }> {
    const product = await this.products.requireProduct(productCode, tx, true);
    const variant = (await this.variants.list(product.id, tx)).find(
      (v) => v.code === variantCode,
    );
    if (!variant) {
      throw new VariantException(VariantErrorCode.VariantNotFound);
    }
    return { product, variantId: variant.id };
  }

  private find(images: readonly MediaRow[], code: number): MediaRow {
    const image = images.find((i) => i.code === code);
    if (!image) throw new VariantException(VariantErrorCode.ImageNotFound);
    return image;
  }
}
