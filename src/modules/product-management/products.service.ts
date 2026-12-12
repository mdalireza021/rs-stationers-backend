import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { sanitizeContentHtml } from '../../common/utils/html-sanitizer.js';
import type { Page } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  catalogBrands as brands,
  catalogCategories as categories,
  catalogProducts as products,
  type CatalogProductStatus,
} from '../../database/schema/product-catalog.js';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import { CategoryAttributeRepository } from '../attributes/category-attribute.repository.js';
import { SpecificationRepository } from '../attributes/specification.repository.js';
import { toValues } from '../variant-pricing/admin-pricing.service.js';
import { PricingRepository } from '../variant-pricing/pricing.repository.js';
import { toImageDto } from '../variants/variant-media.service.js';
import { translatingConstraints } from '../variants/variants.errors.js';
import { VariantsRepository } from '../variants/variants.repository.js';
import { details } from '../variants/variants.service.js';
import {
  CatalogErrorCode,
  CatalogException,
  translatingCatalogConstraints,
} from './catalog.errors.js';
import type {
  ProductCreateDto,
  ProductDto,
  CatalogProductFormDto,
  ProductListItemDto,
  ProductQueryDto,
} from './dto/product.dto.js';
import { ProductRepository, type ProductRow } from './product.repository.js';
import { checkSlug, slugFromName } from './slug.js';

const invalid = (...problems: string[]) =>
  new CatalogException(CatalogErrorCode.Invalid, ...problems);

const columns = (form: CatalogProductFormDto) => ({
  name: form.name,
  shortDescription: form.shortDescription?.trim() || null,
  description: form.description ? sanitizeContentHtml(form.description) : null,
  isFreeShipping: form.isFreeShipping ?? false,
  deliveryEstimate: form.deliveryEstimate?.trim() || null,
  showOnHomepage: form.showOnHomepage ?? false,
  markAsNew: form.markAsNew ?? false,
  displayOrder: form.displayOrder ?? 0,
  tags: [...new Set(form.tags ?? [])],
  metaTitle: form.metaTitle || null,
  metaDescription: form.metaDescription || null,
  metaKeywords: form.metaKeywords || null,
});

