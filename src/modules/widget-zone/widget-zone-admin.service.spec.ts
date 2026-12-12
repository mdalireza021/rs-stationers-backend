import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateWidgetZoneDto,
  ProductIdsDto,
  ReplaceProductsDto,
  UpdateWidgetZoneDto,
  WidgetZoneListQueryDto,
} from './dto/widget-zone.dto.js';
import { WidgetZoneAdminService } from './widget-zone-admin.service.js';
import { isLive } from './widget-zone-live.js';
import { MAX_ZONES } from './widget-zone.constants.js';
import type { TransactionRunner } from '../../database/transaction-runner.js';
import type { ProductsService } from '../product-management/products.service.js';
import type {
  WidgetZoneRepository,
  ZoneInput,
  ZoneRow,
} from './widget-zone.repository.js';

const NOW = new Date('2026-12-12T00:00:00Z');

const zone = (change: Partial<ZoneRow> = {}): ZoneRow => ({
  zoneId: 1,
  name: 'Featured',
  systemName: 'featured',
  description: null,
  isActive: true,
  displayOrder: 0,
  startsAt: null,
  endsAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...change,
});

describe('isLive', () => {
  it('needs an active zone inside its window', () => {
    expect(isLive(zone(), NOW)).toBe(true);
    expect(isLive(zone({ isActive: false }), NOW)).toBe(false);
    expect(
      isLive(zone({ startsAt: new Date('2026-12-13T00:00:00Z') }), NOW),
    ).toBe(false);
    expect(isLive(zone({ startsAt: NOW }), NOW)).toBe(true);
    expect(isLive(zone({ endsAt: NOW }), NOW)).toBe(false);
    expect(
      isLive(zone({ endsAt: new Date('2026-12-13T00:00:00Z') }), NOW),
    ).toBe(true);
  });
});

describe('WidgetZoneAdminService', () => {
  const repository = {
    countZones: vi.fn(),
    nextId: vi.fn(),
    systemNamesLike: vi.fn(),
    insert: vi.fn(),
    find: vi.fn(),
    update: vi.fn(),
    counts: vi.fn(),
  };
  const service = new WidgetZoneAdminService(
    repository as unknown as WidgetZoneRepository,
    {} as ProductsService,
    {} as TransactionRunner,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    repository.countZones.mockResolvedValue(0);
    repository.nextId.mockResolvedValue(7);
    repository.systemNamesLike.mockResolvedValue([]);
    repository.counts.mockResolvedValue(new Map());
    repository.insert.mockImplementation((zoneId: number, input: object) =>
      Promise.resolve(zone({ zoneId, ...input })),
    );
  });

  const created = async (name: string) => {
    await service.create(Object.assign(new CreateWidgetZoneDto(), { name }));
    const [, input] = repository.insert.mock.calls[0] as [number, ZoneInput];
    return input.systemName;
  };

  it('makes the system name from the name', async () => {
    expect(await created('Best  Sellers!')).toBe('best-sellers');
  });

  it('takes the next free system name', async () => {
    repository.systemNamesLike.mockResolvedValue(['trending', 'trending-2']);
    expect(await created('Trending')).toBe('trending-3');
  });

  it('falls back to zone-<id> without Latin letters or digits', async () => {
    expect(await created('নতুন')).toBe('zone-7');
  });

  it('refuses a window that ends before it starts', async () => {
    await expect(
      service.create(
        Object.assign(new CreateWidgetZoneDto(), {
          name: 'Sale',
          startsAt: new Date('2026-12-02T00:00:00Z'),
          endsAt: new Date('2026-12-01T00:00:00Z'),
        }),
      ),
    ).rejects.toMatchObject({ response: { code: 'WIDGET_ZONE_INVALID' } });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it('refuses a zone beyond the limit', async () => {
    repository.countZones.mockResolvedValue(MAX_ZONES);
    await expect(
      service.create(Object.assign(new CreateWidgetZoneDto(), { name: 'X' })),
    ).rejects.toMatchObject({ response: { code: 'WIDGET_ZONE_LIMIT' } });
  });

  it('turns a database name clash into a conflict', async () => {
    repository.insert.mockRejectedValue({
      code: '23505',
      constraint: 'widget_zones_name_uq',
    });
    await expect(
      service.create(Object.assign(new CreateWidgetZoneDto(), { name: 'X' })),
    ).rejects.toMatchObject({ response: { code: 'WIDGET_ZONE_NAME_IN_USE' } });
  });

  it('reports a missing zone on update', async () => {
    repository.find.mockResolvedValue(undefined);
    await expect(
      service.update(5, new UpdateWidgetZoneDto()),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'WIDGET_ZONE_NOT_FOUND' },
    });
  });
});

describe('widget zone DTO validation', () => {
  const errors = async <T extends object>(cls: new () => T, value: object) =>
    (
      await validate(plainToInstance(cls, value), {
        whitelist: true,
        forbidNonWhitelisted: true,
      })
    ).flatMap((e) => Object.keys(e.constraints ?? {}));

  it('accepts a minimal zone and rejects bad ones', async () => {
    expect(await errors(CreateWidgetZoneDto, { name: 'A' })).toEqual([]);
    expect(await errors(CreateWidgetZoneDto, { name: ' ' })).not.toEqual([]);
    expect(
      await errors(CreateWidgetZoneDto, { name: 'A', systemName: 'Bad Name' }),
    ).not.toEqual([]);
    expect(
      await errors(CreateWidgetZoneDto, { name: 'A', extra: 1 }),
    ).not.toEqual([]);
    expect(await errors(UpdateWidgetZoneDto, {})).toEqual([]);
  });

  it('needs unique, positive product ids', async () => {
    expect(await errors(ProductIdsDto, { productIds: [1, 2] })).toEqual([]);
    expect(await errors(ProductIdsDto, { productIds: [] })).not.toEqual([]);
    expect(await errors(ProductIdsDto, { productIds: [1, 1] })).not.toEqual([]);
    expect(await errors(ProductIdsDto, { productIds: [0] })).not.toEqual([]);
    expect(await errors(ProductIdsDto, { productIds: [2 ** 31] })).not.toEqual(
      [],
    );
    expect(await errors(ReplaceProductsDto, { productIds: [] })).toEqual([]);
    expect(
      await errors(ReplaceProductsDto, {
        productIds: Array.from({ length: 101 }, (_, i) => i + 1),
      }),
    ).not.toEqual([]);
  });

  it('reads isActive from the query string', async () => {
    const query = plainToInstance(WidgetZoneListQueryDto, {
      isActive: 'false',
    });
    expect(query.isActive).toBe(false);
    expect(
      await errors(WidgetZoneListQueryDto, { isActive: 'maybe' }),
    ).not.toEqual([]);
  });
});
