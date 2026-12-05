import { Test } from '@nestjs/testing';
import { CategoryRepository } from './category.repository.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { ProductRepository } from './product.repository.js';
import { firstFreeSeName, seNameFamily } from './se-name.js';
import { SeNameService, SeNameTakenError } from './se-name.service.js';

describe('seNameFamily', () => {
  it('matches the seName and its numbered variants, nothing else', () => {
    const family = seNameFamily('a5.notebook');
    expect(
      ['a5.notebook', 'a5.notebook-2', 'a5.notebook-12'].map((s) =>
        family.test(s),
      ),
    ).toEqual([true, true, true]);
    expect(
      [
        'a5xnotebook',
        'a5.notebook-',
        'a5.notebook-x',
        'a5.notebook-2-3',
        'big-a5.notebook',
      ].map((s) => family.test(s)),
    ).toEqual([false, false, false, false, false]);
  });
});

describe('firstFreeSeName', () => {
  it('numbers a seName in use from 2', () => {
    expect(firstFreeSeName('notebooks', new Set())).toBe('notebooks');
    expect(firstFreeSeName('notebooks', new Set(['notebooks']))).toBe(
      'notebooks-2',
    );
    expect(
      firstFreeSeName('notebooks', new Set(['notebooks', 'notebooks-2'])),
    ).toBe('notebooks-3');
  });

  it('keeps the current seName when it is one of the family and free', () => {
    expect(firstFreeSeName('notebooks', new Set(), 'notebooks-2')).toBe(
      'notebooks-2',
    );
    expect(
      firstFreeSeName('notebooks', new Set(['notebooks-2']), 'notebooks-2'),
    ).toBe('notebooks');
    // A renamed item gets a seName from its new name.
    expect(firstFreeSeName('exercise-books', new Set(), 'notebooks')).toBe(
      'exercise-books',
    );
  });
});

describe('SeNameService', () => {
  let service: SeNameService;
  const products = { findSeNameFamily: vi.fn() };
  const categories = { findSeNameFamily: vi.fn() };
  const manufacturers = { findSeNameFamily: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    products.findSeNameFamily.mockResolvedValue([]);
    categories.findSeNameFamily.mockResolvedValue([
      { id: 4, seName: 'notebooks' },
    ]);
    manufacturers.findSeNameFamily.mockResolvedValue([]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        SeNameService,
        { provide: ProductRepository, useValue: products },
        { provide: CategoryRepository, useValue: categories },
        { provide: ManufacturerRepository, useValue: manufacturers },
      ],
    }).compile();
    service = moduleRef.get(SeNameService);
  });

  it('numbers a seName made from the name when any kind of item uses it', async () => {
    products.findSeNameFamily.mockResolvedValue([
      { id: 1009, seName: 'notebooks-2' },
    ]);

    await expect(
      service.choose(
        'notebooks',
        { kind: 'product', id: null },
        { derived: true },
      ),
    ).resolves.toBe('notebooks-3');
    for (const repository of [products, categories, manufacturers]) {
      expect(repository.findSeNameFamily).toHaveBeenCalledWith('notebooks');
    }
  });

  it("does not count the item's own seName", async () => {
    await expect(
      service.choose(
        'notebooks',
        { kind: 'category', id: 4 },
        { derived: true, current: 'notebooks' },
      ),
    ).resolves.toBe('notebooks');
    // A product with the same id is another item.
    await expect(
      service.choose(
        'notebooks',
        { kind: 'product', id: 4 },
        { derived: true },
      ),
    ).resolves.toBe('notebooks-2');
  });

  it('refuses a seName the administrator chose when another item uses it', async () => {
    const chosen = service.choose(
      'notebooks',
      { kind: 'product', id: 1002 },
      { derived: false },
    );
    await expect(chosen).rejects.toBeInstanceOf(SeNameTakenError);
    await expect(chosen).rejects.toMatchObject({
      seName: 'notebooks',
      usedBy: 'category',
    });

    // Only the exact seName counts.
    await expect(
      service.choose(
        'notebooks-9',
        { kind: 'product', id: 1002 },
        { derived: false },
      ),
    ).resolves.toBe('notebooks-9');
  });
});
