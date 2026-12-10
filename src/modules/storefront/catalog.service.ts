import { Injectable } from '@nestjs/common';
import { CategoryTree } from './category-tree.js';
import type { StorefrontFacetQueryDto } from './dto/query.dto.js';
import type {
  StorefrontAttributeFacetDto,
  StorefrontBrandSummaryDto,
  StorefrontCategoryDetailsDto,
  StorefrontCategoryTreeDto,
  StorefrontFiltersDto,
} from './dto/response.dto.js';
import { plainNumber, toBrand } from './products.service.js';
import {
  StorefrontErrorCode,
  StorefrontException,
} from './storefront.errors.js';
import {
  StorefrontRepository,
  type CategoryRow,
} from './storefront.repository.js';

const toNode = (
  tree: CategoryTree<CategoryRow>,
  row: CategoryRow,
): StorefrontCategoryTreeDto => ({
  CategoryId: row.code,
  Name: row.name,
  Slug: row.slug,
  ImageUrl: row.imageUrl,
  ShowOnHomepage: row.showOnHomepage,
  IncludeInTopMenu: row.includeInTopMenu,
  Children: tree.children(row.id).map((child) => toNode(tree, child)),
});

/** Categories, brands and the filter choices. */
@Injectable()
export class StorefrontCatalogService {
  constructor(private readonly repository: StorefrontRepository) {}

  async categoryTree(): Promise<StorefrontCategoryTreeDto[]> {
    const tree = await this.tree();
    return tree.children(null).map((row) => toNode(tree, row));
  }

  /** The active category with this slug, and its id for listing. */
  async category(slug: string): Promise<StorefrontCategoryDetailsDto> {
    const tree = await this.tree();
    const row = tree.all().find((c) => c.slug === slug);
    if (!row) {
      throw new StorefrontException(StorefrontErrorCode.CategoryNotFound);
    }
    return {
      CategoryId: row.code,
      Name: row.name,
      Slug: row.slug,
      ImageUrl: row.imageUrl,
      Description: row.description,
      Breadcrumb: tree.path(row.id).map((c) => ({
        CategoryId: c.code,
        Name: c.name,
        Slug: c.slug,
      })),
      Subcategories: tree.children(row.id).map((c) => toNode(tree, c)),
      MetaTitle: row.metaTitle,
      MetaDescription: row.metaDescription,
      MetaKeywords: row.metaKeywords,
    };
  }

  async brands(): Promise<StorefrontBrandSummaryDto[]> {
    return (await this.repository.brands()).map(toBrand);
  }

  /** The choices over a category or a search, before any filter. */
  async filters({
    CategoryId,
    Search,
  }: StorefrontFacetQueryDto): Promise<StorefrontFiltersDto> {
    const [tree, assignments] = await Promise.all([
      this.tree(),
      this.repository.filterAssignments(),
    ]);
    let categoryIds: string[] | undefined;
    let offered = assignments.filter((a) => a.isFilterable);
    if (CategoryId !== undefined) {
      const category = tree.all().find((c) => c.code === CategoryId);
      if (!category) {
        throw new StorefrontException(StorefrontErrorCode.CategoryNotFound);
      }
      categoryIds = tree.subtreeIds(category.id);
      // Down the path the nearest assignment of an attribute wins.
      const inherited = new Map<string, (typeof assignments)[number]>();
      for (const node of tree.path(category.id)) {
        for (const a of assignments) {
          if (a.categoryId === node.id) inherited.set(a.attribute.id, a);
        }
      }
      const below = new Set(categoryIds.slice(1));
      offered = [
        ...inherited.values(),
        ...assignments.filter((a) => below.has(a.categoryId)),
      ]
        .filter((a) => a.isFilterable)
        .sort((a, b) => a.displayOrder - b.displayOrder);
    }
    const attributes = new Map(
      offered.map((a) => [a.attribute.id, a.attribute]),
    );
    const facets = await this.repository.facets(
      { categoryIds, search: Search },
      [...attributes.keys()],
      new Date(),
    );

    const found: StorefrontAttributeFacetDto[] = [];
    for (const attribute of attributes.values()) {
      const values = facets.values
        .filter((v) => v.attributeId === attribute.id)
        .map((v) => {
          const number = v.number === null ? null : plainNumber(v.number);
          const boolean = v.boolean === null ? null : String(v.boolean);
          const value = String(v.optionId ?? number ?? boolean);
          return {
            Value: value,
            Label: v.label ?? number ?? (boolean === 'true' ? 'Yes' : 'No'),
            SwatchHex: v.swatchHex,
            Count: v.count,
          };
        });
      if (values.length > 0) {
        found.push({
          Key: attribute.key,
          Name: attribute.name,
          Unit: attribute.unit,
          Values: values,
        });
      }
    }
    const { min, max } = facets.priceRange;
    return {
      PriceRange: min !== null && max !== null ? { Min: min, Max: max } : null,
      Brands: facets.brands.map((b) => ({
        BrandId: b.brandId,
        Name: b.name,
        Count: b.count,
      })),
      Attributes: found,
    };
  }

  private async tree(): Promise<CategoryTree<CategoryRow>> {
    return new CategoryTree(await this.repository.categories());
  }
}
