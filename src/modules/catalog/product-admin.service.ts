import { Injectable, type StreamableFile } from '@nestjs/common';
import { csvExport, EXPORT_READ_LIMIT } from '../../common/csv/csv-export.js';
import { totalPages } from '../../common/paging.js';
import { slugify } from '../../common/utils/slug.util.js';
import { attributeValueKey } from './attribute-key.js';
import {
  toAdminProductDto,
  toAdminProductSummaryDto,
  toProductInput,
  toProductReplacement,
} from './catalog-admin.mapper.js';
import {
  invalid,
  notFound,
  productChanged,
  SENAME_EMPTY_ERROR,
  seNameConflictOr,
} from './catalog-admin.errors.js';
import { ProductChangedError } from './catalog.errors.js';
import { CategoryRepository } from './category.repository.js';
import type {
  AdminProductDto,
  AdminProductFilterQueryDto,
  AdminProductListQueryDto,
  AdminProductPageDto,
  ProductFormDto,
  ProductStockFormDto,
} from './dto/admin/admin-product.dto.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { productIntegrityErrors } from './product-integrity.js';
import { withStoredValues } from './product-replacement.js';
import { PRODUCT_EXPORT_COLUMNS } from './product-export.js';
import {
  type AdminProductQuery,
  type ProductInput,
  ProductRepository,
} from './product.repository.js';
import { SeNameService } from './se-name.service.js';
import { DiscountRepository } from '../discount/discount.repository.js';

const productQuery = (
  query: AdminProductFilterQueryDto,
): AdminProductQuery => ({
  text: query.q || undefined,
  categoryId: query.categoryId,
  manufacturerId: query.manufacturerId,
  published:
    query.published === undefined ? undefined : query.published === 'true',
});

