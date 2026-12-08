import {
  bata,
  categories,
  eraser,
  matador,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import {
  toCatalogFiltersDto,
  toCategoryTreeDto,
  toPagedProductsDto,
  toProductOverviewDto,
} from './catalog.mapper.js';
import { buildCategoryTree } from './category-tree.js';

describe('toProductOverviewDto', () => {
  it('shows a starting price for a product whose options cost more', () => {
    expect(
      toProductOverviewDto(sneaker(), {
        price: 1300,
        oldPrice: 1500,
        priceVaries: true,
      }),
    ).toStrictEqual({
      Id: 1001,
      Name: 'Classic Canvas Sneaker',
      SeName: 'classic-canvas-sneaker',
      ShortDescription: 'Lightweight everyday sneaker',
      Sku: 'SNK',
      // The first picture in display order.
      DefaultPictureModel: {
        Id: 1,
        ImageUrl: 'https://cdn.test/white.jpg',
        ThumbImageUrl: 'https://cdn.test/white.jpg',
        FullSizeImageUrl: 'https://cdn.test/white-full.jpg',
        Title: 'white',
        AlternateText: null,
      },
      Price: 1300,
      FormattedPrice: 'From tk 1,300.00',
      OldPrice: 1500,
      FormattedOldPrice: 'tk 1,500.00',
      Discount: 13,
      DiscountValue: 200,
      FormattedDiscountValue: 'tk 200.00',
      PriceFrom: true,
      InStock: true,
      MarkAsNew: false,
      IsFreeShipping: true,
      DisableBuyButton: false,
      OrderMinimumQuantity: 1,
      OrderMaximumQuantity: 10,
      RequiresAttributes: true,
    });
  });

  it('shows a plain price for a product without options', () => {
    expect(
      toProductOverviewDto(eraser({ markAsNew: true, stockQuantity: 0 }), {
        price: 15,
        oldPrice: 20,
        priceVaries: false,
      }),
    ).toMatchObject({
      FormattedPrice: 'tk 15.00',
      PriceFrom: false,
      InStock: false,
      MarkAsNew: true,
      RequiresAttributes: false,
    });
  });
});

it('maps the category tree for the menu', () => {
  const [stationery] = buildCategoryTree(categories());
  expect(toCategoryTreeDto(stationery)).toStrictEqual({
    Id: 1,
    Name: 'Stationery',
    SeName: 'stationery',
    PictureUrl: null,
    IncludeInTopMenu: true,
    ShowOnHomepage: true,
    SubCategories: [
      {
        Id: 4,
        Name: 'Notebooks',
        SeName: 'notebooks',
        PictureUrl: 'https://cdn.test/nb.png',
        IncludeInTopMenu: true,
        ShowOnHomepage: false,
        SubCategories: [],
      },
      {
        Id: 5,
        Name: 'Erasers',
        SeName: 'erasers',
        PictureUrl: null,
        IncludeInTopMenu: false,
        ShowOnHomepage: false,
        SubCategories: [],
      },
    ],
  });
});

it('pages products, counting the pages', () => {
  const page = toPagedProductsDto(
    { items: [eraser()], totalCount: 41 },
    { pageNumber: 3, pageSize: 20 },
    (product) => ({ Id: product.productId }) as never,
  );
  expect(page).toStrictEqual({
    Items: [{ Id: 1003 }],
    PageNumber: 3,
    PageSize: 20,
    TotalItems: 41,
    TotalPages: 3,
  });
});

it('maps the filter choices', () => {
  expect(
    toCatalogFiltersDto(
      {
        priceRange: { min: 15, max: 1450 },
        manufacturerIds: [5, 6],
        specifications: [{ name: 'Material', values: ['Canvas', 'Rubber'] }],
      },
      [bata, matador],
    ),
  ).toStrictEqual({
    PriceRange: { Min: 15, Max: 1450 },
    Manufacturers: [
      { Id: 5, Name: 'Bata' },
      { Id: 6, Name: 'Matador' },
    ],
    Specifications: [{ Name: 'Material', Values: ['Canvas', 'Rubber'] }],
  });
});
