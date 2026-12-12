import { Injectable } from '@nestjs/common';
import { skipOf, totalPages } from '../../common/paging.js';
import { toMinor } from '../variant-pricing/money.js';
import { CategoryTree } from './category-tree.js';
import type {
  StorefrontProductListQueryDto,
  StorefrontVariantCheckItemDto,
} from './dto/query.dto.js';
import type {
  StorefrontBrandSummaryDto,
  StorefrontImageDto,
  StorefrontOptionDto,
  StorefrontProductCardDto,
  StorefrontProductDetailsDto,
  StorefrontProductPageDto,
  StorefrontSpecificationDto,
  StorefrontVariantCheckDto,
  StorefrontVariantCheckLineDto,
} from './dto/response.dto.js';
import { availabilityOf, canSupply, offerOf, summaryOf } from './offer.js';
import {
  StorefrontErrorCode,
  StorefrontException,
} from './storefront.errors.js';
import {
  StorefrontRepository,
  type AttributeFilter,
  type BrandRow,
  type MediaRow,
  type ProductCriteria,
  type ProductRow,
  type ProductSort,
  type SellableRow,
} from './storefront.repository.js';

const RELATED_LIMIT = 10;

export type Collection = 'featured' | 'new-arrivals' | 'best-selling';

export const toBrand = (row: BrandRow): StorefrontBrandSummaryDto => ({
  BrandId: row.code,
  Name: row.name,
  Slug: row.slug,
  ImageUrl: row.imageUrl,
});

const toImage = (row: MediaRow): StorefrontImageDto => ({
  Url: row.url,
  ThumbUrl: row.thumbUrl,
  FullSizeUrl: row.fullSizeUrl,
  AltText: row.altText,
  Title: row.title,
});

/** `12.5000` reads as `12.5`. */
export const plainNumber = (value: string): string =>
  value.includes('.') ? value.replace(/\.?0+$/, '') : value;

const money = (minor: bigint): string =>
  `${minor / 100n}.${String(minor % 100n).padStart(2, '0')}`;

@Injectable()
export class StorefrontProductsService {
  constructor(private readonly repository: StorefrontRepository) {}

  /** `categoryId` is the one of the path, which wins over the query. */
  async list(
    query: StorefrontProductListQueryDto,
    categoryId: number | undefined = query.CategoryId,
  ): Promise<StorefrontProductPageDto> {
    const criteria: ProductCriteria = {
      search: query.Search,
      categoryIds:
        categoryId === undefined
          ? undefined
          : await this.categorySubtree(categoryId),
      brandCodes: query.BrandIds,
      priceMin: query.PriceMin,
      priceMax: query.PriceMax,
      inStock: query.InStock,
      attributes: await this.attributeFilters(query.Attributes),
    };
    const sort =
      query.SortBy ?? (query.Search === undefined ? 'position' : 'relevance');
    return this.page(criteria, sort, query);
  }

  async collection(
    name: Collection,
    query: { PageNumber: number; PageSize: number },
  ): Promise<StorefrontProductPageDto> {
    switch (name) {
      case 'featured':
        return this.page({ featured: true }, 'position', query);
      case 'new-arrivals':
        return this.page({}, 'newest', query);
      case 'best-selling':
        return this.page({ soldOnly: true }, 'popularity', query);
    }
  }

  /** The products of a widget zone, in the zone's order; the zone must exist. */
  zoneProducts(
    zoneId: number,
    query: { PageNumber: number; PageSize: number },
  ): Promise<StorefrontProductPageDto> {
    return this.page({ zoneId }, 'zone', query);
  }

  async details(
    slug: string,
    variantCode: number | undefined,
  ): Promise<StorefrontProductDetailsDto> {
    const product = await this.require(slug);
    const [rows, media, links, categories, specifications, brandRows] =
      await Promise.all([
        this.repository.sellable([product.id]),
        this.repository.media([product.id]),
        this.repository.categoryLinks([product.id]),
        this.repository.categories(),
        this.repository.specifications(product.id),
        this.repository.brands(product.brandId ? [product.brandId] : []),
      ]);
    if (rows.length === 0) {
      throw new StorefrontException(StorefrontErrorCode.ProductNotFound);
    }
    const selected = this.select(rows, variantCode);
    const options = await this.repository.variantOptions(
      product.id,
      rows.map((row) => row.variantId),
    );

    const tree = new CategoryTree(categories);
    // The primary category's trail, or the first one customers can see.
    const trail = links
      .map((link) => tree.path(link.categoryId))
      .find((path) => path.length > 0);
    const at = new Date();
    const own = media.filter((m) => m.variantId === null).map(toImage);
    const [brand] = brandRows;
    const summary = summaryOf(rows, at);
    const chosen = offerOf(selected, at);

    return {
      ProductId: product.code,
      Name: product.name,
      Slug: product.slug,
      ShortDescription: product.shortDescription,
      Description: product.description,
      Brand: brand ? toBrand(brand) : null,
      Breadcrumb: (trail ?? []).map((c) => ({
        CategoryId: c.code,
        Name: c.name,
        Slug: c.slug,
      })),
      Images: own,
      Specifications: this.specifications(specifications),
      Options: this.options(options),
      Variants: rows.map((row) => {
        const values = options.filter((o) => o.variantId === row.variantId);
        return {
          VariantId: row.variantCode,
          Sku: row.sku,
          IsDefault: row.isDefault,
          OptionIds: values.map((o) => o.optionId),
          Attributes: values.map((o) => ({
            AttributeId: o.attributeId,
            Name: o.name,
            OptionId: o.optionId,
            Value: o.value,
          })),
          ...offerOf(row, at),
          Images: media
            .filter((m) => m.variantId === row.variantId)
            .map(toImage),
          MinQuantity: row.minQuantity,
          MaxQuantity: row.maxQuantity,
        };
      }),
      SelectedVariantId: selected.variantCode,
      // Of the selected variant.
      Price: chosen.Price,
      RegularPrice: chosen.RegularPrice,
      OnSale: chosen.OnSale,
      Currency: chosen.Currency,
      Availability: chosen.Availability,
      MaxPrice: summary.MaxPrice,
      IsFreeShipping: product.isFreeShipping,
      DeliveryEstimate: product.deliveryEstimate,
      MarkAsNew: product.markAsNew,
      Tags: product.tags,
      MetaTitle: product.metaTitle,
      MetaDescription: product.metaDescription,
      MetaKeywords: product.metaKeywords,
    };
  }