/** Product management for administrators. */
@Injectable()
export class ProductAdminService {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly manufacturers: ManufacturerRepository,
    private readonly discounts: DiscountRepository,
    private readonly seNames: SeNameService,
  ) {}

  /** A page of the products that are not deleted, newest first. */
  async list(query: AdminProductListQueryDto): Promise<AdminProductPageDto> {
    const page = await this.products.findAdminPage(productQuery(query), {
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
    });
    return {
      items: page.items.map(toAdminProductSummaryDto),
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
    };
  }

  /**
   * Every product that passes the filters, newest first, as a CSV file.
   * @throws PayloadTooLargeException when there are too many.
   */
  async export(
    query: AdminProductFilterQueryDto,
    now: Date = new Date(),
  ): Promise<StreamableFile> {
    const products = await this.products.findAdminExport(
      productQuery(query),
      EXPORT_READ_LIMIT,
    );
    return csvExport('products', PRODUCT_EXPORT_COLUMNS, products, now);
  }

  /** @throws NotFoundException when there is no such product. */
  async get(productId: number): Promise<AdminProductDto> {
    const product = await this.products.findById(productId);
    if (!product) throw notFound('product', productId);
    return toAdminProductDto(product);
  }

  /**
   * A seName derived from the name gets `-2`, `-3`, ... when another
   * product, category or brand uses it.
   * @throws BadRequestException listing every problem: unknown categories
   *   or brands, an empty seName, or broken attributes and combinations.
   * @throws ConflictException when another item uses the seName given.
   */
  async create(form: ProductFormDto): Promise<AdminProductDto> {
    const input = toProductInput(form, slugify(form.seName ?? form.name));
    await this.assertValid(input);
    try {
      const seName = await this.seNames.choose(
        input.seName,
        { kind: 'product', id: null },
        { derived: form.seName == null },
      );
      return toAdminProductDto(
        await this.products.create({ ...input, seName }),
      );
    } catch (error) {
      throw this.conflictOr(error);
    }
  }

  /**
   * Replaces the product. What the form leaves out of the seName,
   * `published` and stock keeps its stored value; stock is set through
   * `setStock`. Cart lines keep their values; any the product no longer has
   * show a warning in the cart.
   * @throws NotFoundException when there is no such product.
   * @throws BadRequestException as `create`.
   * @throws ConflictException when another item uses the seName given, or
   *   the product kept changing while the edit was saved.
   */
  async replace(
    productId: number,
    form: ProductFormDto,
  ): Promise<AdminProductDto> {
    const stored = await this.products.findById(productId);
    if (!stored) throw notFound('product', productId);
    const replacement = toProductReplacement(
      form,
      form.seName == null ? stored.seName : slugify(form.seName),
    );
    await this.assertValid(withStoredValues(replacement, stored));
    let replaced;
    try {
      if (form.seName != null) {
        await this.seNames.choose(
          replacement.seName,
          { kind: 'product', id: productId },
          { derived: false },
        );
      }
      replaced = await this.products.replace(productId, replacement);
    } catch (error) {
      throw this.conflictOr(error);
    }
    if (!replaced) throw notFound('product', productId);
    return toAdminProductDto(replaced);
  }

  /** @throws NotFoundException when there is no such product. */
  async setPublished(
    productId: number,
    published: boolean,
  ): Promise<AdminProductDto> {
    const product = await this.products.setPublished(productId, published);
    if (!product) throw notFound('product', productId);
    return toAdminProductDto(product);
  }

  /**
   * Sets the stock of a product without combinations, or of one combination.
   * @throws NotFoundException when there is no such product.
   * @throws BadRequestException when values are given for a product without
   *   combinations, left out for one with them, or match no combination.
   */
  async setStock(
    productId: number,
    form: ProductStockFormDto,
  ): Promise<AdminProductDto> {
    const product = await this.products.findById(productId);
    if (!product) throw notFound('product', productId);

    const attributes = form.attributes ?? null;
    let key: string | null = null;
    if (product.combinations.length === 0) {
      if (attributes) {
        throw invalid('product', [
          'This product has no combinations: leave attributes out',
        ]);
      }
    } else {
      if (!attributes) {
        throw invalid('product', [
          'This product keeps stock per combination: give the combination in attributes',
        ]);
      }
      key = attributeValueKey(attributes);
      if (
        !product.combinations.some(
          (combination) => attributeValueKey(combination.attributes) === key,
        )
      ) {
        throw invalid('product', [`The product has no combination ${key}`]);
      }
    }

    const updated = await this.products.setStock(
      productId,
      key,
      form.stockQuantity,
    );
    if (!updated) throw notFound('product', productId);
    return toAdminProductDto(updated);
  }

  /**
   * Soft-deletes the product: it leaves the store, cart lines show it is no
   * longer available, and discounts no longer list it.
   * @throws NotFoundException when there is no such product.
   */
  async delete(productId: number): Promise<void> {
    if (!(await this.products.softDelete(productId))) {
      throw notFound('product', productId);
    }
    await this.discounts.removeTarget('productIds', productId);
  }

  /** @throws BadRequestException listing every problem with the product. */
  private async assertValid(input: ProductInput): Promise<void> {
    const errors: string[] = [];
    if (!input.seName) errors.push(SENAME_EMPTY_ERROR);
    errors.push(...productIntegrityErrors(input));

    const [categoryIds, manufacturerIds] = await Promise.all([
      input.categoryIds.length > 0
        ? this.categories
            .findAll()
            .then((all) => new Set(all.map((category) => category.categoryId)))
        : new Set<number>(),
      input.manufacturerIds.length > 0
        ? this.manufacturers
            .findAll()
            .then(
              (all) =>
                new Set(all.map((manufacturer) => manufacturer.manufacturerId)),
            )
        : new Set<number>(),
    ]);
    for (const id of input.categoryIds) {
      if (!categoryIds.has(id)) errors.push(`Category ${id} does not exist`);
    }
    for (const id of input.manufacturerIds) {
      if (!manufacturerIds.has(id)) {
        errors.push(`Manufacturer ${id} does not exist`);
      }
    }

    if (errors.length > 0) throw invalid('product', errors);
  }

  private conflictOr(error: unknown): unknown {
    if (error instanceof ProductChangedError) {
      return productChanged(error.productId);
    }
    return seNameConflictOr('product', error);
  }
}
