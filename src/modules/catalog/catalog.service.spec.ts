import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  bata,
  categories,
  eraser,
  matador,
  notebook,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import { discountOf } from '../../../test/fixtures/discount.fixtures.js';
import { DiscountCalculator } from '../discount/discount-engine.js';
import { DiscountType } from '../discount/discount-type.js';
import { DiscountService } from '../discount/discount.service.js';
import { ProductSorting } from './catalog-query.js';
import { CatalogService, toSpecificationFilters } from './catalog.service.js';
import { CategoryRepository } from './category.repository.js';
import type { CatalogProductsQueryDto } from './dto/catalog-query.dto.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { ProductVariantResolver } from './product-variant.resolver.js';
import { ProductRepository } from './product.repository.js';

const query = (
  change: Partial<CatalogProductsQueryDto> = {},
): CatalogProductsQueryDto => ({
  PageNumber: 1,
  PageSize: 20,
  OrderBy: ProductSorting.Position,
  ...change,
});
const options = {
  priceRange: { min: 15, max: 1450 },
  manufacturerIds: [5, 6],
  specifications: [{ name: 'Material', values: ['Canvas', 'Rubber'] }],
};

describe('toSpecificationFilters', () => {
  it('groups Name:Value pairs by name, keeping colons in values', () => {
    expect(
      toSpecificationFilters([
        'Material:Canvas',
        ' Size : A5 ',
        'Material:Rubber',
        'Material:Canvas',
        'Ratio:16:9',
      ]),
    ).toEqual([
      { name: 'Material', values: ['Canvas', 'Rubber'] },
      { name: 'Size', values: ['A5'] },
      { name: 'Ratio', values: ['16:9'] },
    ]);
    expect(toSpecificationFilters()).toEqual([]);
  });
});

