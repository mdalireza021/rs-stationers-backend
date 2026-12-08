import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type {
  ClientSession,
  Model,
  PipelineStage,
  QueryFilter,
} from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { attributeValueKey } from './attribute-key.js';
import {
  type CatalogFilterOptions,
  type CatalogFilters,
  type CatalogScope,
  catalogFilter,
  catalogSort,
  type ProductSorting,
  VISIBLE_PRODUCT,
} from './catalog-query.js';
import {
  DuplicateSeNameError,
  isDuplicateKeyOn,
  ProductChangedError,
} from './catalog.errors.js';
import {
  type ProductReplacement,
  withStoredValues,
} from './product-replacement.js';
import {
  Product,
  type ProductAttributeCombination,
} from './schemas/product.schema.js';
import { seNameFamily } from './se-name.js';

/** What an administrator sets on a product. */
export type ProductInput = Omit<
  Product,
  'productId' | 'deleted' | 'createdAt' | 'updatedAt'
>;

/** Filters of the admin product list. */
export interface AdminProductQuery {
  /** Part of the name, SKU or seName, ignoring case. */
  text?: string;
  categoryId?: number;
  manufacturerId?: number;
  published?: boolean;
}

const NOT_DELETED = { deleted: { $ne: true } };

/** A product as an export reads it. */
export type ProductExportRow = Pick<
  Product,
  | 'productId'
  | 'name'
  | 'sku'
  | 'seName'
  | 'published'
  | 'price'
  | 'oldPrice'
  | 'stockQuantity'
  | 'categoryIds'
  | 'manufacturerIds'
  | 'showOnHomepage'
  | 'markAsNew'
  | 'isFreeShipping'
  | 'createdAt'
  | 'updatedAt'
> & { combinations?: Pick<ProductAttributeCombination, 'stockQuantity'>[] };

const PRODUCT_EXPORT_FIELDS = {
  _id: 0,
  productId: 1,
  name: 1,
  sku: 1,
  seName: 1,
  published: 1,
  price: 1,
  oldPrice: 1,
  stockQuantity: 1,
  categoryIds: 1,
  manufacturerIds: 1,
  showOnHomepage: 1,
  markAsNew: 1,
  isFreeShipping: 1,
  createdAt: 1,
  updatedAt: 1,
  'combinations.stockQuantity': 1,
};

/** How often an edit reads the product again when it changed meanwhile. */
export const MAX_REPLACE_ATTEMPTS = 3;

interface FilterOptionsFacets {
  price: { min: number; max: number }[];
  manufacturers: { _id: number }[];
  specifications: { _id: string; values: string[] }[];
}

/**
 * MongoDB access for products. Returns plain objects, not documents. Reads
 * load full documents rather than lean ones, so schema defaults fill in
 * fields a stored product lacks (e.g. one added by hand without
 * `combinations`). Deleted products are never returned.
 */
@Injectable()
export class ProductRepository {
  constructor(
    @InjectModel(Product.name) private readonly products: Model<Product>,
    private readonly ids: IdSequenceService,
  ) {}

  /** The product with this id, or null when there is none or it is hidden. */
  async findPublished(productId: number): Promise<Product | null> {
    const product = await this.products
      .findOne({ productId, ...VISIBLE_PRODUCT })
      .exec();
    return product ? product.toObject<Product>() : null;
  }

  /** The published products among these ids, in no particular order. */
  async findPublishedByIds(productIds: readonly number[]): Promise<Product[]> {
    if (productIds.length === 0) return [];
    const products = await this.products
      .find({
        productId: { $in: [...new Set(productIds)] },
        ...VISIBLE_PRODUCT,
      })
      .exec();
    return products.map((product) => product.toObject<Product>());
  }

  /** One page of the visible products in `scope` that pass `filters`. */
  async findCatalogPage(
    scope: CatalogScope,
    filters: CatalogFilters,
    sorting: ProductSorting,
    page: PageRequest,
  ): Promise<Page<Product>> {
    const filter = catalogFilter(scope, filters);
    const [products, totalCount] = await Promise.all([
      this.products
        .find(filter)
        .sort(catalogSort(sorting, scope.text !== undefined))
        .skip(skipOf(page))
        .limit(page.pageSize)
        .exec(),
      this.products.countDocuments(filter).exec(),
    ]);
    return {
      items: products.map((product) => product.toObject<Product>()),
      totalCount,
    };
  }

