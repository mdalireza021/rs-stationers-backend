import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  notebook,
  sneaker,
  without,
} from '../../../test/fixtures/catalog.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import {
  productCombinations,
  products,
} from '../../database/schema/catalog.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { ProductSorting } from './catalog-query.js';
import {
  DuplicateSeNameError,
  ProductIntegrityError,
} from './catalog.errors.js';
import type { ProductReplacement } from './product-replacement.js';
import { ProductRepository, type ProductInput } from './product.repository.js';
import type { Product } from './schemas/product.schema.js';

const input = (product: Product): ProductInput =>
  without(product, 'productId', 'deleted', 'createdAt', 'updatedAt');

const replacementOf = (
  product: Product,
  change: Partial<ProductReplacement> = {},
): ProductReplacement => ({
  ...input(product),
  ...change,
  combinations: product.combinations.map((c) => ({
    ...c,
    stockQuantity: null,
  })),
});

const page = { pageNumber: 1, pageSize: 20 };

describe('ProductRepository', () => {
  let testDb: TestDatabase;
  let repo: ProductRepository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repo = new ProductRepository(testDb.db, new IdSequenceService(testDb.db));
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(products);
  });

  const seed = async (...items: Partial<Product>[]) => {
    const created: Product[] = [];
    for (const item of items) {
      created.push(
        await repo.create(
          input(notebook({ showOnHomepage: false, categoryIds: [], ...item })),
        ),
      );
    }
    return created;
  };

  describe('create and read', () => {
    it('stores a product with its combinations, keyed, and reads it back whole', async () => {
      const created = await repo.create(
        input(sneaker({ seName: ' Sneaker-One ' })),
      );
      expect(created.productId).toBeGreaterThan(0);
      expect(created.seName).toBe('sneaker-one');
      expect(created).not.toHaveProperty('searchVector');
      expect(created.combinations).toHaveLength(sneaker().combinations.length);
      expect(created.combinations[0].attributesKey).toBe('1:11|2:21');
      expect(created.pictures).toEqual(sneaker().pictures);
      expect(created.attributes).toEqual(sneaker().attributes);
      expect(await repo.findById(created.productId)).toEqual(created);
    });

    it('rejects a duplicate seName and an inconsistent product', async () => {
      await repo.create(input(notebook()));
      await expect(repo.create(input(notebook()))).rejects.toBeInstanceOf(
        DuplicateSeNameError,
      );
      await expect(
        repo.create(
          input(
            sneaker({
              seName: 'other',
              orderMinimumQuantity: 5,
              orderMaximumQuantity: 2,
            }),
          ),
        ),
      ).rejects.toBeInstanceOf(ProductIntegrityError);
    });

    it('hides unpublished and deleted products from the storefront, deleted ones from admin', async () => {
      const [a, b, c] = await seed(
        { seName: 'a' },
        { seName: 'b', published: false },
        { seName: 'c' },
      );
      await repo.softDelete(c.productId);
      expect(await repo.findPublished(a.productId)).not.toBeNull();
      expect(await repo.findPublished(b.productId)).toBeNull();
      expect(await repo.findPublished(c.productId)).toBeNull();
      expect(await repo.findById(b.productId)).not.toBeNull();
      expect(await repo.findById(c.productId)).toBeNull();
      expect(
        (
          await repo.findPublishedByIds([a.productId, b.productId, c.productId])
        ).map((p) => p.productId),
      ).toEqual([a.productId]);
      expect(await repo.findPublishedByIds([])).toEqual([]);
      expect(
        await repo.existingIds([a.productId, b.productId, c.productId, 999]),
      ).toEqual(new Set([a.productId, b.productId]));
      expect(await repo.softDelete(c.productId)).toBe(false);
    });

    it('finds the seName family, deleted products included', async () => {
      const [a] = await seed(
        { seName: 'pen' },
        { seName: 'pen-2' },
        { seName: 'pencil' },
      );
      await repo.softDelete(a.productId);
      const family = await repo.findSeNameFamily('pen');
      expect(family.map((f) => f.seName).sort()).toEqual(['pen', 'pen-2']);
    });
  });

  describe('catalog queries', () => {
    it('searches by words ranked by relevance, any word matching', async () => {
      await seed(
        {
          seName: 'a',
          name: 'Spiral Notebook',
          sku: 'NB1',
          tags: [],
          shortDescription: null,
        },
        {
          seName: 'b',
          name: 'Blue Pen',
          sku: 'PEN',
          tags: ['notebook'],
          shortDescription: null,
        },
        {
          seName: 'c',
          name: 'Ruler',
          sku: 'RL',
          tags: [],
          shortDescription: 'goes with a notebook',
        },
        {
          seName: 'd',
          name: 'Stapler',
          sku: 'ST',
          tags: [],
          shortDescription: null,
        },
      );
      const found = await repo.findCatalogPage(
        { text: 'notebook' },
        {},
        ProductSorting.Position,
        page,
      );
      expect(found.items.map((p) => p.seName)).toEqual(['a', 'b', 'c']);
      expect(found.totalCount).toBe(3);
      const either = await repo.findCatalogPage(
        { text: 'stapler ruler' },
        {},
        ProductSorting.NameAsc,
        page,
      );
      expect(either.items.map((p) => p.seName)).toEqual(['c', 'd']);
      expect(
        (
          await repo.findCatalogPage(
            { text: '!!!' },
            {},
            ProductSorting.Position,
            page,
          )
        ).totalCount,
      ).toBe(0);
    });

    it('filters by scope and filters and sorts with a tie-breaker', async () => {
      await seed(
        {
          seName: 'a',
          name: 'A',
          price: 100,
          categoryIds: [1],
          manufacturerIds: [5],
          showOnHomepage: true,
          specifications: [
            { name: 'Material', value: 'Canvas', displayOrder: 0 },
          ],
        },
        {
          seName: 'b',
          name: 'B',
          price: 200,
          categoryIds: [1, 2],
          manufacturerIds: [6],
          specifications: [
            { name: 'Material', value: 'Rubber', displayOrder: 0 },
            { name: 'Sole', value: 'Rubber', displayOrder: 1 },
          ],
        },
        {
          seName: 'c',
          name: 'C',
          price: 200,
          categoryIds: [3],
          manufacturerIds: [],
          published: false,
        },
      );
      const seNames = async (
        scope = {},
        filters = {},
        sorting = ProductSorting.PriceDesc,
      ) =>
        (await repo.findCatalogPage(scope, filters, sorting, page)).items.map(
          (p) => p.seName,
        );
      expect(await seNames()).toEqual(['b', 'a']);
      expect(await seNames({}, {}, ProductSorting.PriceAsc)).toEqual([
        'a',
        'b',
      ]);
      expect(await seNames({ categoryIds: [2, 3] })).toEqual(['b']);
      expect(await seNames({ categoryIds: [] })).toEqual([]);
      expect(await seNames({ manufacturerId: 5 })).toEqual(['a']);
      expect(await seNames({ showOnHomepage: true })).toEqual(['a']);
      expect(
        await seNames({}, { manufacturerIds: [5, 6], priceMin: 150 }),
      ).toEqual(['b']);
      expect(await seNames({}, { priceMax: 150 })).toEqual(['a']);
      expect(
        await seNames(
          {},
          {
            specifications: [
              { name: 'Material', values: ['Canvas', 'Rubber'] },
              { name: 'Sole', values: ['Rubber'] },
            ],
          },
        ),
      ).toEqual(['b']);
      expect(await seNames({}, {}, ProductSorting.NameDesc)).toEqual([
        'b',
        'a',
      ]);
      const paged = await repo.findCatalogPage({}, {}, ProductSorting.NameAsc, {
        pageNumber: 2,
        pageSize: 1,
      });
      expect(paged.items.map((p) => p.seName)).toEqual(['b']);
      expect(paged.totalCount).toBe(2);
    });

    it('reports what a list can be narrowed by', async () => {
      await seed(
        {
          seName: 'a',
          price: 100,
          manufacturerIds: [6, 5],
          specifications: [
            { name: 'Material', value: 'Rubber', displayOrder: 0 },
          ],
        },
        {
          seName: 'b',
          price: 250.5,
          manufacturerIds: [5],
          specifications: [
            { name: 'Material', value: 'Canvas', displayOrder: 0 },
            { name: 'Color', value: 'Red', displayOrder: 1 },
          ],
        },
        { seName: 'c', price: 9999, published: false, manufacturerIds: [9] },
      );
      expect(await repo.findFilterOptions({})).toEqual({
        priceRange: { min: 100, max: 250.5 },
        manufacturerIds: [5, 6],
        specifications: [
          { name: 'Color', values: ['Red'] },
          { name: 'Material', values: ['Canvas', 'Rubber'] },
        ],
      });
      expect(await repo.findFilterOptions({ categoryIds: [77] })).toEqual({
        priceRange: null,
        manufacturerIds: [],
        specifications: [],
      });
    });
  });

  describe('admin', () => {
    it('lists newest first with filters, and exports with combination stock', async () => {
      const [a] = await seed(
        { seName: 'alpha', name: 'Alpha 100%', sku: 'AA' },
        {
          seName: 'beta',
          categoryIds: [4],
          manufacturerIds: [8],
          published: false,
        },
      );
      const s = await repo.create(input(sneaker()));
      const list = async (q = {}) =>
        (await repo.findAdminPage(q, page)).items.map((p) => p.seName);
      expect((await list())[0]).toBe(s.seName);
      expect(await list({ text: '100%' })).toEqual(['alpha']);
      expect(await list({ text: 'BET' })).toEqual(['beta']);
      expect(await list({ text: 'aa' })).toEqual(['alpha']);
      expect(await list({ categoryId: 4 })).toEqual(['beta']);
      expect(await list({ manufacturerId: 8 })).toEqual(['beta']);
      expect(await list({ published: true })).toEqual([s.seName, 'alpha']);
      const rows = await repo.findAdminExport({}, 2);
      expect(rows).toHaveLength(2);
      expect(rows[0].combinations?.map((c) => c.stockQuantity)).toEqual(
        sneaker().combinations.map((c) => c.stockQuantity),
      );
      expect(rows[1]).toMatchObject({
        productId: expect.any(Number) as unknown,
        combinations: [],
      });
      expect(rows[1]).not.toHaveProperty('fullDescription');
      expect(a.productId).toBeTruthy();
    });
  });

  describe('replace', () => {
    it('rewrites the product, keeping stored stock, published and combination stock when null', async () => {
      const created = await repo.create(input(sneaker()));
      await repo.reserveStock(created.productId, '1:11|2:21', 2);
      const replaced = await repo.replace(
        created.productId,
        replacementOf(created, {
          name: 'Renamed',
          price: 999,
          published: null,
          stockQuantity: null,
        }),
      );
      expect(replaced).toMatchObject({
        name: 'Renamed',
        price: 999,
        published: true,
      });
      const m = replaced?.combinations.find(
        (c) => c.attributesKey === '1:11|2:21',
      );
      expect(m?.stockQuantity).toBe(
        created.combinations.find((c) => c.attributesKey === '1:11|2:21')!
          .stockQuantity - 2,
      );
    });

    it('sets given stock, adds new combinations and drops removed ones', async () => {
      const created = await repo.create(input(sneaker()));
      const [first, second] = created.combinations;
      const replaced = await repo.replace(created.productId, {
        ...replacementOf(created, { published: false, stockQuantity: 3 }),
        combinations: [
          { ...first, stockQuantity: 42 },
          { ...second, stockQuantity: null },
        ],
      });
      expect(replaced).toMatchObject({ published: false, stockQuantity: 3 });
      expect(
        replaced?.combinations.map((c) => [c.attributesKey, c.stockQuantity]),
      ).toEqual([
        [first.attributesKey, 42],
        [second.attributesKey, second.stockQuantity],
      ]);
      const rows = await testDb.db.select().from(productCombinations);
      expect(rows).toHaveLength(2);
    });

    it('reports a missing product, a duplicate seName and an inconsistent product, changing nothing', async () => {
      const [a, b] = await seed({ seName: 'a' }, { seName: 'b' });
      expect(await repo.replace(999, replacementOf(a))).toBeNull();
      await expect(
        repo.replace(a.productId, replacementOf(a, { seName: b.seName })),
      ).rejects.toBeInstanceOf(DuplicateSeNameError);
      await expect(
        repo.replace(
          a.productId,
          replacementOf(a, { orderMinimumQuantity: 500 }),
        ),
      ).rejects.toBeInstanceOf(ProductIntegrityError);
      expect((await repo.findById(a.productId))?.seName).toBe('a');
    });

    it('never writes back stock an order took while the edit ran', async () => {
      const created = await repo.create(input(sneaker()));
      const key = '1:11|2:21';
      const before = created.combinations.find(
        (c) => c.attributesKey === key,
      )!.stockQuantity;
      await Promise.all([
        repo.replace(
          created.productId,
          replacementOf(created, { name: 'Edited' }),
        ),
        repo.reserveStock(created.productId, key, 1),
        repo.reserveStock(created.productId, key, 1),
      ]);
      const after = await repo.findById(created.productId);
      expect(after?.name).toBe('Edited');
      expect(
        after?.combinations.find((c) => c.attributesKey === key)?.stockQuantity,
      ).toBe(before - 2);
    });
  });

  describe('stock', () => {
    it('sets stock of a product or a combination', async () => {
      const [plain] = await seed({ seName: 'p', stockQuantity: 1 });
      const s = await repo.create(input(sneaker()));
      expect(
        (await repo.setStock(plain.productId, null, 9))?.stockQuantity,
      ).toBe(9);
      const updated = await repo.setStock(s.productId, '1:12|2:22', 77);
      expect(
        updated?.combinations.find((c) => c.attributesKey === '1:12|2:22')
          ?.stockQuantity,
      ).toBe(77);
      expect(await repo.setStock(s.productId, '99:99', 1)).toBeNull();
      expect(await repo.setStock(999, null, 1)).toBeNull();
      expect(await repo.setStock(999, '1:1', 1)).toBeNull();
    });

    it('reserves only what is there, never below zero under a race, and releases it back', async () => {
      const [plain] = await seed({ seName: 'p', stockQuantity: 5 });
      const s = await repo.create(input(sneaker()));
      const results = await Promise.all(
        Array.from({ length: 9 }, () =>
          repo.reserveStock(plain.productId, null, 1),
        ),
      );
      expect(results.filter(Boolean)).toHaveLength(5);
      expect((await repo.findById(plain.productId))?.stockQuantity).toBe(0);
      expect(await repo.reserveStock(plain.productId, null, 1)).toBe(false);

      expect(await repo.reserveStock(s.productId, '1:13|2:22', 1)).toBe(false); // stock 0
      expect(await repo.reserveStock(s.productId, '1:11|2:21', 6)).toBe(false); // stock 5
      expect(await repo.reserveStock(s.productId, '1:11|2:21', 5)).toBe(true);
      expect(await repo.reserveStock(s.productId, 'nope', 1)).toBe(false);
      await repo.releaseStock(s.productId, '1:11|2:21', 5);
      await repo.releaseStock(plain.productId, null, 2);
      await repo.releaseStock(s.productId, 'gone', 2);
      expect(
        (await repo.findById(s.productId))?.combinations[0].stockQuantity,
      ).toBe(5);
      expect((await repo.findById(plain.productId))?.stockQuantity).toBe(2);
    });

    it('does not reserve from a hidden product but still takes stock back', async () => {
      const [hidden] = await seed({
        seName: 'h',
        stockQuantity: 5,
        published: false,
      });
      expect(await repo.reserveStock(hidden.productId, null, 1)).toBe(false);
      await repo.releaseStock(hidden.productId, null, 1);
      expect((await repo.findById(hidden.productId))?.stockQuantity).toBe(6);
    });
  });

  describe('publishing and taxonomy', () => {
    it('publishes or hides, and takes a deleted category or brand off products', async () => {
      const [a, b] = await seed(
        { seName: 'a', categoryIds: [1, 2], manufacturerIds: [5, 6] },
        { seName: 'b', categoryIds: [3], manufacturerIds: [6] },
      );
      expect((await repo.setPublished(a.productId, false))?.published).toBe(
        false,
      );
      expect(await repo.setPublished(999, false)).toBeNull();
      await repo.removeCategory(2);
      await repo.removeManufacturer(6);
      expect(await repo.findById(a.productId)).toMatchObject({
        categoryIds: [1],
        manufacturerIds: [5],
      });
      expect(await repo.findById(b.productId)).toMatchObject({
        categoryIds: [3],
        manufacturerIds: [],
      });
    });
  });
});
