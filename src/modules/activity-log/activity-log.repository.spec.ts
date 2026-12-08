import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { ActivityLogRepository } from './activity-log.repository.js';
import { ActivityLog } from './schemas/activity-log.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });

describe('ActivityLogRepository', () => {
  const find = { sort: vi.fn(), skip: vi.fn(), limit: vi.fn(), lean: vi.fn() };
  const model = { create: vi.fn(), find: vi.fn(), countDocuments: vi.fn() };
  let repository: ActivityLogRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    model.find.mockReturnValue(find);
    find.sort.mockReturnValue(find);
    find.skip.mockReturnValue(find);
    find.limit.mockReturnValue(find);
    find.lean.mockReturnValue(exec([]));
    model.countDocuments.mockReturnValue(exec(0));
    const moduleRef = await Test.createTestingModule({
      providers: [
        ActivityLogRepository,
        { provide: getModelToken(ActivityLog.name), useValue: model },
      ],
    }).compile();
    repository = moduleRef.get(ActivityLogRepository);
  });

  it('lists everything newest first without filters', async () => {
    await repository.findPage({}, { pageNumber: 3, pageSize: 10 });
    expect(model.find).toHaveBeenCalledWith({});
    expect(find.sort).toHaveBeenCalledWith({ activityLogId: -1 });
    expect(find.skip).toHaveBeenCalledWith(20);
    expect(find.limit).toHaveBeenCalledWith(10);
  });

  it('filters by administrator, permission, dates and text', async () => {
    const from = new Date('2026-12-01T00:00:00Z');
    const to = new Date('2026-12-31T00:00:00Z');
    await repository.findPage(
      {
        customerId: 1,
        permission: 'ManageOrders',
        createdFrom: from,
        createdTo: to,
        q: 'ship (all)',
      },
      { pageNumber: 1, pageSize: 20 },
    );
    const filter = {
      customerId: 1,
      permission: 'ManageOrders',
      createdAt: { $gte: from, $lte: to },
      $or: [{ summary: /ship \(all\)/i }, { route: /ship \(all\)/i }],
    };
    expect(model.find).toHaveBeenCalledWith(filter);
    expect(model.countDocuments).toHaveBeenCalledWith(filter);
  });
});