describe('CatalogService', () => {
  let service: CatalogService;
  const products = { findCatalogPage: vi.fn(), findFilterOptions: vi.fn() };
  const manufacturers = {
    findPublished: vi.fn(),
    findPublishedById: vi.fn(),
    findPublishedByIds: vi.fn(),
  };
  const categoryRepository = { findAll: vi.fn() };
  const discounts = { forAnyone: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    categoryRepository.findAll.mockResolvedValue(categories());
    products.findCatalogPage.mockResolvedValue({
      items: [notebook(), eraser()],
      totalCount: 2,
    });
    products.findFilterOptions.mockResolvedValue(options);
    manufacturers.findPublishedByIds.mockResolvedValue([bata, matador]);
    manufacturers.findPublishedById.mockResolvedValue(matador);
    discounts.forAnyone.mockResolvedValue(DiscountCalculator.NONE);

    const moduleRef = await Test.createTestingModule({
      providers: [
        CatalogService,
        ProductVariantResolver,
        { provide: ProductRepository, useValue: products },
        { provide: ManufacturerRepository, useValue: manufacturers },
        { provide: CategoryRepository, useValue: categoryRepository },
        { provide: DiscountService, useValue: discounts },
      ],
    }).compile();
    service = moduleRef.get(CatalogService);
  });

  it('returns the visible categories as a tree', async () => {
    const { Data } = await service.listCategories();
    expect(Data.map((category) => category.Name)).toEqual([
      'Stationery',
      'Footwear',
    ]);
    expect(Data[0].SubCategories.map((category) => category.Id)).toEqual([
      4, 5,
    ]);
  });

  describe('getCategoryProducts', () => {
    it('lists the products of the category and its subcategories, with filters', async () => {
      const result = await service.getCategoryProducts(
        1,
        query({
          PageNumber: 2,
          PageSize: 5,
          OrderBy: ProductSorting.PriceDesc,
          PriceMin: 10,
          ManufacturerIds: [6],
          Spec: ['Material:Rubber'],
        }),
      );

      expect(products.findCatalogPage).toHaveBeenCalledWith(
        { categoryIds: [1, 4, 5] },
        {
          manufacturerIds: [6],
          priceMin: 10,
          priceMax: undefined,
          specifications: [{ name: 'Material', values: ['Rubber'] }],
        },
        ProductSorting.PriceDesc,
        { pageNumber: 2, pageSize: 5 },
      );
      expect(products.findFilterOptions).toHaveBeenCalledWith({
        categoryIds: [1, 4, 5],
      });
      expect(manufacturers.findPublishedByIds).toHaveBeenCalledWith([5, 6]);
      expect(result).toMatchObject({
        Data: {
          Id: 1,
          Name: 'Stationery',
          Breadcrumb: [{ Id: 1, Name: 'Stationery' }],
          SubCategories: [
            { Id: 4, Name: 'Notebooks' },
            { Id: 5, Name: 'Erasers' },
          ],
          Products: {
            Items: [
              { Id: 1002, FormattedPrice: 'From tk 120.00' },
              { Id: 1003, FormattedPrice: 'tk 15.00' },
            ],
            PageNumber: 2,
            PageSize: 5,
            TotalItems: 2,
            TotalPages: 1,
          },
          Filters: {
            PriceRange: { Min: 15, Max: 1450 },
            Manufacturers: [
              { Id: 5, Name: 'Bata' },
              { Id: 6, Name: 'Matador' },
            ],
          },
        },
        Message: '',
        ErrorList: [''],
      });
    });

    it('shows the breadcrumb of a subcategory', async () => {
      const { Data } = await service.getCategoryProducts(5, query());
      expect(Data.Breadcrumb.map((step) => step.Id)).toEqual([1, 5]);
      expect(products.findCatalogPage).toHaveBeenCalledWith(
        { categoryIds: [5] },
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });

    it('returns 404 for a hidden or unknown category', async () => {
      const result = service.getCategoryProducts(7, query());
      await expect(result).rejects.toBeInstanceOf(NotFoundException);
      await expect(result).rejects.toMatchObject({
        response: {
          message: 'Category not found',
          errors: ['There is no category with id 7'],
        },
      });
      expect(products.findCatalogPage).not.toHaveBeenCalled();
    });
  });

  describe('getManufacturerProducts', () => {
    it("lists the brand's products, without a brand filter", async () => {
      const { Data } = await service.getManufacturerProducts(6, query());

      expect(products.findCatalogPage).toHaveBeenCalledWith(
        { manufacturerId: 6 },
        expect.anything(),
        ProductSorting.Position,
        { pageNumber: 1, pageSize: 20 },
      );
      expect(manufacturers.findPublishedByIds).toHaveBeenCalledWith([]);
      expect(Data).toMatchObject({
        Id: 6,
        Name: 'Matador',
        Description: '<p>Pens, erasers and more.</p>',
      });
    });

    it('returns 404 for a hidden or unknown brand', async () => {
      manufacturers.findPublishedById.mockResolvedValue(null);

      await expect(
        service.getManufacturerProducts(9, query()),
      ).rejects.toMatchObject({
        response: {
          message: 'Manufacturer not found',
          errors: ['There is no manufacturer with id 9'],
        },
      });
    });
  });

  it('searches by text', async () => {
    const { Data } = await service.search({ ...query(), q: 'eraser' });

    expect(products.findCatalogPage).toHaveBeenCalledWith(
      { text: 'eraser' },
      expect.anything(),
      ProductSorting.Position,
      expect.anything(),
    );
    expect(Data.Q).toBe('eraser');
  });

  it('lists the featured products in the store order', async () => {
    products.findCatalogPage.mockResolvedValue({
      items: [sneaker()],
      totalCount: 1,
    });

    const featured = await service.featuredProducts();
    expect(products.findCatalogPage).toHaveBeenCalledWith(
      { showOnHomepage: true },
      {},
      ProductSorting.Position,
      { pageNumber: 1, pageSize: 20 },
    );
    expect(featured).toEqual([
      expect.objectContaining({ Id: 1001, Price: 1300, PriceFrom: true }),
    ]);
  });

  it('lists prices less the discounts anyone gets', async () => {
    discounts.forAnyone.mockResolvedValue(
      new DiscountCalculator([
        discountOf({ categoryIds: [4] }),
        discountOf({
          discountId: 2,
          discountType: DiscountType.AssignedToSkus,
          usePercentage: false,
          discountAmount: 100,
          categoryIds: [],
          productIds: [1001],
        }),
      ]),
    );
    products.findCatalogPage.mockResolvedValue({
      items: [sneaker(), notebook(), eraser()],
      totalCount: 3,
    });

    const featured = await service.featuredProducts();
    expect(
      featured.map(({ Id, Price, OldPrice, PriceFrom }) => ({
        Id,
        Price,
        OldPrice,
        PriceFrom,
      })),
    ).toEqual([
      // The variant's own old price, when higher, stays the old price.
      { Id: 1001, Price: 1200, OldPrice: 1500, PriceFrom: true },
      { Id: 1002, Price: 108, OldPrice: 120, PriceFrom: true },
      // No discount: the price block is the product's own.
      { Id: 1003, Price: 15, OldPrice: 20, PriceFrom: false },
    ]);
  });

  it('lists the published brands', async () => {
    manufacturers.findPublished.mockResolvedValue([bata]);

    await expect(service.listManufacturers()).resolves.toEqual({
      Data: [
        {
          Id: 5,
          Name: 'Bata',
          SeName: 'bata',
          Description: null,
          PictureUrl: null,
        },
      ],
      Message: '',
      ErrorList: [''],
    });
  });
});
