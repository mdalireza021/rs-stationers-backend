import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { mongo } from 'mongoose';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { ShippingRate } from './schemas/shipping-rate.schema.js';
import {
  DuplicateShippingRateError,
  ShippingRateRepository,
} from './shipping-rate.repository.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({ lean: () => exec(value) });

describe('ShippingRateRepository', () => {
  const model = { find: vi.fn(), create: vi.fn(), bulkWrite: vi.fn() };
  const ids = { next: vi.fn(), reserve: vi.fn() };
  let repository: ShippingRateRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ShippingRateRepository,
        { provide: getModelToken(ShippingRate.name), useValue: model },
        { provide: IdSequenceService, useValue: ids },
      ],
    }).compile();
    repository = moduleRef.get(ShippingRateRepository);
  });

  it("finds the city's, the district's and the default rates of the methods", async () => {
    model.find.mockReturnValue(lean([]));

    await repository.findForAddress([1, 2], 14, 6);
    expect(model.find).toHaveBeenCalledWith({
      shippingMethodId: { $in: [1, 2] },
      $or: [
        { districtId: 14, cityId: 6 },
        { districtId: 14, cityId: null },
        { districtId: null, cityId: null },
      ],
    });

    await repository.findForAddress([1], 10, null);
    expect(model.find).toHaveBeenLastCalledWith({
      shippingMethodId: { $in: [1] },
      $or: [
        { districtId: 10, cityId: null },
        { districtId: null, cityId: null },
      ],
    });
  });

  it('asks nothing when there are no methods', async () => {
    await expect(repository.findForAddress([], 14, 6)).resolves.toEqual([]);
    expect(model.find).not.toHaveBeenCalled();
  });

  it('turns a duplicate place into DuplicateShippingRateError', async () => {
    ids.next.mockResolvedValue(5);
    const duplicate = new mongo.MongoServerError({ message: 'E11000' });
    duplicate.code = 11000;
    duplicate.keyPattern = { shippingMethodId: 1, districtId: 1, cityId: 1 };
    model.create.mockRejectedValue(duplicate);
    const input = {
      shippingMethodId: 1,
      districtId: 14,
      cityId: null,
      rate: 60,
    };

    await expect(repository.create(input)).rejects.toEqual(
      new DuplicateShippingRateError(input),
    );
    expect(model.create).toHaveBeenCalledWith({ ...input, shippingRateId: 5 });
  });

  it('upserts one district-wide rate per district', async () => {
    ids.reserve.mockResolvedValue([7, 8]);
    model.find.mockReturnValue({ sort: () => lean([]) });

    await repository.upsertDistrictRates(1, [14, 10], 80);

    expect(model.bulkWrite).toHaveBeenCalledWith(
      [14, 10].map((districtId, index) => ({
        updateOne: {
          filter: { shippingMethodId: 1, districtId, cityId: null },
          update: {
            $set: { rate: 80 },
            $setOnInsert: { shippingRateId: 7 + index },
          },
          upsert: true,
        },
      })),
    );
  });
});
