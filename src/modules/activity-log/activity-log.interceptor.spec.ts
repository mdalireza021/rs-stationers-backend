import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiOperation } from '@nestjs/swagger';
import { firstValueFrom, of, throwError } from 'rxjs';
import { Permission } from '../security/permissions.js';
import { RequirePermission } from '../security/require-permission.decorator.js';
import { AuditRead, SkipActivityLog } from './activity-log.decorators.js';
import {
  ActivityLogInterceptor,
  loggedQuery,
} from './activity-log.interceptor.js';
import type { ActivityLogService } from './activity-log.service.js';

@RequirePermission(Permission.ManageOrders)
class AdminController {
  @ApiOperation({ summary: 'Ship an order' })
  ship(): void {}

  undocumented(): void {}

  @AuditRead()
  @ApiOperation({ summary: 'Export orders' })
  export(): void {}

  @SkipActivityLog()
  preview(): void {}
}

class StorefrontController {
  @ApiOperation({ summary: 'Place an order' })
  confirm(): void {}
}

const contextFor = (
  controller: new () => object,
  handler: string,
  request: object,
  type = 'http',
) =>
  ({
    getType: () => type,
    getClass: () => controller,
    getHandler: () =>
      (controller.prototype as Record<string, () => void>)[handler],
    switchToHttp: () => ({ getRequest: () => request }),
  }) as unknown as ExecutionContext;

const shipRequest = (change: object = {}) => ({
  method: 'POST',
  route: { path: '/api/v1/admin/orders/:orderId/ship' },
  path: '/api/v1/admin/orders/7/ship',
  params: { orderId: '7' },
  ip: '203.0.113.7',
  user: { customerId: 1 },
  ...change,
});

describe('ActivityLogInterceptor', () => {
  const activityLog = { record: vi.fn() };
  const interceptor = new ActivityLogInterceptor(
    new Reflector(),
    activityLog as unknown as ActivityLogService,
  );
  const handled = (value: unknown = { orderId: 7 }): CallHandler => ({
    handle: () => of(value),
  });

  beforeEach(() => {
    activityLog.record.mockReset().mockResolvedValue(undefined);
  });

  it('records a successful admin change before answering', async () => {
    const result = await firstValueFrom(
      interceptor.intercept(
        contextFor(AdminController, 'ship', shipRequest()),
        handled(),
      ),
    );

    expect(result).toEqual({ orderId: 7 });
    expect(activityLog.record).toHaveBeenCalledWith({
      customerId: 1,
      permission: Permission.ManageOrders,
      summary: 'Ship an order',
      method: 'POST',
      route: '/api/v1/admin/orders/:orderId/ship',
      params: { orderId: '7' },
      ipAddress: '203.0.113.7',
    });
  });

  it('records a route without a summary under its path', async () => {
    await firstValueFrom(
      interceptor.intercept(
        contextFor(
          AdminController,
          'undocumented',
          shipRequest({ method: 'DELETE', route: undefined, ip: undefined }),
        ),
        handled(),
      ),
    );
    expect(activityLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: null,
        route: '/api/v1/admin/orders/7/ship',
        ipAddress: null,
      }),
    );
  });

  it('records an audited read with its query', async () => {
    await firstValueFrom(
      interceptor.intercept(
        contextFor(
          AdminController,
          'export',
          shipRequest({
            method: 'GET',
            route: { path: '/api/v1/admin/orders/export' },
            params: {},
            query: { orderStatus: 'Pending', $where: '1' },
          }),
        ),
        handled(),
      ),
    );
    expect(activityLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'Export orders',
        method: 'GET',
        route: '/api/v1/admin/orders/export',
        query: { orderStatus: 'Pending' },
      }),
    );
  });

  it.each([
    ['a read', AdminController, 'ship', shipRequest({ method: 'GET' })],
    ['a skipped route', AdminController, 'preview', shipRequest()],
    ['a storefront route', StorefrontController, 'confirm', shipRequest()],
    [
      'no signed-in customer',
      AdminController,
      'ship',
      shipRequest({ user: null }),
    ],
  ])('records nothing for %s', async (_case, controller, handler, request) => {
    await firstValueFrom(
      interceptor.intercept(
        contextFor(controller, handler, request),
        handled(),
      ),
    );
    expect(activityLog.record).not.toHaveBeenCalled();
  });

  it('records nothing when the change fails', async () => {
    const failing: CallHandler = {
      handle: () => throwError(() => new Error('conflict')),
    };
    await expect(
      firstValueFrom(
        interceptor.intercept(
          contextFor(AdminController, 'ship', shipRequest()),
          failing,
        ),
      ),
    ).rejects.toThrow('conflict');
    expect(activityLog.record).not.toHaveBeenCalled();
  });

  it('still answers when the entry cannot be saved', async () => {
    activityLog.record.mockRejectedValue(new Error('database down'));
    await expect(
      firstValueFrom(
        interceptor.intercept(
          contextFor(AdminController, 'ship', shipRequest()),
          handled(),
        ),
      ),
    ).resolves.toEqual({ orderId: 7 });
  });
});

describe('loggedQuery', () => {
  it('keeps plain keys with text values, cut short', () => {
    expect(
      loggedQuery({
        q: 'x'.repeat(300),
        tags: ['a', 'b', { c: 1 }],
        nested: { $gt: '' },
        'a.b': 'dotted',
        $where: 'sleep',
      }),
    ).toEqual({ q: 'x'.repeat(200), tags: 'a,b' });
  });

  it('keeps nothing from an empty query', () => {
    expect(loggedQuery({})).toBeUndefined();
    expect(loggedQuery(undefined)).toBeUndefined();
  });

  it('keeps at most 20 keys', () => {
    const query = Object.fromEntries(
      Array.from({ length: 25 }, (_, i) => [`k${i}`, 'v']),
    );
    expect(Object.keys(loggedQuery(query)!)).toHaveLength(20);
  });
});
