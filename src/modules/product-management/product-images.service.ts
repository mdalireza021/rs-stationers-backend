import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { catalogProductMedia as media } from '../../database/schema/product-catalog.js';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import type {
  VariantImageDto,
  VariantImageFormDto,
} from '../variants/dto/variant-image.dto.js';
import { imageColumns, toImageDto } from '../variants/variant-media.service.js';
import { CatalogErrorCode, CatalogException } from './catalog.errors.js';
import { ProductRepository } from './product.repository.js';

/**
 * The pictures of a product itself (variants have their own). A product that
 * has pictures has one primary.
 */
@Injectable()
export class ProductImagesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly products: ProductRepository,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(productCode: number): Promise<VariantImageDto[]> {
    const productId = await this.productId(productCode);
    return (await this.products.images([productId])).map(toImageDto);
  }

  async add(
    productCode: number,
    form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    const code = await this.ids.next(ID_SEQUENCES.CATALOG_MEDIA);
    await this.transactions.run(async (tx) => {
      const productId = await this.productId(productCode, tx);
      const images = await this.products.images([productId], tx);
      const isPrimary = images.length === 0 || form.isPrimary === true;
      if (isPrimary) await this.clearPrimary(productId, tx);
      await tx.insert(media).values({
        ...imageColumns(form),
        code,
        productId,
        isPrimary,
        displayOrder:
          form.displayOrder ??
          Math.max(-1, ...images.map((i) => i.displayOrder)) + 1,
      });
    });
    return this.list(productCode);
  }

  async update(
    productCode: number,
    imageCode: number,
    form: VariantImageFormDto,
  ): Promise<VariantImageDto[]> {
    await this.transactions.run(async (tx) => {
      const productId = await this.productId(productCode, tx);
      const images = await this.products.images([productId], tx);
      const image = this.find(images, imageCode);
      const becomesPrimary = form.isPrimary === true && !image.isPrimary;
      if (becomesPrimary) await this.clearPrimary(productId, tx);
      await tx
        .update(media)
        .set({
          ...imageColumns(form),
          displayOrder: form.displayOrder ?? image.displayOrder,
          ...(becomesPrimary ? { isPrimary: true } : {}),
          updatedAt: new Date(),
        })
        .where(eq(media.id, image.id));
    });
    return this.list(productCode);
  }

  async delete(
    productCode: number,
    imageCode: number,
  ): Promise<VariantImageDto[]> {
    await this.transactions.run(async (tx) => {
      const productId = await this.productId(productCode, tx);
      const images = await this.products.images([productId], tx);
      const image = this.find(images, imageCode);
      await tx.delete(media).where(eq(media.id, image.id));
      const next = images.find((i) => i.id !== image.id);
      if (image.isPrimary && next) {
        await tx
          .update(media)
          .set({ isPrimary: true })
          .where(eq(media.id, next.id));
      }
    });
    return this.list(productCode);
  }

  /** Given a transaction, the product is locked for it. */
  private async productId(code: number, tx?: Transaction): Promise<string> {
    const product = await this.products.find(
      code,
      tx ?? this.db,
      tx !== undefined,
    );
    if (!product) throw new CatalogException(CatalogErrorCode.ProductNotFound);
    return product.id;
  }

  private async clearPrimary(
    productId: string,
    tx: Transaction,
  ): Promise<void> {
    await tx
      .update(media)
      .set({ isPrimary: false })
      .where(
        and(
          eq(media.productId, productId),
          isNull(media.variantId),
          eq(media.isPrimary, true),
        ),
      );
  }

  private find<T extends { code: number }>(images: T[], code: number): T {
    const image = images.find((i) => i.code === code);
    if (!image) throw new CatalogException(CatalogErrorCode.ImageNotFound);
    return image;
  }
}
