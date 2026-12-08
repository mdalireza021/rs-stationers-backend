import {
  categories,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import type { CategoryRepository } from '../catalog/category.repository.js';
import type { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import type { ProductRepository } from '../catalog/product.repository.js';
import type { TopicRepository } from '../topic/topic.repository.js';
import { SliderLinkType } from './home-slider-link.js';
import { SliderLinkResolver } from './slider-link-resolver.js';

describe('SliderLinkResolver', () => {
  const products = {
    existingIds: vi.fn(),
    findPublishedByIds: vi.fn(),
  };
  const categoryRepository = { findAll: vi.fn(), findById: vi.fn() };
  const manufacturers = { findPublishedByIds: vi.fn(), findById: vi.fn() };
  const topics = { findPublishedByIds: vi.fn(), findById: vi.fn() };
  const resolver = new SliderLinkResolver(
    products as unknown as ProductRepository,
    categoryRepository as unknown as CategoryRepository,
    manufacturers as unknown as ManufacturerRepository,
    topics as unknown as TopicRepository,
  );
  const link = (linkType: SliderLinkType, entityId: number) => ({
    linkType,
    entityId,
    url: null,
  });

  beforeEach(() => {
    vi.resetAllMocks();
    products.findPublishedByIds.mockResolvedValue([]);
    manufacturers.findPublishedByIds.mockResolvedValue([]);
    topics.findPublishedByIds.mockResolvedValue([]);
  });

  it('names the missing item of a link', async () => {
    products.existingIds.mockResolvedValue(new Set());
    manufacturers.findById.mockResolvedValue({ manufacturerId: 5 });

    await expect(
      resolver.missingTarget(link(SliderLinkType.Product, 9)),
    ).resolves.toBe('entityId: there is no product 9');
    await expect(
      resolver.missingTarget(link(SliderLinkType.Manufacturer, 5)),
    ).resolves.toBeNull();
    await expect(
      resolver.missingTarget({
        linkType: SliderLinkType.None,
        entityId: null,
        url: null,
      }),
    ).resolves.toBeNull();
  });

  it('resolves only the items customers can see', async () => {
    products.findPublishedByIds.mockResolvedValue([sneaker()]);
    categoryRepository.findAll.mockResolvedValue(categories());

    const seNames = await resolver.visibleSeNames([
      link(SliderLinkType.Product, 1001),
      link(SliderLinkType.Category, 4),
      // Under the unpublished Archive.
      link(SliderLinkType.Category, 7),
    ]);

    expect(seNames).toEqual(
      new Map([
        ['Product:1001', 'classic-canvas-sneaker'],
        ['Category:4', 'notebooks'],
      ]),
    );
    expect(products.findPublishedByIds).toHaveBeenCalledWith([1001]);
  });

  it('reads no categories when no slide leads to one', async () => {
    await resolver.visibleSeNames([link(SliderLinkType.Topic, 1)]);
    expect(categoryRepository.findAll).not.toHaveBeenCalled();
  });
});
