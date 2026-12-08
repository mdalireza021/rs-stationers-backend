import {
  catalogFilter,
  catalogSort,
  ProductSorting,
  VISIBLE_PRODUCT,
} from './catalog-query.js';

describe('catalogFilter', () => {
  it('lists only visible products', () => {
    expect(catalogFilter({})).toEqual({ $and: [VISIBLE_PRODUCT] });
  });

  it('combines the scope with every filter', () => {
    expect(
      catalogFilter(
        { categoryIds: [1, 4], manufacturerId: 5, showOnHomepage: true },
        {
          manufacturerIds: [5, 6],
          priceMin: 100,
          priceMax: 500,
          specifications: [
            { name: 'Material', values: ['Canvas', 'Rubber'] },
            { name: 'Sole', values: ['Rubber'] },
          ],
        },
      ),
    ).toEqual({
      $and: [
        VISIBLE_PRODUCT,
        { categoryIds: { $in: [1, 4] } },
        { manufacturerIds: 5 },
        { showOnHomepage: true },
        { manufacturerIds: { $in: [5, 6] } },
        { price: { $gte: 100, $lte: 500 } },
        {
          specifications: {
            $elemMatch: {
              name: 'Material',
              value: { $in: ['Canvas', 'Rubber'] },
            },
          },
        },
        {
          specifications: {
            $elemMatch: { name: 'Sole', value: { $in: ['Rubber'] } },
          },
        },
      ],
    });
  });

  it('keeps one side of a price range, and ignores an empty brand filter', () => {
    expect(catalogFilter({}, { priceMin: 0, manufacturerIds: [] })).toEqual({
      $and: [VISIBLE_PRODUCT, { price: { $gte: 0 } }],
    });
  });

  it('puts a text search at the top level', () => {
    expect(catalogFilter({ text: 'notebook' })).toEqual({
      $text: { $search: 'notebook' },
      $and: [VISIBLE_PRODUCT],
    });
  });
});

describe('catalogSort', () => {
  it.each([
    [ProductSorting.Position, { displayOrder: 1, name: 1, productId: 1 }],
    [ProductSorting.NameAsc, { name: 1, productId: 1 }],
    [ProductSorting.NameDesc, { name: -1, productId: 1 }],
    [ProductSorting.PriceAsc, { price: 1, productId: 1 }],
    [ProductSorting.PriceDesc, { price: -1, productId: 1 }],
    [ProductSorting.CreatedOn, { createdAt: -1, productId: -1 }],
  ])('sorts %s with a tie-breaker', (sorting, sort) => {
    expect(catalogSort(sorting)).toEqual(sort);
  });

  it('sorts a search in the store order by relevance', () => {
    expect(catalogSort(ProductSorting.Position, true)).toEqual({
      score: { $meta: 'textScore' },
      displayOrder: 1,
      productId: 1,
    });
    expect(catalogSort(ProductSorting.PriceAsc, true)).toEqual({
      price: 1,
      productId: 1,
    });
  });
});
