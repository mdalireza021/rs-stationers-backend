import { Test } from '@nestjs/testing';
import { DiscountRepository } from '../discount/discount.repository.js';
import { matador } from '../../../test/fixtures/catalog.fixtures.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import { ManufacturerAdminService } from './manufacturer-admin.service.js';
import { SeNameService, SeNameTakenError } from './se-name.service.js';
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
  /** Keeps every seName, as when no other item uses it. */
  const seNames = { choose: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    seNames.choose.mockImplementation((seName: string) =>
      Promise.resolve(seName),
    );
    const moduleRef = await Test.createTestingModule({
      providers: [
        ManufacturerAdminService,
        { provide: ManufacturerRepository, useValue: repository },
        { provide: ProductRepository, useValue: products },
        { provide: DiscountRepository, useValue: discounts },
        { provide: SeNameService, useValue: seNames },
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
    repository.findById.mockResolvedValue(matador);
    repository.update.mockRejectedValue(new DuplicateSeNameError('bata'));
    await expect(service.update(6, { name: 'Bata' })).rejects.toMatchObject({
      status: 409,
      response: { errors: ['Another manufacturer uses the seName bata'] },
    });
  });

  it('gives a seName made from the name a free one, keeping its own on update', async () => {
    seNames.choose.mockResolvedValue('matador-2');
    repository.create.mockResolvedValue(matador);

    await service.create({ name: 'Matador' });
    expect(seNames.choose).toHaveBeenCalledWith(
      'matador',
      { kind: 'manufacturer', id: null },
      { derived: true, current: undefined },
    );
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ seName: 'matador-2' }),
    );

    repository.findById.mockResolvedValue({ ...matador, seName: 'matador-2' });
    repository.update.mockResolvedValue(matador);
    await service.update(matador.manufacturerId, { name: 'Matador' });
    expect(seNames.choose).toHaveBeenLastCalledWith(
      'matador',
      { kind: 'manufacturer', id: matador.manufacturerId },
      { derived: true, current: 'matador-2' },
    );
  });

  it('refuses a seName given that another kind of item uses', async () => {
    seNames.choose.mockRejectedValue(new SeNameTakenError('bata', 'product'));

    await expect(
      service.create({ name: 'Bata shoes', seName: 'bata' }),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        message: 'SeName is already in use',
        errors: ['A product uses the seName bata'],
      },
    });
    expect(seNames.choose).toHaveBeenCalledWith(
      'bata',
      { kind: 'manufacturer', id: null },
      { derived: false, current: undefined },
    );
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('returns 404 for a brand that does not exist', async () => {
    repository.findById.mockResolvedValue(null);
    await expect(service.update(9, { name: 'X' })).rejects.toMatchObject({
      status: 404,
      response: { message: 'Manufacturer not found' },
    });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('deletes a brand and takes it off the products and discounts', async () => {
    repository.softDelete.mockResolvedValue(true);

    await service.delete(6);
    expect(products.removeManufacturer).toHaveBeenCalledWith(6);
    expect(discounts.removeTarget).toHaveBeenCalledWith('manufacturerIds', 6);
  });
});
