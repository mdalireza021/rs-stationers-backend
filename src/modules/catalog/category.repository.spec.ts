import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Mongoose, mongo } from 'mongoose';
import {
  categories,
  without,
} from '../../../test/fixtures/catalog.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import { CategoryRepository } from './category.repository.js';
import { Category, CategorySchema } from './schemas/category.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const NOT_DELETED = { deleted: { $ne: true } };

describe('CategoryRepository', () => {
  const Model = new Mongoose().model(Category.name, CategorySchema);
  const model = {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateMany: vi.fn(),
  };
  const ids = { next: vi.fn() };
  let repository: CategoryRepository;
  const notebooks = without(categories()[2], 'categoryId', 'deleted');

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CategoryRepository,
        { provide: getModelToken(Category.name), useValue: model },
        { provide: IdSequenceService, useValue: ids },
      ],
    }).compile();
    repository = moduleRef.get(CategoryRepository);
  });

  it('loads every category not deleted, in display order, with defaults', async () => {
    const sort = vi
      .fn()
      .mockReturnValue(
        exec([Model.hydrate({ categoryId: 9, name: 'Raw', seName: 'raw' })]),
      );
    model.find.mockReturnValue({ sort });

    await expect(repository.findAll()).resolves.toEqual([
      expect.objectContaining({
        categoryId: 9,
        parentCategoryId: null,
        published: true,
        includeInTopMenu: true,
      }),
    ]);
    expect(model.find).toHaveBeenCalledWith(NOT_DELETED);
    expect(sort).toHaveBeenCalledWith({
      displayOrder: 1,
      name: 1,
      categoryId: 1,
    });
  });

  it('creates a category under the next category id', async () => {
    ids.next.mockResolvedValue(8);
    model.create.mockResolvedValue(
      Model.hydrate({ ...notebooks, categoryId: 8 }),
    );

    await expect(repository.create(notebooks)).resolves.toMatchObject({
      categoryId: 8,
      name: 'Notebooks',
    });
    expect(ids.next).toHaveBeenCalledWith('categoryId');
  });

  it('reports a seName another category uses', async () => {
    model.findOneAndUpdate.mockReturnValue({
      exec: () =>
        Promise.reject(
          new mongo.MongoServerError({
            message: 'E11000',
            code: 11000,
            keyPattern: { seName: 1 },
          }),
        ),
    });

    await expect(repository.update(4, notebooks)).rejects.toEqual(
      new DuplicateSeNameError('notebooks'),
    );
  });

  describe('softDelete', () => {
    it('moves the subcategories up to the parent of the deleted category', async () => {
      model.findOneAndUpdate.mockReturnValue({
        lean: () => exec({ categoryId: 6, parentCategoryId: 1 }),
      });
      model.updateMany.mockReturnValue(exec({}));

      await expect(repository.softDelete(6)).resolves.toBe(true);
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        { categoryId: 6, ...NOT_DELETED },
        { $set: { deleted: true } },
      );
      expect(model.updateMany).toHaveBeenCalledWith(
        { parentCategoryId: 6, ...NOT_DELETED },
        { $set: { parentCategoryId: 1 } },
      );
    });

    it('reports a category that does not exist', async () => {
      model.findOneAndUpdate.mockReturnValue({ lean: () => exec(null) });

      await expect(repository.softDelete(6)).resolves.toBe(false);
      expect(model.updateMany).not.toHaveBeenCalled();
    });
  });
});
