import { generateKeyPairSync } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  mobileDevices,
  pushNotifications,
} from '../../src/database/schema/system.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { ok, TestApp } from './support/test-app.js';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const keyFile = Buffer.from(
  JSON.stringify({
    type: 'service_account',
    project_id: 'rs-demo',
    private_key_id: 'key-1',
    private_key: privateKey,
    client_email: 'sdk@rs-demo.iam.gserviceaccount.com',
    client_id: '1234',
    token_uri: 'https://oauth2.googleapis.com/token',
  }),
);

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status });

interface Envelope<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: string[];
}

/** Push notifications against PostgreSQL: settings, templates, campaigns. */
describe('Push notifications against PostgreSQL', () => {
  let store: TestApp;
  let admin: string;
  const fetchMock = vi.fn();

  beforeAll(async () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
      'base64',
    );
    store = await TestApp.start();
  });

  afterAll(async () => {
    delete process.env.CREDENTIALS_ENCRYPTION_KEY;
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    admin = await store.admin(9);
    fetchMock.mockReset();
    // Google's sign-in works; FCM refuses the token named `dead`.
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url.startsWith('https://oauth2.googleapis.com')) {
        return Promise.resolve(json({ access_token: 'tok', expires_in: 3600 }));
      }
      const { message } = JSON.parse(init!.body as string) as {
        message: { token: string };
      };
      return Promise.resolve(
        message.token === 'dead'
          ? json(
              {
                error: {
                  status: 'NOT_FOUND',
                  details: [{ errorCode: 'UNREGISTERED' }],
                },
              },
              404,
            )
          : json({ name: 'projects/rs-demo/messages/1' }),
      );
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const call = (method: 'get' | 'post' | 'put' | 'delete', path: string) =>
    store.call(method, path, { token: admin });

  const turnOn = (pushEnabled = true) =>
    call('put', '/admin/settings/push').send({ pushEnabled }).expect(200);

  const addDevices = (...tokens: string[]) =>
    store.db.insert(mobileDevices).values(
      tokens.map((subscriptionId, i) => ({
        mobileDeviceId: i + 1,
        deviceId: `phone-${i + 1}`,
        subscriptionId,
        deviceType: subscriptionId === 'ios' ? 10 : 5,
        customerId: null,
      })),
    );

  const connectFirebase = () =>
    call('put', '/admin/firebase-service-account')
      .attach('file', keyFile, 'key.json')
      .expect(200);

  it('is off until an administrator turns it on, and refuses campaigns while off', async () => {
    const settings = await call('get', '/admin/settings/push').expect(200);
    expect((settings.body as Envelope<object>).data).toEqual({
      pushEnabled: false,
    });

    const refused = await call('post', '/admin/push/send')
      .send({ target: 'all', title: 'Hi', body: 'There' })
      .expect(409);
    expect((refused.body as Envelope<null>).message).toBe(
      'Push notifications are turned off',
    );

    await turnOn();
    const saved = await call('get', '/admin/settings/push').expect(200);
    expect((saved.body as Envelope<object>).data).toEqual({
      pushEnabled: true,
    });
  });

  it('keeps campaign templates whose item exists', async () => {
    await store.insertProducts(eraser());

    const created = await call('post', '/admin/push/templates')
      .send({
        name: 'Eraser offer',
        title: 'Eraser sale',
        body: '20% off',
        itemType: 10,
        itemId: 1003,
      })
      .expect(201);
    const { templateId } = (created.body as Envelope<{ templateId: number }>)
      .data;

    const missing = await call('post', '/admin/push/templates')
      .send({ name: 'x', title: 't', body: 'b', itemType: 10, itemId: 99999 })
      .expect(400);
    expect((missing.body as Envelope<null>).errors).toEqual([
      'itemId: there is no product 99999',
    ]);
    await call('post', '/admin/push/templates')
      .send({ name: 'x', title: 't', body: 'b', itemType: 50, itemId: 3 })
      .expect(400);

    const list = await call('get', '/admin/push/templates').expect(200);
    expect((list.body as Envelope<unknown[]>).data).toHaveLength(1);

    await call('put', `/admin/push/templates/${templateId}`)
      .send({ name: 'Eraser offer 2', title: 't', body: 'b' })
      .expect(200);
    await call('delete', `/admin/push/templates/${templateId}`).expect(200);
    await call('get', `/admin/push/templates/${templateId}`).expect(404);
  });

  it('lets an administrator reword an order push and reset it', async () => {
    const before = await call('get', '/admin/push/event-templates').expect(200);
    const events = (
      before.body as Envelope<{ event: string; customized: boolean }[]>
    ).data;
    expect(events.map((e) => e.event)).toEqual([
      'placed',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'returned',
    ]);
    expect(events.every((e) => !e.customized)).toBe(true);

    await call('put', '/admin/push/event-templates/placed')
      .send({ title: 'Thanks!', body: 'Order {{orderNumber}}', enabled: false })
      .expect(200);
    const after = await call('get', '/admin/push/event-templates').expect(200);
    expect(
      (after.body as Envelope<object[]>).data.find(
        (e) => (e as { event: string }).event === 'placed',
      ),
    ).toMatchObject({ title: 'Thanks!', enabled: false, customized: true });

    await call('delete', '/admin/push/event-templates/placed').expect(200);
    await call('put', '/admin/push/event-templates/nonsense')
      .send({ title: 'a', body: 'b', enabled: true })
      .expect(404);
  });

  it('sends a campaign to the Android devices, deleting the dead ones, once per key', async () => {
    vi.stubGlobal('fetch', fetchMock);
    await turnOn();
    await connectFirebase();
    await addDevices('good-1', 'dead', 'good-2', 'ios');

    const audience = await call(
      'get',
      '/admin/push/audience?target=all',
    ).expect(200);
    expect((audience.body as Envelope<object>).data).toEqual({ devices: 3 });

    const send = () =>
      call('post', '/admin/push/send')
        .set('Idempotency-Key', 'campaign-1')
        .send({ target: 'all', title: 'Sale', body: 'Big sale', itemType: 50 })
        .expect(201);
    const first = (
      (await send()).body as Envelope<{
        pushNotificationId: number;
        status: string;
        sentCount: number;
        failedCount: number;
        error: string | null;
        remaining: number;
      }>
    ).data;

    expect(first).toMatchObject({
      status: 'partial',
      sentCount: 2,
      failedCount: 1,
      error: 'UNREGISTERED',
      remaining: 0,
    });
    const left = await store.db.select().from(mobileDevices);
    expect(left.map((d) => d.subscriptionId).sort()).toEqual([
      'good-1',
      'good-2',
      'ios',
    ]);

    // The same key again sends nothing more.
    const fcmCalls = () =>
      fetchMock.mock.calls.filter(([url]) =>
        (url as string).includes('fcm.googleapis.com'),
      ).length;
    expect(fcmCalls()).toBe(3);
    const again = (await send()).body as Envelope<{
      pushNotificationId: number;
    }>;
    expect(again.data.pushNotificationId).toBe(first.pushNotificationId);
    expect(fcmCalls()).toBe(3);

    const fcmCall = fetchMock.mock.calls.find(([url]) =>
      (url as string).includes('fcm.googleapis.com'),
    )!;
    const body = JSON.parse((fcmCall[1] as RequestInit).body as string) as {
      message: { data: object };
    };
    expect(body.message.data).toEqual({ itemType: '50', itemId: '' });

    const failed = await call(
      'get',
      '/admin/push/history?status=partial',
    ).expect(200);
    expect(
      (failed.body as Envelope<{ totalCount: number }>).data.totalCount,
    ).toBe(1);
    const [row] = await store.db
      .select()
      .from(pushNotifications)
      .where(
        eq(pushNotifications.pushNotificationId, first.pushNotificationId),
      );
    expect(row.idempotencyKey).toBe('campaign-1');
  });

  it('sends to one registered device by its subscription id, and refuses an unknown one', async () => {
    vi.stubGlobal('fetch', fetchMock);
    await turnOn();
    await connectFirebase();
    await addDevices('good-1', 'good-2');

    const sent = await call('post', '/admin/push/send')
      .send({
        target: 'subscription',
        subscriptionId: 'good-2',
        title: 'Hi',
        body: 'Just you',
      })
      .expect(201);
    expect(
      (sent.body as Envelope<{ status: string; targetValue: string }>).data,
    ).toMatchObject({ status: 'sent', targetValue: 'good-2…' });

    await call('post', '/admin/push/send')
      .send({
        target: 'subscription',
        subscriptionId: 'unknown',
        title: 'Hi',
        body: 'Nobody',
      })
      .expect(400);
  });

  it('records a failed send when no Firebase account is stored', async () => {
    await turnOn();
    await addDevices('good-1');

    const sent = await call('post', '/admin/push/send')
      .send({ target: 'all', title: 'Hi', body: 'There' })
      .expect(201);

    expect(
      (sent.body as Envelope<{ status: string; error: string }>).data,
    ).toMatchObject({ status: 'failed', error: 'PUSH_UNAVAILABLE' });
  });

  it("pushes the customer's order to their phone when it is placed and when it ships", async () => {
    vi.stubGlobal('fetch', fetchMock);
    await turnOn();
    await connectFirebase();
    await store.insertProducts(eraser());
    const jane = await store.customer(1, 'jane-phone');
    await store
      .call('post', '/appstart', { token: jane, deviceId: 'jane-phone' })
      .send({ deviceType: 5, subscriptionId: 'jane-token' })
      .expect(ok);
    await store.addToCart(jane, 1003, 1).expect(ok);
    const placed = await store.confirm(jane, 'push-order-0001');
    expect(placed.status).toBe(200);
    const orderId = (placed.body as { Data: { OrderId: number } }).Data.OrderId;
    await store.settle();

    await call('post', `/admin/orders/${orderId}/confirm`).expect(200);
    await call('post', `/admin/orders/${orderId}/process`).expect(200);
    await call('post', `/admin/orders/${orderId}/ship`).expect(200);
    await store.settle();

    const sentToFcm = fetchMock.mock.calls
      .filter(([url]) => (url as string).includes('fcm.googleapis.com'))
      .map(
        ([, init]) =>
          JSON.parse((init as RequestInit).body as string) as {
            message: {
              token: string;
              notification: { title: string };
              data: object;
            };
          },
      );
    expect(sentToFcm.map((m) => m.message.notification.title)).toEqual([
      'Order placed',
      'Order confirmed',
      'Being prepared',
      'On its way',
    ]);
    for (const { message } of sentToFcm) {
      expect(message.token).toBe('jane-token');
      expect(message.data).toEqual({
        itemType: '40',
        itemId: String(orderId),
      });
    }
    const history = await call('get', '/admin/push/history?kind=order').expect(
      200,
    );
    expect(
      (history.body as Envelope<{ totalCount: number }>).data.totalCount,
    ).toBe(4);
  });

  it('pushes nothing for an order while push is off', async () => {
    vi.stubGlobal('fetch', fetchMock);
    await connectFirebase();
    await store.insertProducts(eraser());
    const jane = await store.customer(1, 'jane-phone');
    await store
      .call('post', '/appstart', { token: jane, deviceId: 'jane-phone' })
      .send({ deviceType: 5, subscriptionId: 'jane-token' })
      .expect(ok);
    await store.addToCart(jane, 1003, 1).expect(ok);

    expect((await store.confirm(jane, 'push-order-0002')).status).toBe(200);
    await store.settle();

    expect(
      fetchMock.mock.calls.filter(([url]) =>
        (url as string).includes('fcm.googleapis.com'),
      ),
    ).toHaveLength(0);
  });

  it('is only for administrators with the ManagePush permission', async () => {
    const jane = await store.customer(1);
    await store
      .call('get', '/admin/push/history', { token: jane })
      .expect((res) => expect(res.status).toBeGreaterThanOrEqual(401));
    await store
      .call('get', '/admin/push/history')
      .expect((res) => expect(res.status).toBeGreaterThanOrEqual(401));
  });
});
