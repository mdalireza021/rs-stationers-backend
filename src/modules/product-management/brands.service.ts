import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, isNull, like } from 'drizzle-orm';
import {
  containsPattern,
  prefixPattern,
} from '../../common/utils/like.util.js';
import { sanitizeContentHtml } from '../../common/utils/html-sanitizer.js';
import { skipOf, type Page } from '../../common/paging.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import {
  catalogBrands as brands,
  catalogProducts as products,
  type CatalogStatus,
} from '../../database/schema/product-catalog.js';
import {
  TransactionRunner,
  type Transaction,
} from '../../database/transaction-runner.js';
import {
  CatalogErrorCode,
  CatalogException,
  translatingCatalogConstraints,
} from './catalog.errors.js';
import type {
  BrandDto,
  BrandFormDto,
  BrandQueryDto,
} from './dto/taxonomy.dto.js';
import { checkSlug, slugFromName } from './slug.js';

type BrandRow = typeof brands.$inferSelect;

const toDto = (row: BrandRow): BrandDto => ({
  brandId: row.code,
  name: row.name,
  slug: row.slug,
  description: row.description,
  imageUrl: row.imageUrl,
  status: row.status,
  displayOrder: row.displayOrder,
  metaTitle: row.metaTitle,
  metaDescription: row.metaDescription,
  metaKeywords: row.metaKeywords,
});

const columns = (form: BrandFormDto) => ({
  name: form.name,
  description: form.description ? sanitizeContentHtml(form.description) : null,
  imageUrl: form.imageUrl || null,
  displayOrder: form.displayOrder ?? 0,
  metaTitle: form.metaTitle || null,
  metaDescription: form.metaDescription || null,
  metaKeywords: form.metaKeywords || null,
});

@Injectable()
export class BrandsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(query: BrandQueryDto): Promise<Page<BrandDto>> {
    const where = and(
      isNull(brands.deletedAt),
      query.search
        ? ilike(brands.name, containsPattern(query.search))
        : undefined,
      query.status ? eq(brands.status, query.status) : undefined,
    );
    const direction = query.sortOrder === 'desc' ? desc : asc;
    const column = brands[query.sortBy ?? 'displayOrder'];
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(brands)
        .where(where)
        .orderBy(direction(column), asc(brands.code))
        .limit(query.pageSize)
        .offset(skipOf(query)),
      this.db.select({ total: count() }).from(brands).where(where),
    ]);
    return { items: rows.map(toDto), totalCount: total };
  }

  async get(code: number): Promise<BrandDto> {
    const [row] = await this.db
      .select()
      .from(brands)
      .where(and(eq(brands.code, code), isNull(brands.deletedAt)));
    if (!row) throw new CatalogException(CatalogErrorCode.BrandNotFound);
    return toDto(row);
  }

  async create(form: BrandFormDto): Promise<BrandDto> {
    const code = await this.ids.next(ID_SEQUENCES.CATALOG_BRAND);
    const slug = form.slug
      ? checkSlug(form.slug)
      : await slugFromName(form.name, (base) => this.slugsLike(base));
    await translatingCatalogConstraints(async () => {
      await this.db.insert(brands).values({
        ...columns(form),
        code,
        slug,
        status: form.status ?? 'ACTIVE',
      });
    });
    return this.get(code);
  }

  async update(code: number, form: BrandFormDto): Promise<BrandDto> {
    await translatingCatalogConstraints(() =>
      this.transactions.run(async (tx) => {
        const brand = await this.lock(code, tx);
        await tx
          .update(brands)
          .set({
            ...columns(form),
            slug: form.slug ? checkSlug(form.slug) : brand.slug,
            status: form.status ?? brand.status,
            updatedAt: new Date(),
          })
          .where(eq(brands.id, brand.id));
      }),
    );
    return this.get(code);
  }

  async setStatus(code: number, status: CatalogStatus): Promise<BrandDto> {
    await this.transactions.run(async (tx) => {
      const brand = await this.lock(code, tx);
      await tx
        .update(brands)
        .set({ status, updatedAt: new Date() })
        .where(eq(brands.id, brand.id));
    });
    return this.get(code);
  }

  /** Soft delete; refused while a product has the brand. */
  async delete(code: number): Promise<void> {
    await this.transactions.run(async (tx) => {
      const brand = await this.lock(code, tx);
      const [{ used }] = await tx
        .select({ used: count() })
        .from(products)
        .where(and(eq(products.brandId, brand.id), isNull(products.deletedAt)));
      if (used > 0) {
        throw new CatalogException(
          CatalogErrorCode.BrandInUse,
          `${used} products use this brand`,
        );
      }
      await tx
        .update(brands)
        .set({ deletedAt: new Date() })
        .where(eq(brands.id, brand.id));
    });
  }

  private async lock(code: number, tx: Transaction): Promise<BrandRow> {
    const [row] = await tx
      .select()
      .from(brands)
      .where(and(eq(brands.code, code), isNull(brands.deletedAt)))
      .for('update');
    if (!row) throw new CatalogException(CatalogErrorCode.BrandNotFound);
    return row;
  }

  private async slugsLike(base: string): Promise<string[]> {
    const rows = await this.db
      .select({ slug: brands.slug })
      .from(brands)
      .where(like(brands.slug, prefixPattern(base)));
    return rows.map((row) => row.slug);
  }
}
