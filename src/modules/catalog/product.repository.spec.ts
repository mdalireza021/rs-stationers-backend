import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Mongoose } from 'mongoose';
import { ProductRepository } from './product.repository.js';
import { Product, ProductSchema } from './schemas/product.schema.js';

describe('ProductRepository', () => {
  const Model = new Mongoose().model(Product.name, ProductSchema);
  const products = { findOne: vi.fn() };
  let repository: ProductRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ProductRepository,
        { provide: getModelToken(Product.name), useValue: products },
      ],
    }).compile();
    repository = moduleRef.get(ProductRepository);
  });

  it('fills in defaults a stored product lacks, e.g. one added by hand', async () => {
    // Exactly what MongoDB returns for a minimal hand-written document.
    const stored = { productId: 9, seName: 'raw', name: 'Raw', price: 10 };
    products.findOne.mockReturnValue({
      exec: () => Promise.resolve(Model.hydrate(stored)),
    });

    const product = await repository.findPublished(9);

    expect(products.findOne).toHaveBeenCalledWith({
      productId: 9,
      published: true,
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
    });
  });

  it('returns null when there is no published product', async () => {
    products.findOne.mockReturnValue({ exec: () => Promise.resolve(null) });

    await expect(repository.findPublished(9)).resolves.toBeNull();
  });
});
