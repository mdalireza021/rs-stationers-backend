import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Mongoose } from 'mongoose';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { ManufacturerRepository } from './manufacturer.repository.js';
import {
  Manufacturer,
  ManufacturerSchema,
} from './schemas/manufacturer.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const VISIBLE = { published: true, deleted: { $ne: true } };

describe('ManufacturerRepository', () => {
  const Model = new Mongoose().model(Manufacturer.name, ManufacturerSchema);
  const model = { find: vi.fn(), findOne: vi.fn(), updateOne: vi.fn() };
  let repository: ManufacturerRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ManufacturerRepository,
        { provide: getModelToken(Manufacturer.name), useValue: model },
        { provide: IdSequenceService, useValue: { next: vi.fn() } },
      ],
    }).compile();
    repository = moduleRef.get(ManufacturerRepository);
  });

  it('lists the published brands, not deleted, in display order', async () => {
    const sort = vi
      .fn()
      .mockReturnValue(
        exec([Model.hydrate({ manufacturerId: 6, name: 'M', seName: 'm' })]),
      );
    model.find.mockReturnValue({ sort });

    await expect(repository.findPublished()).resolves.toEqual([
      expect.objectContaining({ manufacturerId: 6, description: null }),
    ]);
    expect(model.find).toHaveBeenCalledWith(VISIBLE);
    expect(sort).toHaveBeenCalledWith({
      displayOrder: 1,
      name: 1,
      manufacturerId: 1,
    });
  });

  it('finds a published brand by id', async () => {
    model.findOne.mockReturnValue(exec(null));

    await expect(repository.findPublishedById(6)).resolves.toBeNull();
    expect(model.findOne).toHaveBeenCalledWith({
      manufacturerId: 6,
      ...VISIBLE,
    });
  });

  it('soft-deletes a brand, reporting one that does not exist', async () => {
    model.updateOne.mockReturnValue(exec({ matchedCount: 0 }));

    await expect(repository.softDelete(6)).resolves.toBe(false);
    expect(model.updateOne).toHaveBeenCalledWith(
      { manufacturerId: 6, deleted: { $ne: true } },
      { $set: { deleted: true } },
    );
  });
});
