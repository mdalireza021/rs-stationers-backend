import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Mongoose, mongo } from 'mongoose';
import {
  notebook,
  sneaker,
  without,
} from '../../../test/fixtures/catalog.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { catalogFilter, ProductSorting } from './catalog-query.js';
import { DuplicateSeNameError, ProductChangedError } from './catalog.errors.js';
import type { ProductReplacement } from './product-replacement.js';
import {
  MAX_REPLACE_ATTEMPTS,
  ProductRepository,
} from './product.repository.js';
import { Product, ProductSchema } from './schemas/product.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const duplicateSeName = () =>
  new mongo.MongoServerError({
    message: 'E11000 duplicate key',
    code: 11000,
    keyPattern: { seName: 1 },
  });
const NOT_DELETED = { deleted: { $ne: true } };

describe('ProductRepository', () => {
  const Model = new Mongoose().model(Product.name, ProductSchema);
  const products = {
    findOne: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    updateMany: vi.fn(),
  };
  const ids = { next: vi.fn() };
  let repository: ProductRepository;

  /** A stored product as Mongoose returns it, whose save() is recorded. */
  const stored = (product: Product) => {
    const document = Model.hydrate(structuredClone(product));
    const save = vi.spyOn(document, 'save').mockResolvedValue(document);
    return { document, save };
  };
  /** find().sort().skip().limit().exec(), recording each step. */
  const findChain = (items: unknown[]) => {
    const chain = {
      sort: vi.fn(),
      skip: vi.fn(),
      limit: vi.fn(),
      exec: () => Promise.resolve(items),
    };
    chain.sort.mockReturnValue(chain);
    chain.skip.mockReturnValue(chain);
    chain.limit.mockReturnValue(chain);
    return chain;
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ProductRepository,
        { provide: getModelToken(Product.name), useValue: products },
        { provide: IdSequenceService, useValue: ids },
      ],
    }).compile();
    repository = moduleRef.get(ProductRepository);
  });

  it('fills in defaults a stored product lacks, e.g. one added by hand', async () => {
    // Exactly what MongoDB returns for a minimal hand-written document.
    const raw = { productId: 9, seName: 'raw', name: 'Raw', price: 10 };
    products.findOne.mockReturnValue(exec(Model.hydrate(raw)));

    const product = await repository.findPublished(9);

    expect(products.findOne).toHaveBeenCalledWith({
      productId: 9,
      published: true,
      ...NOT_DELETED,
    });
    expect(product).toMatchObject({
      productId: 9,
      oldPrice: null,
      sku: null,
      stockQuantity: 0,
      orderMinimumQuantity: 1,
      pictures: [],
      attributes: [],
      combinations: [],
      tags: [],
      manufacturerIds: [],
      categoryIds: [],
      deleted: false,
      showOnHomepage: false,
      markAsNew: false,
      displayOrder: 0,
    });
  });

  it('returns null when there is no published product', async () => {
    products.findOne.mockReturnValue(exec(null));

    await expect(repository.findPublished(9)).resolves.toBeNull();
  });

  it('loads several published products at once, with defaults filled in', async () => {
    const raw = { productId: 9, seName: 'raw', name: 'Raw', price: 10 };
    products.find.mockReturnValue(exec([Model.hydrate(raw)]));

    const found = await repository.findPublishedByIds([9, 12, 9]);

    expect(products.find).toHaveBeenCalledWith({
      productId: { $in: [9, 12] },
      published: true,
      ...NOT_DELETED,
    });
    expect(found).toEqual([
      expect.objectContaining({ productId: 9, combinations: [] }),
    ]);
  });

  it('does not query for no ids', async () => {
    await expect(repository.findPublishedByIds([])).resolves.toEqual([]);
    expect(products.find).not.toHaveBeenCalled();
  });

  it('says which products exist, published or not', async () => {
    const lean = { lean: () => exec([{ productId: 1001 }]) };
    products.find.mockReturnValue(lean);

    await expect(repository.existingIds([1001, 404])).resolves.toEqual(
      new Set([1001]),
    );
    expect(products.find).toHaveBeenCalledWith(
      { productId: { $in: [1001, 404] }, ...NOT_DELETED },
      { productId: 1, _id: 0 },
    );
    await expect(repository.existingIds([])).resolves.toEqual(new Set());
    expect(products.find).toHaveBeenCalledTimes(1);
  });

  it('reads one page of a catalog list and counts the whole list', async () => {
    const chain = findChain([Model.hydrate(notebook())]);
    products.find.mockReturnValue(chain);
    products.countDocuments.mockReturnValue(exec(41));
    const scope = { categoryIds: [1, 4] };
    const filters = { priceMax: 500 };

    const page = await repository.findCatalogPage(
      scope,
      filters,
      ProductSorting.PriceAsc,
      { pageNumber: 3, pageSize: 20 },
    );

    const filter = catalogFilter(scope, filters);
    expect(products.find).toHaveBeenCalledWith(filter);
    expect(products.countDocuments).toHaveBeenCalledWith(filter);
    expect(chain.sort).toHaveBeenCalledWith({ price: 1, productId: 1 });
    expect(chain.skip).toHaveBeenCalledWith(40);
    expect(chain.limit).toHaveBeenCalledWith(20);
    expect(page).toEqual({
      items: [expect.objectContaining({ productId: 1002 })],
      totalCount: 41,
    });
  });

  it('sorts a search by relevance', async () => {
    const chain = findChain([]);
    products.find.mockReturnValue(chain);
    products.countDocuments.mockReturnValue(exec(0));

    await repository.findCatalogPage(
      { text: 'note' },
      {},
      ProductSorting.Position,
      { pageNumber: 1, pageSize: 20 },
    );
    expect(chain.sort).toHaveBeenCalledWith({
      score: { $meta: 'textScore' },
      displayOrder: 1,
      productId: 1,
    });
  });

  describe('findFilterOptions', () => {
    it('collects the price range, brands and specification values of the scope', async () => {
      products.aggregate.mockReturnValue(
        exec([
          {
            price: [{ min: 15, max: 1450 }],
            manufacturers: [{ _id: 5 }, { _id: 6 }],
            specifications: [
              { _id: 'Material', values: ['Rubber', 'Canvas'] },
              { _id: 'Sole', values: ['Rubber'] },
            ],
          },
        ]),
      );

      await expect(
        repository.findFilterOptions({ categoryIds: [1] }),
      ).resolves.toEqual({
        priceRange: { min: 15, max: 1450 },
        manufacturerIds: [5, 6],
        specifications: [
          { name: 'Material', values: ['Canvas', 'Rubber'] },
          { name: 'Sole', values: ['Rubber'] },
        ],
      });
      const [pipeline] = products.aggregate.mock.calls[0] as [
        Record<string, unknown>[],
      ];
      expect(pipeline[0]).toEqual({
        $match: catalogFilter({ categoryIds: [1] }),
      });
    });

    it('has no price range for an empty list', async () => {
      products.aggregate.mockReturnValue(
        exec([{ price: [], manufacturers: [], specifications: [] }]),
      );

      await expect(repository.findFilterOptions({})).resolves.toEqual({
        priceRange: null,
        manufacturerIds: [],
        specifications: [],
      });
    });
  });

  it('lists products for the admin, newest first, matching text literally', async () => {
    const chain = findChain([]);
    products.find.mockReturnValue(chain);
    products.countDocuments.mockReturnValue(exec(0));

    await repository.findAdminPage(
      {
        text: 'A5 (ruled)',
        categoryId: 4,
        manufacturerId: 6,
        published: false,
      },
      { pageNumber: 2, pageSize: 10 },
    );

    const contains = { $regex: 'A5 \\(ruled\\)', $options: 'i' };
    expect(products.find).toHaveBeenCalledWith({
      ...NOT_DELETED,
      $or: [{ name: contains }, { sku: contains }, { seName: contains }],
      categoryIds: 4,
      manufacturerIds: 6,
      published: false,
    });
    expect(chain.sort).toHaveBeenCalledWith({ productId: -1 });
    expect(chain.skip).toHaveBeenCalledWith(10);
  });

  describe('create', () => {
    const input = without(notebook(), 'productId');

    it('saves the product under the next product id', async () => {
      ids.next.mockResolvedValue(1004);
      products.create.mockResolvedValue(
        Model.hydrate({ ...input, productId: 1004 }),
      );

      await expect(repository.create(input)).resolves.toMatchObject({
        productId: 1004,
        name: 'A5 Spiral Notebook',
      });
      expect(ids.next).toHaveBeenCalledWith('productId');
      expect(products.create).toHaveBeenCalledWith({
        ...input,
        productId: 1004,
      });
    });

    it('reports a seName another product uses', async () => {
      ids.next.mockResolvedValue(1004);
      products.create.mockRejectedValue(duplicateSeName());

      await expect(repository.create(input)).rejects.toEqual(
        new DuplicateSeNameError('a5-spiral-notebook'),
      );
    });
  });

  describe('replace', () => {
    const readAt = new Date('2026-12-05T10:00:00Z');
    /** The notebook as stored, read at `readAt`. */
    const read = (change: Partial<Product> = {}) =>
      Model.hydrate({ ...notebook(change), updatedAt: readAt });
    /** An edit of the notebook that leaves published and stock out. */
    const edit = (change: Partial<ProductReplacement> = {}) => ({
      ...without(notebook({ name: 'Notebook', price: 99 }), 'productId'),
      published: null,
      stockQuantity: null,
      combinations: [],
      ...change,
    });
    const savedAs = (fields: object) =>
      exec(Model.hydrate({ ...notebook(), ...fields }));

    it('saves the edit only if the product is still as it was read, keeping its stock', async () => {
      products.findOne.mockReturnValue(
        exec(read({ stockQuantity: 37, published: false })),
      );
      products.findOneAndUpdate.mockReturnValue(
        savedAs({ name: 'Notebook', price: 99, stockQuantity: 37 }),
      );

      await expect(repository.replace(1002, edit())).resolves.toMatchObject({
        productId: 1002,
        name: 'Notebook',
        stockQuantity: 37,
      });
      expect(products.findOne).toHaveBeenCalledWith({
        productId: 1002,
        ...NOT_DELETED,
      });
      const [filter, update] = products.findOneAndUpdate.mock.calls[0] as [
        Record<string, unknown>,
        { $set: Record<string, unknown> },
      ];
      expect(filter).toEqual({
        productId: 1002,
        ...NOT_DELETED,
        updatedAt: readAt,
      });
      expect(update.$set).toMatchObject({
        name: 'Notebook',
        price: 99,
        published: false,
        stockQuantity: 37,
      });
      // Only what an administrator sets.
      expect(Object.keys(update.$set)).not.toContain('productId');
      expect(Object.keys(update.$set)).not.toContain('updatedAt');
    });

    it('keys combinations and checks the product as on create', async () => {
      products.findOne.mockReturnValue(exec(Model.hydrate(sneaker())));
      products.findOneAndUpdate.mockReturnValue(savedAs({}));
      const product = without(sneaker(), 'productId');

      await repository.replace(1001, {
        ...product,
        published: null,
        stockQuantity: null,
        combinations: product.combinations.map((c) => ({
          ...c,
          attributesKey: '',
          stockQuantity: null,
        })),
      });

      const update = products.findOneAndUpdate.mock.calls[0][1] as {
        $set: {
          combinations: { attributesKey: string; stockQuantity: number }[];
        };
      };
      expect(update.$set.combinations[0]).toMatchObject({
        attributesKey: '1:11|2:21',
        stockQuantity: 5,
      });

      products.findOne.mockReturnValue(exec(Model.hydrate(sneaker())));
      await expect(
        repository.replace(1001, {
          ...edit(),
          attributes: [],
          combinations: [
            {
              attributes: [{ attributeId: 1, valueId: 11 }],
              attributesKey: '',
              sku: null,
              stockQuantity: null,
              overriddenPrice: null,
              overriddenOldPrice: null,
              pictureId: null,
            },
          ],
        }),
      ).rejects.toThrow(/attributes/);
    });

    it('reads the product again when it changed meanwhile, then gives up', async () => {
      products.findOne
        .mockReturnValueOnce(exec(read({ stockQuantity: 37 })))
        .mockReturnValueOnce(exec(read({ stockQuantity: 35 })));
      products.findOneAndUpdate
        .mockReturnValueOnce(exec(null))
        .mockReturnValueOnce(savedAs({ stockQuantity: 35 }));

      await expect(repository.replace(1002, edit())).resolves.toMatchObject({
        stockQuantity: 35,
      });
      const update = products.findOneAndUpdate.mock.calls[1][1] as {
        $set: { stockQuantity: number };
      };
      expect(update.$set.stockQuantity).toBe(35);

      products.findOne.mockReturnValue(exec(read()));
      products.findOneAndUpdate.mockReturnValue(exec(null));
      await expect(repository.replace(1002, edit())).rejects.toEqual(
        new ProductChangedError(1002),
      );
      expect(products.findOneAndUpdate).toHaveBeenCalledTimes(
        2 + MAX_REPLACE_ATTEMPTS,
      );
    });

    it('returns null for a missing product and reports a seName in use', async () => {
      products.findOne.mockReturnValue(exec(null));
      await expect(repository.replace(1002, edit())).resolves.toBeNull();

      products.findOne.mockReturnValue(exec(read()));
      products.findOneAndUpdate.mockReturnValue({
        exec: () => Promise.reject(duplicateSeName()),
      });
      await expect(repository.replace(1002, edit())).rejects.toEqual(
        new DuplicateSeNameError('a5-spiral-notebook'),
      );
    });
  });

  describe('setStock', () => {
    it('sets the stock of a product without combinations', async () => {
      const { document, save } = stored(notebook());
      products.findOne.mockReturnValue(exec(document));

      await expect(repository.setStock(1002, null, 7)).resolves.toMatchObject({
        stockQuantity: 7,
      });
      expect(save).toHaveBeenCalledOnce();
    });

    it('sets the stock of the combination with these values', async () => {
      const { document, save } = stored(sneaker());
      products.findOne.mockReturnValue(exec(document));

      const product = await repository.setStock(1001, '1:12|2:21', 9);
      expect(
        product?.combinations.find((c) => c.sku === 'SNK-12-21')?.stockQuantity,
      ).toBe(9);
      expect(save).toHaveBeenCalledOnce();
    });

    it('finds nothing for an unknown product or combination', async () => {
      const { document, save } = stored(sneaker());
      products.findOne.mockReturnValue(exec(document));
      await expect(repository.setStock(1001, '1:99', 9)).resolves.toBeNull();
      expect(save).not.toHaveBeenCalled();

      products.findOne.mockReturnValue(exec(null));
      await expect(repository.setStock(1001, null, 9)).resolves.toBeNull();
    });
  });

  it('publishes or hides a product', async () => {
    products.findOneAndUpdate.mockReturnValue(
      exec(Model.hydrate(notebook({ published: false }))),
    );

    await expect(repository.setPublished(1002, false)).resolves.toMatchObject({
      published: false,
    });
    expect(products.findOneAndUpdate).toHaveBeenCalledWith(
      { productId: 1002, ...NOT_DELETED },
      { $set: { published: false } },
      { returnDocument: 'after' },
    );
  });

  it('soft-deletes a product, reporting one that does not exist', async () => {
    products.updateOne.mockReturnValue(exec({ matchedCount: 1 }));
    await expect(repository.softDelete(1002)).resolves.toBe(true);
    expect(products.updateOne).toHaveBeenCalledWith(
      { productId: 1002, ...NOT_DELETED },
      { $set: { deleted: true } },
    );

    products.updateOne.mockReturnValue(exec({ matchedCount: 0 }));
    await expect(repository.softDelete(1002)).resolves.toBe(false);
  });

  it('takes a deleted category or brand off every product', async () => {
    products.updateMany.mockReturnValue(exec({}));

    await repository.removeCategory(4);
    await repository.removeManufacturer(6);
    expect(products.updateMany.mock.calls).toEqual([
      [{ categoryIds: 4 }, { $pull: { categoryIds: 4 } }],
      [{ manufacturerIds: 6 }, { $pull: { manufacturerIds: 6 } }],
    ]);
  });

  describe('reserveStock', () => {
    const session = { id: 'session' } as never;

    it("takes from the product's own stock only while there is enough", async () => {
      products.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));

      await expect(
        repository.reserveStock(1002, null, 3, session),
      ).resolves.toBe(true);
      expect(products.updateOne).toHaveBeenCalledWith(
        {
          productId: 1002,
          published: true,
          ...NOT_DELETED,
          stockQuantity: { $gte: 3 },
        },
        { $inc: { stockQuantity: -3 } },
        { session },
      );

      products.updateOne.mockReturnValue(exec({ modifiedCount: 0 }));
      await expect(repository.reserveStock(1002, null, 300)).resolves.toBe(
        false,
      );
    });

    it("takes from the combination's stock, found by its key", async () => {
      products.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));

      await repository.reserveStock(1001, '1:11|2:21', 2, session);
      expect(products.updateOne).toHaveBeenCalledWith(
        {
          productId: 1001,
          published: true,
          ...NOT_DELETED,
          combinations: {
            $elemMatch: {
              attributesKey: '1:11|2:21',
              stockQuantity: { $gte: 2 },
            },
          },
        },
        { $inc: { 'combinations.$.stockQuantity': -2 } },
        { session },
      );
    });
  });

  it('puts stock back where it was taken from', async () => {
    products.updateOne.mockReturnValue(exec({ modifiedCount: 1 }));

    await repository.releaseStock(1002, null, 3);
    await repository.releaseStock(1001, '1:11|2:21', 2);
    expect(products.updateOne.mock.calls).toEqual([
      [
        { productId: 1002 },
        { $inc: { stockQuantity: 3 } },
        { session: undefined },
      ],
      [
        { productId: 1001, 'combinations.attributesKey': '1:11|2:21' },
        { $inc: { 'combinations.$.stockQuantity': 2 } },
        { session: undefined },
      ],
    ]);
  });
});
