import { Test } from '@nestjs/testing';
import { DiscountRepository } from '../discount/discount.repository.js';
import { categories } from '../../../test/fixtures/catalog.fixtures.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import { CategoryAdminService } from './category-admin.service.js';
import { SeNameService } from './se-name.service.js';
import { CategoryRepository } from './category.repository.js';
import { ProductRepository } from './product.repository.js';

describe('CategoryAdminService', () => {
  let service: CategoryAdminService;
  const repository = {
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
  };
  const products = { removeCategory: vi.fn() };
  const discounts = { removeTarget: vi.fn() };
  /** Keeps every seName, as when no other item uses it. */
  const seNames = { choose: vi.fn() };

  const expectInvalid = async (result: Promise<unknown>, errors: string[]) => {
    await expect(result).rejects.toMatchObject({
      status: 400,
      response: { message: 'The category is not valid', errors },
    });
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    seNames.choose.mockImplementation((seName: string) =>
      Promise.resolve(seName),
    );
    repository.findAll.mockResolvedValue(categories());
    repository.findById.mockImplementation((id: number) =>
      Promise.resolve(categories().find((c) => c.categoryId === id) ?? null),
    );
    repository.create.mockImplementation((input: object) =>
      Promise.resolve({ ...input, categoryId: 8, deleted: false }),
    );
    repository.update.mockImplementation((id: number, input: object) =>
      Promise.resolve({ ...input, categoryId: id, deleted: false }),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        CategoryAdminService,
        { provide: CategoryRepository, useValue: repository },
        { provide: ProductRepository, useValue: products },
        { provide: DiscountRepository, useValue: discounts },
        { provide: SeNameService, useValue: seNames },
      ],
    }).compile();
    service = moduleRef.get(CategoryAdminService);
  });

  it('creates a category, making the seName from the name', async () => {
    await expect(
      service.create({ name: 'Gel Pens', parentCategoryId: 1 }),
    ).resolves.toMatchObject({
      categoryId: 8,
      name: 'Gel Pens',
      seName: 'gel-pens',
      parentCategoryId: 1,
      createdAt: null,
    });
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ seName: 'gel-pens', published: true }),
    );
  });

  it('cleans up a given seName', async () => {
    await service.create({ name: 'Pens', seName: ' Ball Pens! ' });
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ seName: 'ball-pens' }),
    );
  });

  it('refuses an unknown parent and an empty seName', async () => {
    await expectInvalid(service.create({ name: '!!!', parentCategoryId: 99 }), [
      'seName must contain a letter or a digit',
      'Parent category 99 does not exist',
    ]);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('refuses to put a category under itself or a subcategory', async () => {
    await expectInvalid(
      service.update(1, { name: 'Stationery', parentCategoryId: 4 }),
      ['A category cannot be placed under itself or one of its subcategories'],
    );
    await expectInvalid(
      service.update(1, { name: 'Stationery', parentCategoryId: 1 }),
      ['A category cannot be placed under itself or one of its subcategories'],
    );
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('moves a category under another one', async () => {
    await expect(
      service.update(5, { name: 'Erasers', parentCategoryId: 2 }),
    ).resolves.toMatchObject({ categoryId: 5, parentCategoryId: 2 });
  });

  it('turns a seName in use into a 409', async () => {
    repository.create.mockRejectedValue(new DuplicateSeNameError('pens'));

    await expect(service.create({ name: 'Pens' })).rejects.toMatchObject({
      status: 409,
      response: {
        message: 'SeName is already in use',
        errors: ['Another category uses the seName pens'],
      },
    });
  });

  it('returns 404 for a category that does not exist', async () => {
    await expect(service.get(99)).rejects.toMatchObject({
      status: 404,
      response: {
        message: 'Category not found',
        errors: ['There is no category with id 99'],
      },
    });
    await expect(service.update(99, { name: 'X' })).rejects.toMatchObject({
      status: 404,
    });
    repository.softDelete.mockResolvedValue(false);
    await expect(service.delete(99)).rejects.toMatchObject({ status: 404 });
    expect(products.removeCategory).not.toHaveBeenCalled();
  });

  it('deletes a category and takes it off the products and discounts', async () => {
    repository.softDelete.mockResolvedValue(true);

    await service.delete(4);
    expect(repository.softDelete).toHaveBeenCalledWith(4);
    expect(products.removeCategory).toHaveBeenCalledWith(4);
    expect(discounts.removeTarget).toHaveBeenCalledWith('categoryIds', 4);
  });
});