@Injectable()
export class ProductsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly products: ProductRepository,
    private readonly variants: VariantsRepository,
    private readonly prices: PricingRepository,
    private readonly categoryAttributes: CategoryAttributeRepository,
    private readonly specifications: SpecificationRepository,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(query: ProductQueryDto): Promise<Page<ProductListItemDto>> {
    const { rows, total } = await this.products.page(query);
    return { totalCount: total, items: await this.toListItems(rows) };
  }

  /** List rows (name, brand, category, picture, price range, stock) of products, in the order given. */
  async toListItems(rows: ProductRow[]): Promise<ProductListItemDto[]> {
    const ids = rows.map((row) => row.id);
    const [brandRows, categoryRows, images, totals] = await Promise.all([
      this.products.brandsById(
        rows.flatMap((row) => (row.brandId ? [row.brandId] : [])),
      ),
      this.products.categoriesOf(ids),
      this.products.images(ids),
      this.products.totals(ids),
    ]);
    return rows.map((row) => {
      const brand = brandRows.find((b) => b.id === row.brandId);
      const primary = categoryRows.find(
        (c) => c.productId === row.id && c.isPrimary,
      );
      const own = images.filter((i) => i.productId === row.id);
      const image = own.find((i) => i.isPrimary) ?? own[0];
      const figures = totals.find((t) => t.productId === row.id);
      return {
        productId: row.code,
        name: row.name,
        slug: row.slug,
        status: row.status,
        productType: row.productType,
        brand: brand ? { brandId: brand.code, name: brand.name } : null,
        primaryCategory: primary
          ? {
              categoryId: primary.categoryId,
              name: primary.name,
              isPrimary: true,
            }
          : null,
        imageUrl: image ? (image.thumbUrl ?? image.url) : null,
        variantCount: figures?.variantCount ?? 0,
        minPrice: figures?.minPrice ?? null,
        maxPrice: figures?.maxPrice ?? null,
        availableQty: figures?.availableQty ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  async get(code: number): Promise<ProductDto> {
    const row = await this.require(code);
    const [brandRows, categoryRows, images] = await Promise.all([
      this.products.brandsById(row.brandId ? [row.brandId] : []),
      this.products.categoriesOf([row.id]),
      this.products.images([row.id]),
    ]);
    const [brand] = brandRows;
    return {
      productId: row.code,
      name: row.name,
      slug: row.slug,
      status: row.status,
      productType: row.productType,
      brand: brand ? { brandId: brand.code, name: brand.name } : null,
      categories: categoryRows.map((c) => ({
        categoryId: c.categoryId,
        name: c.name,
        isPrimary: c.isPrimary,
      })),
      shortDescription: row.shortDescription,
      description: row.description,
      isFreeShipping: row.isFreeShipping,
      deliveryEstimate: row.deliveryEstimate,
      showOnHomepage: row.showOnHomepage,
      markAsNew: row.markAsNew,
      displayOrder: row.displayOrder,
      tags: row.tags,
      metaTitle: row.metaTitle,
      metaDescription: row.metaDescription,
      metaKeywords: row.metaKeywords,
      images: images.map(toImageDto),
      publishedAt: row.publishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** A draft; a `SIMPLE` product gets its one variant in the same commit. */
  async create(form: ProductCreateDto): Promise<ProductDto> {
    const productType = form.productType ?? 'SIMPLE';
    if (productType === 'SIMPLE' && !form.variant) {
      throw invalid('A SIMPLE product needs variant, with its SKU');
    }
    if (productType === 'VARIABLE' && form.variant) {
      throw invalid('A VARIABLE product gets its variants from the generator');
    }
    const variant = form.variant;
    const price = variant?.price ? toValues(variant.price) : undefined;
    const code = await this.ids.next(ID_SEQUENCES.CATALOG_PRODUCT);
    const variantCode = variant
      ? await this.ids.next(ID_SEQUENCES.CATALOG_VARIANT)
      : 0;
    const slug = form.slug
      ? checkSlug(form.slug)
      : await slugFromName(form.name, (base) => this.products.slugsLike(base));

    await this.write(async (tx) => {
      await this.refuseFormerSlug(slug, undefined, tx);
      const [{ id }] = await tx
        .insert(products)
        .values({
          ...columns(form),
          code,
          slug,
          productType,
          brandId: await this.brandRowId(form.brandId, tx),
        })
        .returning({ id: products.id });
      await this.products.replaceCategories(
        id,
        await this.categoryRowIds(form.categoryIds ?? [], tx),
        tx,
      );
      if (!variant) return;
      const variantId = await this.variants.insert(
        {
          ...details(variant),
          code: variantCode,
          productId: id,
          status: variant.status ?? 'ACTIVE',
          isDefault: true,
        },
        tx,
      );
      if (price) await this.prices.save(variantId, price, tx);
    });
    return this.get(code);
  }

  /** Replaces the product. Its status changes only with `setStatus`. */
  async update(code: number, form: CatalogProductFormDto): Promise<ProductDto> {
    await this.write(async (tx) => {
      const product = await this.require(code, tx, true);
      const productType = form.productType ?? product.productType;
      const axes = await this.variants.axes(product.id, tx);
      if (productType !== product.productType) {
        if ((await this.variants.list(product.id, tx)).length > 0) {
          throw new CatalogException(CatalogErrorCode.HasVariants);
        }
        if (productType === 'SIMPLE') {
          for (const axis of axes) {
            await this.variants.removeAxis(product.id, axis.attribute.id, tx);
          }
        }
      }
      const slug = form.slug ? checkSlug(form.slug) : product.slug;
      if (slug !== product.slug) {
        await this.refuseFormerSlug(slug, product.id, tx);
        await this.products.rememberSlug(product.id, product.slug, slug, tx);
      }
      await tx
        .update(products)
        .set({
          ...columns(form),
          slug,
          productType,
          brandId: await this.brandRowId(form.brandId, tx),
          updatedAt: new Date(),
        })
        .where(eq(products.id, product.id));

      const categoryIds = await this.categoryRowIds(form.categoryIds ?? [], tx);
      await this.products.replaceCategories(product.id, categoryIds, tx);
      if (productType === 'VARIABLE') {
        await this.keepAxes(axes, categoryIds, tx);
      }
      if (product.status === 'ACTIVE') {
        await this.checkPublishable(product.id, tx);
      }
    });
    return this.get(code);
  }

  async setStatus(
    code: number,
    status: CatalogProductStatus,
  ): Promise<ProductDto> {
    await this.write(async (tx) => {
      const product = await this.require(code, tx, true);
      if (status === 'ACTIVE') await this.checkPublishable(product.id, tx);
      await tx
        .update(products)
        .set({
          status,
          publishedAt:
            product.publishedAt ?? (status === 'ACTIVE' ? new Date() : null),
          updatedAt: new Date(),
        })
        .where(eq(products.id, product.id));
    });
    return this.get(code);
  }

  /** Soft delete with its variants; slugs and SKUs stay reserved. */
  async delete(code: number): Promise<void> {
    await this.write(async (tx) => {
      const product = await this.require(code, tx, true);
      if (await this.products.hasReservedStock(product.id, tx)) {
        throw new CatalogException(CatalogErrorCode.StockReserved);
      }
      const deletedAt = new Date();
      for (const variant of await this.variants.list(product.id, tx)) {
        await this.variants.update(
          variant.id,
          { deletedAt, isDefault: false },
          tx,
        );
      }
      await tx
        .update(products)
        .set({ deletedAt })
        .where(eq(products.id, product.id));
    });
  }

  /** Everything that stands between the product and `ACTIVE`, at once. */
  private async checkPublishable(
    productId: string,
    tx: Transaction,
  ): Promise<void> {
    const problems: string[] = [];
    const found = await this.products.categoriesOf([productId], tx);
    if (found.length === 0) problems.push('Add a category');

    const filled = new Set(
      (await this.specifications.list(productId, tx)).map(
        (row) => row.attribute.id,
      ),
    );
    const missing = new Set<string>();
    for (const category of found) {
      const effective = await this.categoryAttributes.effective(
        category.categoryRowId,
        tx,
      );
      for (const { attribute, isRequired } of effective) {
        if (
          isRequired &&
          attribute.scope === 'PRODUCT_SPECIFICATION' &&
          !filled.has(attribute.id)
        ) {
          missing.add(`Fill in the specification ${attribute.name}`);
        }
      }
    }
    problems.push(...missing);

    const active = (await this.variants.list(productId, tx)).filter(
      (v) => v.status === 'ACTIVE',
    );
    if (active.length === 0) problems.push('Add an active variant');
    const priced = await this.prices.find(
      active.map((v) => v.id),
      tx,
    );
    for (const variant of active) {
      if (!priced.has(variant.id)) {
        problems.push(`Set the price of ${variant.sku}`);
      }
    }
    if (problems.length > 0) {
      throw new CatalogException(CatalogErrorCode.NotPublishable, ...problems);
    }
  }

  /** Changing categories must not strand the variant axes. */
  private async keepAxes(
    axes: { attribute: { id: string; name: string } }[],
    categoryIds: string[],
    tx: Transaction,
  ): Promise<void> {
    if (axes.length === 0) return;
    const allowed = new Set<string>();
    for (const categoryId of categoryIds) {
      for (const item of await this.categoryAttributes.effective(
        categoryId,
        tx,
      )) {
        allowed.add(item.attribute.id);
      }
    }
    const stranded = axes.filter((a) => !allowed.has(a.attribute.id));
    if (stranded.length > 0) {
      throw new CatalogException(
        CatalogErrorCode.AxesNeedCategory,
        ...stranded.map((a) => `Keep a category that has ${a.attribute.name}`),
      );
    }
  }

  /** The brand, held so it cannot be deleted before the commit. */
  private async brandRowId(
    code: number | null | undefined,
    tx: Transaction,
  ): Promise<string | null> {
    if (code == null) return null;
    const [row] = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(and(eq(brands.code, code), isNull(brands.deletedAt)))
      .for('share');
    if (!row) throw new CatalogException(CatalogErrorCode.BrandNotFound);
    return row.id;
  }

  /** The categories in the order given, held like the brand. */
  private async categoryRowIds(
    codes: number[],
    tx: Transaction,
  ): Promise<string[]> {
    if (codes.length === 0) return [];
    const rows = await tx
      .select({ id: categories.id, code: categories.code })
      .from(categories)
      .where(and(inArray(categories.code, codes), isNull(categories.deletedAt)))
      .orderBy(asc(categories.id))
      .for('share');
    return codes.map((code) => {
      const row = rows.find((r) => r.code === code);
      if (!row) {
        throw new CatalogException(
          CatalogErrorCode.CategoryNotFound,
          `Category ${code} not found`,
        );
      }
      return row.id;
    });
  }

  private async refuseFormerSlug(
    slug: string,
    productId: string | undefined,
    tx: Transaction,
  ): Promise<void> {
    if (await this.products.isFormerSlug(slug, productId, tx)) {
      throw new CatalogException(CatalogErrorCode.SlugInUse);
    }
  }

  private async require(
    code: number,
    tx?: Transaction,
    lock = false,
  ): Promise<ProductRow> {
    const row = await this.products.find(code, tx ?? this.db, lock);
    if (!row) throw new CatalogException(CatalogErrorCode.ProductNotFound);
    return row;
  }

  /** A transaction whose refusals by the database get their error codes. */
  private async write(work: (tx: Transaction) => Promise<void>): Promise<void> {
    await translatingConstraints(() =>
      translatingCatalogConstraints(() => this.transactions.run(work)),
    );
  }
}
