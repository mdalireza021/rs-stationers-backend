import { Test } from '@nestjs/testing';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { Permission } from '../security/permissions.js';
import { ActivityLogRepository } from './activity-log.repository.js';
import { ActivityLogService } from './activity-log.service.js';

const now = new Date('2026-12-05T12:00:00Z');
const entry = {
  customerId: 1,
  permission: Permission.ManageOrders,
  summary: 'Ship an order',
  method: 'POST',
  route: '/api/v1/admin/orders/:orderId/ship',
  params: { orderId: '7' },
  ipAddress: '203.0.113.7',
};

describe('ActivityLogService', () => {
  let service: ActivityLogService;
  const entries = { insert: vi.fn(), findPage: vi.fn() };
  const ids = { next: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ActivityLogService,
        { provide: ActivityLogRepository, useValue: entries },
        { provide: IdSequenceService, useValue: ids },
      ],
    }).compile();
    service = moduleRef.get(ActivityLogService);
  });

  it('saves an entry under the next activity log id', async () => {
    ids.next.mockResolvedValue(31);
    await service.record(entry);
    expect(ids.next).toHaveBeenCalledWith(ID_SEQUENCES.ACTIVITY_LOG);
    expect(entries.insert).toHaveBeenCalledWith({
      activityLogId: 31,
      ...entry,
    });
  });

  it('lists a page of entries with the filters', async () => {
    entries.findPage.mockResolvedValue({
      items: [{ activityLogId: 31, ...entry, createdAt: now }],
      totalCount: 41,
    });

    await expect(
      service.list({
        pageNumber: 1,
        pageSize: 20,
        customerId: 1,
        permission: Permission.ManageOrders,
        createdFrom: now,
        q: '',
      }),
    ).resolves.toEqual({
      items: [{ activityLogId: 31, ...entry, query: {}, createdAt: now }],
      pageNumber: 1,
      pageSize: 20,
      totalCount: 41,
      totalPages: 3,
    });
    expect(entries.findPage).toHaveBeenCalledWith(
      {
        customerId: 1,
        permission: Permission.ManageOrders,
        createdFrom: now,
        createdTo: undefined,
        q: undefined,
      },
      { pageNumber: 1, pageSize: 20 },
    );
  });
});
