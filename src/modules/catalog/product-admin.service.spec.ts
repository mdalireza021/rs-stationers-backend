import { Test } from '@nestjs/testing';
import { csvLines } from '../../../test/fixtures/csv.js';
import { EXPORT_READ_LIMIT } from '../../common/csv/csv-export.js';
import { DiscountRepository } from '../discount/discount.repository.js';
import {
  bata,
  categories,
  matador,
  notebook,
  sneaker,
  without,
} from '../../../test/fixtures/catalog.fixtures.js';
import { DuplicateSeNameError, ProductChangedError } from './catalog.errors.js';
import { CategoryRepository } from './category.repository.js';
import type { ProductFormDto } from './dto/admin/admin-product.dto.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { ProductAdminService } from './product-admin.service.js';
import { SeNameService } from './se-name.service.js';
import { ProductRepository } from './product.repository.js';

const pencil: ProductFormDto = {
  name: 'HB Pencil',
  price: 10,
  stockQuantity: 100,
  categoryIds: [4],
  manufacturerIds: [6],
};

describe('ProductAdminService', () => {
  let service: ProductAdminService;
  const products = {
    findAdminPage: vi.fn(),
    findAdminExport: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    replace: vi.fn(),
    setPublished: vi.fn(),
    setStock: vi.fn(),
    softDelete: vi.fn(),
  };
  const categoryRepository = { findAll: vi.fn() };
  const manufacturers = { findAll: vi.fn() };

  const expectInvalid = async (result: Promise<unknown>, errors: string[]) => {
    await expect(result).rejects.toMatchObject({
      status: 400,
      response: { message: 'The product is not valid', errors },
    });
  };

  const discounts = { removeTarget: vi.fn() };
  /** Keeps every seName, as when no other item uses it. */
  const seNames = { choose: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    seNames.choose.mockImplementation((seName: string) =>
      Promise.resolve(seName),
    );
    categoryRepository.findAll.mockResolvedValue(categories());
    manufacturers.findAll.mockResolvedValue([bata, matador]);
    products.create.mockImplementation((input: object) =>
      Promise.resolve({ ...notebook(), ...input, productId: 1004 }),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProductAdminService,
        { provide: ProductRepository, useValue: products },
        { provide: CategoryRepository, useValue: categoryRepository },
        { provide: ManufacturerRepository, useValue: manufacturers },
        { provide: DiscountRepository, useValue: discounts },
        { provide: SeNameService, useValue: seNames },
      ],
    }).compile();
    service = moduleRef.get(ProductAdminService);
  });

  it('creates a product with defaults, making the seName from the name', async () => {
    await expect(service.create(pencil)).resolves.toMatchObject({
      productId: 1004,
      name: 'HB Pencil',
      seName: 'hb-pencil',
    });
    expect(products.create).toHaveBeenCalledWith(
      expect.objectContaining({
        seName: 'hb-pencil',
        price: 10,
        published: true,
        orderMaximumQuantity: 10000,
      }),
    );
  });

  it('lists every problem at once', async () => {
    await expectInvalid(
      service.create({
        ...pencil,
        name: '???',
        orderMinimumQuantity: 5,
        orderMaximumQuantity: 2,
        categoryIds: [4, 99],
        manufacturerIds: [7],
        attributes: [
          {
            attributeId: 1,
            name: 'Lead',
            values: [{ valueId: 1, name: 'HB' }],
          },
        ],
        combinations: [{ attributes: [{ attributeId: 1, valueId: 2 }] }],
      }),
      [
        'seName must contain a letter or a digit',
        'The minimum quantity (5) is above the maximum (2)',
        'Combination 1 uses value 2, which attribute 1 does not have',
        'Category 99 does not exist',
        'Manufacturer 7 does not exist',
      ],
    );
    expect(products.create).not.toHaveBeenCalled();
  });

  it('does not load categories or brands for a product without them', async () => {
    await service.create({ name: 'Ruler', price: 20 });
    expect(categoryRepository.findAll).not.toHaveBeenCalled();
    expect(manufacturers.findAll).not.toHaveBeenCalled();
  });

  it('turns a seName in use into a 409', async () => {
    products.create.mockRejectedValue(new DuplicateSeNameError('hb-pencil'));

    await expect(service.create(pencil)).rejects.toMatchObject({
      status: 409,
      response: { errors: ['Another product uses the seName hb-pencil'] },
    });
  });

  describe('replace', () => {
    beforeEach(() => {
      products.findById.mockResolvedValue(
        notebook({ published: false, stockQuantity: 37 }),
      );
      products.replace.mockResolvedValue(notebook({ name: 'HB Pencil' }));
    });
    const pencilWithoutStock = without(pencil, 'stockQuantity');

    it('keeps the seName, published flag and stock the form leaves out', async () => {
      await expect(
        service.replace(1002, pencilWithoutStock),
      ).resolves.toMatchObject({ name: 'HB Pencil' });

      expect(products.replace).toHaveBeenCalledWith(
        1002,
        expect.objectContaining({
          name: 'HB Pencil',
          seName: 'a5-spiral-notebook',
          published: null,
          stockQuantity: null,
        }),
      );
    });

    it('uses what the form gives, slugifying the seName', async () => {
      await service.replace(1002, {
        ...pencil,
        seName: 'HB Pencil 2B',
        published: true,
      });

      expect(products.replace).toHaveBeenCalledWith(
        1002,
        expect.objectContaining({
          seName: 'hb-pencil-2b',
          published: true,
          stockQuantity: 100,
        }),
      );
    });

    it('checks the product with the stored values filled in', async () => {
      await expectInvalid(
        service.replace(1002, {
          ...pencilWithoutStock,
          seName: '???',
          categoryIds: [99],
        }),
        [
          'seName must contain a letter or a digit',
          'Category 99 does not exist',
        ],
      );
      expect(products.replace).not.toHaveBeenCalled();
    });

    it('409s when the product kept changing, and 404s one that does not exist', async () => {
      products.replace.mockRejectedValue(new ProductChangedError(1002));
      await expect(service.replace(1002, pencil)).rejects.toMatchObject({
        status: 409,
        response: { message: 'The product changed while it was being saved' },
      });

      products.findById.mockResolvedValue(null);
      await expect(service.replace(9, pencil)).rejects.toMatchObject({
        status: 404,
        response: { errors: ['There is no product with id 9'] },
      });
    });
  });

  it('exports the products that pass the filters, a line each', async () => {
    products.findAdminExport.mockResolvedValue([
      { ...notebook(), combinations: [] },
      sneaker(),
    ]);

    const lines = await csvLines(
      await service.export({ published: 'true', categoryId: 2 }),
    );

    expect(products.findAdminExport).toHaveBeenCalledWith(
      {
        text: undefined,
        categoryId: 2,
        manufacturerId: undefined,
        published: true,
      },
      EXPORT_READ_LIMIT,
    );
    expect(lines).toHaveLength(4);
    // No combinations: no combination stock.
    expect(lines[1]).toMatch(
      /^1002,A5 Spiral Notebook,[^,]*,[^,]*,true,\d+,[^,]*,250,,/,
    );
    const stock = sneaker().combinations.reduce(
      (sum, combination) => sum + combination.stockQuantity,
      0,
    );
    expect(lines[2]).toContain(`,${stock},2,5,`);
  });

  it('pages the admin list, reading the published filter', async () => {
    products.findAdminPage.mockResolvedValue({
      items: [sneaker()],
      totalCount: 21,
    });

    await expect(
      service.list({ pageNumber: 2, pageSize: 20, q: '', published: 'false' }),
    ).resolves.toMatchObject({
      items: [{ productId: 1001, stockQuantity: 35 }],
      pageNumber: 2,
      totalCount: 21,
      totalPages: 2,
    });
    expect(products.findAdminPage).toHaveBeenCalledWith(
      {
        text: undefined,
        categoryId: undefined,
        manufacturerId: undefined,
        published: false,
      },
      { pageNumber: 2, pageSize: 20 },
    );
  });

  describe('setStock', () => {
    beforeEach(() => {
      products.setStock.mockImplementation(() => Promise.resolve(sneaker()));
    });

    it('sets the stock of a combination by its values, in any order', async () => {
      products.findById.mockResolvedValue(sneaker());

      await service.setStock(1001, {
        stockQuantity: 9,
        attributes: [
          { attributeId: 2, valueId: 21 },
          { attributeId: 1, valueId: 12 },
        ],
      });
      expect(products.setStock).toHaveBeenCalledWith(1001, '1:12|2:21', 9);
    });

    it('sets the stock of a product without combinations', async () => {
      products.findById.mockResolvedValue(notebook());

      await service.setStock(1002, { stockQuantity: 9, attributes: null });
      expect(products.setStock).toHaveBeenCalledWith(1002, null, 9);
    });

    it('refuses values that do not fit the product', async () => {
      products.findById.mockResolvedValue(sneaker());
      await expectInvalid(service.setStock(1001, { stockQuantity: 9 }), [
        'This product keeps stock per combination: give the combination in attributes',
      ]);
      await expectInvalid(
        service.setStock(1001, {
          stockQuantity: 9,
          attributes: [{ attributeId: 1, valueId: 13 }],
        }),
        ['The product has no combination 1:13'],
      );

      products.findById.mockResolvedValue(notebook());
      await expectInvalid(
        service.setStock(1002, {
          stockQuantity: 9,
          attributes: [{ attributeId: 1, valueId: 11 }],
        }),
        ['This product has no combinations: leave attributes out'],
      );
      expect(products.setStock).not.toHaveBeenCalled();
    });

    it('returns 404 for a product that does not exist', async () => {
      products.findById.mockResolvedValue(null);

      await expect(
        service.setStock(9, { stockQuantity: 1 }),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  it('publishes, hides and deletes products, 404ing unknown ones', async () => {
    products.setPublished.mockResolvedValue(notebook({ published: false }));
    await expect(service.setPublished(1002, false)).resolves.toMatchObject({
      published: false,
    });
    products.setPublished.mockResolvedValue(null);
    await expect(service.setPublished(9, true)).rejects.toMatchObject({
      status: 404,
    });

    products.softDelete.mockResolvedValue(false);
    await expect(service.delete(9)).rejects.toMatchObject({ status: 404 });
    expect(discounts.removeTarget).not.toHaveBeenCalled();
  });

  it('deletes a product and takes it off the discounts', async () => {
    products.softDelete.mockResolvedValue(true);

    await service.delete(1001);
    expect(products.softDelete).toHaveBeenCalledWith(1001);
    expect(discounts.removeTarget).toHaveBeenCalledWith('productIds', 1001);
  });
});
