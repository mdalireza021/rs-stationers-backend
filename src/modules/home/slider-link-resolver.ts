import { Injectable } from '@nestjs/common';
import {
  buildCategoryTree,
  type CategoryNode,
} from '../catalog/category-tree.js';
import { CategoryRepository } from '../catalog/category.repository.js';
import { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { TopicRepository } from '../topic/topic.repository.js';
import { type SliderLink, SliderLinkType } from './home-slider-link.js';

/** How a linked item is keyed, e.g. `Product:1001`. */
export const linkKey = (linkType: SliderLinkType, entityId: number): string =>
  `${linkType}:${entityId}`;

const NOUNS: Partial<Record<SliderLinkType, string>> = {
  [SliderLinkType.Product]: 'product',
  [SliderLinkType.Category]: 'category',
  [SliderLinkType.Manufacturer]: 'brand',
  [SliderLinkType.Topic]: 'topic',
};

/** The categories customers see, with their subcategories, as a flat list. */
function visibleCategories(nodes: readonly CategoryNode[]): CategoryNode[] {
  return nodes.flatMap((node) => [node, ...visibleCategories(node.children)]);
}

/** Checks and resolves the items home page slides lead to. */
@Injectable()
export class SliderLinkResolver {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly manufacturers: ManufacturerRepository,
    private readonly topics: TopicRepository,
  ) {}

  /**
   * Why the link cannot be saved: its product, category, brand or topic
   * does not exist (published or not). Null when it can.
   */
  async missingTarget({
    linkType,
    entityId,
  }: SliderLink): Promise<string | null> {
    if (entityId === null) return null;
    const exists = await this.exists(linkType, entityId);
    return exists
      ? null
      : `entityId: there is no ${NOUNS[linkType]} ${entityId}`;
  }

  /**
   * The seNames of the items the links lead to that customers can see, by
   * `linkKey`. A link to a hidden or deleted item has none.
   */
  async visibleSeNames(
    links: readonly SliderLink[],
  ): Promise<Map<string, string>> {
    const idsOf = (type: SliderLinkType) => [
      ...new Set(
        links
          .filter((link) => link.linkType === type && link.entityId !== null)
          .map((link) => link.entityId!),
      ),
    ];
    const productIds = idsOf(SliderLinkType.Product);
    const categoryIds = idsOf(SliderLinkType.Category);
    const [products, categories, manufacturers, topics] = await Promise.all([
      this.products.findPublishedByIds(productIds),
      categoryIds.length > 0 ? this.categories.findAll() : Promise.resolve([]),
      this.manufacturers.findPublishedByIds(idsOf(SliderLinkType.Manufacturer)),
      this.topics.findPublishedByIds(idsOf(SliderLinkType.Topic)),
    ]);
    const visible = new Map<string, string>();
    for (const product of products) {
      visible.set(
        linkKey(SliderLinkType.Product, product.productId),
        product.seName,
      );
    }
    for (const { category } of visibleCategories(
      buildCategoryTree(categories),
    )) {
      if (categoryIds.includes(category.categoryId)) {
        visible.set(
          linkKey(SliderLinkType.Category, category.categoryId),
          category.seName,
        );
      }
    }
    for (const brand of manufacturers) {
      visible.set(
        linkKey(SliderLinkType.Manufacturer, brand.manufacturerId),
        brand.seName,
      );
    }
    for (const topic of topics) {
      visible.set(linkKey(SliderLinkType.Topic, topic.topicId), topic.seName);
    }
    return visible;
  }

  private async exists(type: SliderLinkType, id: number): Promise<boolean> {
    switch (type) {
      case SliderLinkType.Product:
        return (await this.products.existingIds([id])).has(id);
      case SliderLinkType.Category:
        return (await this.categories.findById(id)) !== null;
      case SliderLinkType.Manufacturer:
        return (await this.manufacturers.findById(id)) !== null;
      case SliderLinkType.Topic:
        return (await this.topics.findById(id)) !== null;
      default:
        return true;
    }
  }
}