  async related(slug: string): Promise<StorefrontProductCardDto[]> {
    const product = await this.require(slug);
    const links = await this.repository.categoryLinks([product.id]);
    const ids = await this.repository.related(
      product,
      links.map((link) => link.categoryId),
      links.find((link) => link.isPrimary)?.categoryId,
      RELATED_LIMIT,
      new Date(),
    );
    return this.cards(ids);
  }

  /** Whether each line can be bought now, at what price. */
  async check(
    items: StorefrontVariantCheckItemDto[],
  ): Promise<StorefrontVariantCheckDto> {
    const found = await this.repository.sellableByCode(
      items.map((item) => item.VariantId),
    );
    const at = new Date();
    const lines = items.map(
      ({ VariantId, Quantity }): StorefrontVariantCheckLineDto => {
        const row = found.find((r) => r.variantCode === VariantId);
        if (!row) {
          return {
            VariantId,
            Quantity,
            CanPurchase: false,
            Problem: 'VARIANT_UNAVAILABLE',
            ProductId: null,
            ProductSlug: null,
            Name: null,
            Sku: null,
            Price: null,
            RegularPrice: null,
            OnSale: null,
            LineTotal: null,
            Currency: null,
            Availability: null,
          };
        }
        const offer = offerOf(row, at);
        const problem =
          availabilityOf(row.level) === 'OUT_OF_STOCK'
            ? 'OUT_OF_STOCK'
            : Quantity < row.minQuantity
              ? 'BELOW_MINIMUM'
              : Quantity > row.maxQuantity
                ? 'ABOVE_MAXIMUM'
                : canSupply(row.level, Quantity)
                  ? null
                  : 'QUANTITY_NOT_AVAILABLE';
        return {
          VariantId,
          Quantity,
          CanPurchase: problem === null,
          Problem: problem,
          ProductId: row.product.code,
          ProductSlug: row.product.slug,
          Name: row.product.name,
          Sku: row.sku,
          Price: offer.Price,
          RegularPrice: offer.RegularPrice,
          OnSale: offer.OnSale,
          LineTotal: money(toMinor(offer.Price) * BigInt(Quantity)),
          Currency: offer.Currency,
          Availability: offer.Availability,
        };
      },
    );
    return {
      Items: lines,
      CanPurchaseAll: lines.every((line) => line.CanPurchase),
    };
  }

  /** The rows of an active category and everything shown below it. */
  async categorySubtree(code: number): Promise<string[]> {
    const tree = new CategoryTree(await this.repository.categories());
    const category = tree.all().find((c) => c.code === code);
    if (!category) {
      throw new StorefrontException(StorefrontErrorCode.CategoryNotFound);
    }
    return tree.subtreeIds(category.id);
  }

  private async page(
    criteria: ProductCriteria,
    sort: ProductSort,
    { PageNumber, PageSize }: { PageNumber: number; PageSize: number },
  ): Promise<StorefrontProductPageDto> {
    const { ids, total } = await this.repository.search(
      criteria,
      sort,
      {
        limit: PageSize,
        offset: skipOf({ pageNumber: PageNumber, pageSize: PageSize }),
      },
      new Date(),
    );
    return {
      Items: await this.cards(ids),
      TotalCount: total,
      PageNumber,
      PageSize,
      TotalPages: totalPages(total, PageSize),
    };
  }

  /** The cards of these products, in this order, in a fixed number of queries. */
  private async cards(ids: string[]): Promise<StorefrontProductCardDto[]> {
    const [products, sellable, media] = await Promise.all([
      this.repository.products(ids),
      this.repository.sellable(ids),
      this.repository.media(ids),
    ]);
    const brands = await this.repository.brands(
      products.flatMap((p) => (p.brandId ? [p.brandId] : [])),
    );
    const at = new Date();
    return ids.flatMap((id) => {
      const product = products.find((p) => p.id === id);
      const rows = sellable.filter((row) => row.productId === id);
      if (!product || rows.length === 0) return [];
      return [this.card(product, rows, media, brands, at)];
    });
  }

