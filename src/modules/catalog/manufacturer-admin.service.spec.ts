import { Test } from '@nestjs/testing';
import { DiscountRepository } from '../discount/discount.repository.js';
import { matador } from '../../../test/fixtures/catalog.fixtures.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import { ManufacturerAdminService } from './manufacturer-admin.service.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import { ProductRepository } from './product.repository.js';

describe('ManufacturerAdminService', () => {
  let service: ManufacturerAdminService;
  const repository = {
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
  };
  const products = { removeManufacturer: vi.fn() };
  const discounts = { removeTarget: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ManufacturerAdminService,
        { provide: ManufacturerRepository, useValue: repository },
        { provide: ProductRepository, useValue: products },
        { provide: DiscountRepository, useValue: discounts },
      ],
    }).compile();
    service = moduleRef.get(ManufacturerAdminService);
  });

  it('creates a brand with defaults, making the seName from the name', async () => {
    repository.create.mockResolvedValue(matador);

    await service.create({ name: 'Matador ' });
    expect(repository.create).toHaveBeenCalledWith({
      name: 'Matador',
      seName: 'matador',
      description: null,
      pictureUrl: null,
      published: true,
      displayOrder: 0,
    });
  });

  it('refuses an empty seName and a seName in use', async () => {
    await expect(service.create({ name: '—' })).rejects.toMatchObject({
      status: 400,
      response: { errors: ['seName must contain a letter or a digit'] },
    });
    repository.update.mockRejectedValue(new DuplicateSeNameError('bata'));
    await expect(service.update(6, { name: 'Bata' })).rejects.toMatchObject({
      status: 409,
    });
  });

  it('returns 404 for a brand that does not exist', async () => {
    repository.update.mockResolvedValue(null);
    await expect(service.update(9, { name: 'X' })).rejects.toMatchObject({
      status: 404,
      response: { message: 'Manufacturer not found' },
    });
  });

  it('deletes a brand and takes it off the products and discounts', async () => {
    repository.softDelete.mockResolvedValue(true);

    await service.delete(6);
    expect(products.removeManufacturer).toHaveBeenCalledWith(6);
    expect(discounts.removeTarget).toHaveBeenCalledWith('manufacturerIds', 6);
  });
});