  /**
   * What the visible products in `scope` can be narrowed by: their price
   * range, brands and specification values, whatever filters are applied.
   */
  async findFilterOptions(scope: CatalogScope): Promise<CatalogFilterOptions> {
    const pipeline: PipelineStage[] = [
      { $match: catalogFilter(scope) },
      {
        $facet: {
          price: [
            {
              $group: {
                _id: null,
                min: { $min: '$price' },
                max: { $max: '$price' },
              },
            },
          ],
          manufacturers: [
            { $unwind: '$manufacturerIds' },
            { $group: { _id: '$manufacturerIds' } },
            { $sort: { _id: 1 } },
          ],
          specifications: [
            { $unwind: '$specifications' },
            {
              $group: {
                _id: '$specifications.name',
                values: { $addToSet: '$specifications.value' },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ];
    const [facets] = await this.products
      .aggregate<FilterOptionsFacets>(pipeline)
      .exec();
    const [price] = facets?.price ?? [];
    return {
      priceRange: price ? { min: price.min, max: price.max } : null,
      manufacturerIds: (facets?.manufacturers ?? []).map((entry) => entry._id),
      specifications: (facets?.specifications ?? []).map((entry) => ({
        name: entry._id,
        values: [...entry.values].sort((a, b) => a.localeCompare(b)),
      })),
    };
  }

  /** Which of these products exist, published or not (deleted ones do not). */
  async existingIds(productIds: readonly number[]): Promise<Set<number>> {
    if (productIds.length === 0) return new Set();
    const found = await this.products
      .find(
        { productId: { $in: [...productIds] }, ...NOT_DELETED },
        { productId: 1, _id: 0 },
      )
      .lean<{ productId: number }[]>()
      .exec();
    return new Set(found.map((product) => product.productId));
  }

  /** The product with this id, published or not; null when there is none. */
  /**
   * The ids and seNames of the products, deleted ones included (they keep
   * their seName), whose seName is `base` or `base-<n>`.
   */
  async findSeNameFamily(
    base: string,
  ): Promise<{ id: number; seName: string }[]> {
    const found = await this.products
      .find({ seName: seNameFamily(base) })
      .select({ productId: 1, seName: 1 })
      .lean<Pick<Product, 'productId' | 'seName'>[]>()
      .exec();
    return found.map((item) => ({ id: item.productId, seName: item.seName }));
  }

  async findById(productId: number): Promise<Product | null> {
    const product = await this.products
      .findOne({ productId, ...NOT_DELETED })
      .exec();
    return product ? product.toObject<Product>() : null;
  }

  /** One page of every product, newest first, for the admin list. */
  async findAdminPage(
    query: AdminProductQuery,
    page: PageRequest,
  ): Promise<Page<Product>> {
    const filter = adminFilter(query);
    const [products, totalCount] = await Promise.all([
      this.products
        .find(filter)
        .sort({ productId: -1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .exec(),
      this.products.countDocuments(filter).exec(),
    ]);
    return {
      items: products.map((product) => product.toObject<Product>()),
      totalCount,
    };
  }

  /**
   * Up to `limit` products that pass the filters, newest first, for an
   * export: without descriptions, pictures, specifications and attributes,
   * and with only the stock of each combination.
   */
  findAdminExport(
    query: AdminProductQuery,
    limit: number,
  ): Promise<ProductExportRow[]> {
    return this.products
      .find(adminFilter(query))
      .select(PRODUCT_EXPORT_FIELDS)
      .sort({ productId: -1 })
      .limit(limit)
      .lean<ProductExportRow[]>()
      .exec();
  }

  /**
   * Saves a new product under the next product id. The schema checks its
   * integrity and keys its combinations.
   * @throws DuplicateSeNameError when another product uses the seName.
   */
  async create(input: ProductInput): Promise<Product> {
    const productId = await this.ids.next(ID_SEQUENCES.PRODUCT);
    try {
      const created = await this.products.create({ ...input, productId });
      return created.toObject<Product>();
    } catch (error) {
      throw this.duplicateOr(error, input.seName);
    }
  }

  /**
   * Replaces everything an administrator sets; null when there is no such
   * product. A null `published` or stock keeps the stored value. Checked
   * through the document, so the schema keys and checks it as on create.
   *
   * Saved only if the product is still as it was read: stock taken by an
   * order meanwhile changes `updatedAt`, and then the edit reads the product
   * again and retries, so it never writes back stock it read earlier.
   * @throws DuplicateSeNameError when another product uses the seName.
   * @throws ProductChangedError when it changed on every attempt.
   */
  async replace(
    productId: number,
    replacement: ProductReplacement,
  ): Promise<Product | null> {
    for (let attempt = 1; attempt <= MAX_REPLACE_ATTEMPTS; attempt++) {
      const product = await this.products
        .findOne({ productId, ...NOT_DELETED })
        .exec();
      if (!product) return null;
      const readAt = product.updatedAt ?? null;
      const input = withStoredValues(replacement, product);
      product.set(input);
      await product.validate();

      const checked = product.toObject<Product>();
      const fields = Object.fromEntries(
        Object.keys(input).map((key) => [key, checked[key as keyof Product]]),
      );
      let saved;
      try {
        saved = await this.products
          .findOneAndUpdate(
            { productId, ...NOT_DELETED, updatedAt: readAt },
            { $set: fields },
            { returnDocument: 'after' },
          )
          .exec();
      } catch (error) {
        throw this.duplicateOr(error, input.seName);
      }
      if (saved) return saved.toObject<Product>();
    }
    throw new ProductChangedError(productId);
  }

  /** Publishes or hides the product; null when there is no such product. */
  async setPublished(
    productId: number,
    published: boolean,
  ): Promise<Product | null> {
    const product = await this.products
      .findOneAndUpdate(
        { productId, ...NOT_DELETED },
        { $set: { published } },
        { returnDocument: 'after' },
      )
      .exec();
    return product ? product.toObject<Product>() : null;
  }

  /**
   * Sets the stock of the product, or of its combination with these values
   * (`attributesKey`, as `attributeValueKey` builds it). Null when there is
   * no such product or combination. Saved through the document, which also
   * keys combinations stored before keys existed.
   */
  async setStock(
    productId: number,
    attributesKey: string | null,
    stockQuantity: number,
  ): Promise<Product | null> {
    const product = await this.products
      .findOne({ productId, ...NOT_DELETED })
      .exec();
    if (!product) return null;
    if (attributesKey === null) {
      product.stockQuantity = stockQuantity;
    } else {
      const combination = product.combinations.find(
        (candidate) =>
          attributeValueKey(candidate.attributes) === attributesKey,
      );
      if (!combination) return null;
      combination.stockQuantity = stockQuantity;
    }
    await product.save();
    return product.toObject<Product>();
  }

  /**
   * Takes `quantity` from the stock of a published product: its own stock
   * when `stockKey` is null, else the stock of its combination with that
   * `attributesKey`. Only when there is that much: false, changing nothing,
   * when there is not (or no such product or combination), so stock never
   * goes below zero however many orders race for it.
   */
  async reserveStock(
    productId: number,
    stockKey: string | null,
    quantity: number,
    session?: ClientSession,
  ): Promise<boolean> {
    const result =
      stockKey === null
        ? await this.products
            .updateOne(
              {
                productId,
                ...VISIBLE_PRODUCT,
                stockQuantity: { $gte: quantity },
              },
              { $inc: { stockQuantity: -quantity } },
              { session },
            )
            .exec()
        : await this.products
            .updateOne(
              {
                productId,
                ...VISIBLE_PRODUCT,
                combinations: {
                  $elemMatch: {
                    attributesKey: stockKey,
                    stockQuantity: { $gte: quantity },
                  },
                },
              },
              { $inc: { 'combinations.$.stockQuantity': -quantity } },
              { session },
            )
            .exec();
    return result.modifiedCount > 0;
  }

  /**
   * Puts `quantity` back into the stock `reserveStock` took it from, e.g. for
   * a cancelled order. Hidden and deleted products get it back too; a
   * combination that no longer exists does not.
   */
  async releaseStock(
    productId: number,
    stockKey: string | null,
    quantity: number,
    session?: ClientSession,
  ): Promise<void> {
    if (stockKey === null) {
      await this.products
        .updateOne(
          { productId },
          { $inc: { stockQuantity: quantity } },
          { session },
        )
        .exec();
      return;
    }
    await this.products
      .updateOne(
        { productId, 'combinations.attributesKey': stockKey },
        { $inc: { 'combinations.$.stockQuantity': quantity } },
        { session },
      )
      .exec();
  }

  /** Soft-deletes the product; false when there is no such product. */
  async softDelete(productId: number): Promise<boolean> {
    const result = await this.products
      .updateOne({ productId, ...NOT_DELETED }, { $set: { deleted: true } })
      .exec();
    return result.matchedCount > 0;
  }

  /** Takes a deleted category off every product. */
  async removeCategory(categoryId: number): Promise<void> {
    await this.products
      .updateMany(
        { categoryIds: categoryId },
        { $pull: { categoryIds: categoryId } },
      )
      .exec();
  }

  /** Takes a deleted brand off every product. */
  async removeManufacturer(manufacturerId: number): Promise<void> {
    await this.products
      .updateMany(
        { manufacturerIds: manufacturerId },
        { $pull: { manufacturerIds: manufacturerId } },
      )
      .exec();
  }

  private duplicateOr(error: unknown, seName: string): unknown {
    return isDuplicateKeyOn(error, 'seName')
      ? new DuplicateSeNameError(seName)
      : error;
  }
}

/** The filters of the admin product list and export. */
function adminFilter(query: AdminProductQuery): QueryFilter<Product> {
  const filter: QueryFilter<Product> = { ...NOT_DELETED };
  if (query.text) {
    const contains = { $regex: escapeRegex(query.text), $options: 'i' };
    filter.$or = [{ name: contains }, { sku: contains }, { seName: contains }];
  }
  if (query.categoryId !== undefined) filter.categoryIds = query.categoryId;
  if (query.manufacturerId !== undefined) {
    filter.manufacturerIds = query.manufacturerId;
  }
  if (query.published !== undefined) filter.published = query.published;
  return filter;
}