  private card(
    product: ProductRow,
    rows: SellableRow[],
    media: MediaRow[],
    brands: BrandRow[],
    at: Date,
  ): StorefrontProductCardDto {
    const brand = brands.find((b) => b.id === product.brandId);
    const own = media.filter((m) => m.productId === product.id);
    const image = own.find((m) => m.variantId === null) ?? own[0];
    const hasOptions = product.productType === 'VARIABLE';
    return {
      ProductId: product.code,
      Name: product.name,
      Slug: product.slug,
      Brand: brand ? toBrand(brand) : null,
      ImageUrl: image ? (image.thumbUrl ?? image.url) : null,
      ...summaryOf(rows, at),
      HasOptions: hasOptions,
      // What "add to cart" takes when there is nothing to choose.
      DefaultVariantId: hasOptions ? null : rows[0].variantCode,
      IsFreeShipping: product.isFreeShipping,
      MarkAsNew: product.markAsNew,
    };
  }

  private async require(slug: string): Promise<ProductRow> {
    const product = await this.repository.productBySlug(slug);
    if (!product) {
      throw new StorefrontException(StorefrontErrorCode.ProductNotFound);
    }
    return product;
  }

  private select(
    rows: SellableRow[],
    variantCode: number | undefined,
  ): SellableRow {
    if (variantCode !== undefined) {
      const wanted = rows.find((row) => row.variantCode === variantCode);
      if (!wanted) {
        throw new StorefrontException(StorefrontErrorCode.VariantNotFound);
      }
      return wanted;
    }
    // The default, unless it is sold out and another is not.
    const inStock = rows.filter(
      (row) => availabilityOf(row.level) !== 'OUT_OF_STOCK',
    );
    const pool = inStock.length > 0 ? inStock : rows;
    return pool.find((row) => row.isDefault) ?? pool[0];
  }

  private specifications(
    rows: Awaited<ReturnType<StorefrontRepository['specifications']>>,
  ): StorefrontSpecificationDto[] {
    const found = new Map<string, StorefrontSpecificationDto>();
    for (const row of rows) {
      const value =
        row.option ??
        row.text ??
        (row.number !== null
          ? plainNumber(row.number)
          : row.boolean
            ? 'Yes'
            : 'No');
      const entry = found.get(row.key);
      if (entry) entry.Values.push(value);
      else {
        found.set(row.key, {
          Key: row.key,
          Name: row.name,
          Unit: row.unit,
          Values: [value],
        });
      }
    }
    return [...found.values()];
  }

  /** What can be chosen: only values that a buyable variant has. */
  private options(
    rows: Awaited<ReturnType<StorefrontRepository['variantOptions']>>,
  ): StorefrontOptionDto[] {
    const found = new Map<number, StorefrontOptionDto>();
    const ordered = [...rows].sort(
      (a, b) => a.optionOrder - b.optionOrder || a.optionId - b.optionId,
    );
    // `rows` are in axis order; the values of each follow their own.
    for (const row of rows) {
      if (found.has(row.attributeId)) continue;
      found.set(row.attributeId, {
        AttributeId: row.attributeId,
        Key: row.key,
        Name: row.name,
        Values: [],
      });
    }
    for (const row of ordered) {
      const option = found.get(row.attributeId)!;
      if (option.Values.some((v) => v.OptionId === row.optionId)) continue;
      option.Values.push({
        OptionId: row.optionId,
        Value: row.value,
        SwatchHex: row.swatchHex,
      });
    }
    return [...found.values()];
  }

  private async attributeFilters(
    raw: string[] | undefined,
  ): Promise<AttributeFilter[] | undefined> {
    if (!raw?.length) return undefined;
    const wanted = new Map<string, string[]>();
    for (const entry of raw) {
      const [key, values] = entry.split(':');
      wanted.set(key, [...(wanted.get(key) ?? []), ...values.split(',')]);
    }
    const found = await this.repository.attributesByKey([...wanted.keys()]);
    return [...wanted].map(([key, values]) => {
      const attribute = found.find((a) => a.key === key);
      const valid = {
        BOOLEAN: /^(true|false)$/,
        NUMBER: /^-?\d{1,10}(\.\d{1,4})?$/,
        SELECT: /^\d{1,9}$/,
        MULTI_SELECT: /^\d{1,9}$/,
        TEXT: null,
      };
      const pattern = attribute && valid[attribute.inputType];
      if (!attribute || !pattern || !values.every((v) => pattern.test(v))) {
        throw new StorefrontException(
          StorefrontErrorCode.InvalidFilter,
          `Attributes: "${key}" cannot be filtered like that`,
        );
      }
      return {
        attributeId: attribute.id,
        inputType: attribute.inputType,
        isVariantOption: attribute.scope === 'VARIANT_OPTION',
        values,
      };
    });
  }
}
