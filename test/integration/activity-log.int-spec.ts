import { ActivityLogService } from '../../src/modules/activity-log/activity-log.service.js';
import { ok, TestApp } from './support/test-app.js';

/** The admin activity log against PostgreSQL: detail, and clearing it. */
describe('Activity log against PostgreSQL', () => {
  let store: TestApp;
  let admin: string;

  const log = (method: 'get' | 'delete', path = '', token = admin) =>
    store.call(method, `/admin/activity-log${path}`, { token });

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    admin = await store.admin(9);
  });

  it('shows one entry with the administrator who made it', async () => {
    const service = store.app.get(ActivityLogService);
    await service.record({
      customerId: 1,
      permission: 'ManageOrders',
      summary: 'Ship an order',
      method: 'POST',
      route: '/api/v1/admin/orders/:orderId/ship',
      params: { orderId: '7' },
      ipAddress: '203.0.113.7',
    });

    const res = await log('get', '/1').expect(ok);
    expect(res.body).toMatchObject({
      data: {
        activityLogId: 1,
        route: '/api/v1/admin/orders/:orderId/ship',
        admin: { customerId: 1, email: 'customer9@example.com' },
      },
    });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    await log('get', '/999').expect(404);
  });

  it('shows no administrator for an account that is gone', async () => {
    await store.app.get(ActivityLogService).record({
      customerId: 4040,
      permission: 'ManageOrders',
      summary: null,
      method: 'POST',
      route: '/api/v1/admin/orders/:orderId/ship',
      params: {},
      ipAddress: null,
    });
    const res = await log('get', '/1').expect(ok);
    expect(res.body).toMatchObject({ data: { admin: null } });
  });

  it('clears every entry and keeps the record of who cleared it', async () => {
    const service = store.app.get(ActivityLogService);
    for (let n = 0; n < 5; n += 1) {
      await service.record({
        customerId: 1,
        permission: 'ManageOrders',
        summary: `Change ${n}`,
        method: 'POST',
        route: '/api/v1/admin/orders/:orderId/ship',
        params: {},
        ipAddress: null,
      });
    }

    const cleared = await log('delete').expect(ok);
    expect(cleared.body).toMatchObject({ data: { deletedCount: 5 } });

    const page = await log('get').expect(ok);
    expect(page.body).toMatchObject({
      data: {
        totalCount: 1,
        items: [{ method: 'DELETE', summary: 'Clear the activity log' }],
      },
    });
  });

  it('refuses a customer without the permission', async () => {
    const customer = await store.customer(8);
    await log('delete', '', customer).expect(403);
    await log('get', '/1', customer).expect(403);
  });
});
