import { generateKeyPairSync } from 'node:crypto';
import { Product } from '../../src/modules/catalog/schemas/product.schema.js';
import { FirebaseServiceAccountService } from '../../src/modules/mobile-api/firebase-service-account.service.js';
import { FirebaseServiceAccountRecord } from '../../src/modules/mobile-api/schemas/firebase-service-account.schema.js';
import { MobileDevice } from '../../src/modules/mobile-api/schemas/mobile-device.schema.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { ok, PASSWORD, statuses, TestApp } from './support/test-app.js';

interface Device {
  mobileDeviceId: number;
  customerType: string;
  customerId: number | null;
  customerEmail: string | null;
  deviceId: string;
  subscriptionId: string;
  deviceTypeName: string;
  createdOn: string;
  updatedOn: string;
}

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const keyFile = (projectId: string) =>
  Buffer.from(
    JSON.stringify({
      type: 'service_account',
      project_id: projectId,
      private_key_id: 'key-1',
      private_key: privateKey,
      client_email: `sdk@${projectId}.iam.gserviceaccount.com`,
      client_id: '1234',
      token_uri: 'https://oauth2.googleapis.com/token',
    }),
  );

/** The Mobile API against MongoDB: devices, configuration and credentials. */
describe('Mobile API against MongoDB', () => {
  let store: TestApp;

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
  });

  const appStart = (
    deviceId: string,
    subscriptionId: string,
    { token, deviceType = 5 }: { token?: string; deviceType?: number } = {},
  ) =>
    store
      .call('post', '/appstart', { token, deviceId })
      .send({ deviceType, subscriptionId });

  const records = () =>
    store
      .model<MobileDevice>(MobileDevice.name)
      .find()
      .sort({ mobileDeviceId: 1 })
      .lean<MobileDevice[]>()
      .exec();

  const owners = async () =>
    Object.fromEntries(
      (await records()).map((d) => [d.deviceId, d.customerId]),
    );

  it('registers a guest once, and updates the record on the next start', async () => {
    const first = await appStart('phone-1', 'token-1').expect(ok);
    expect(first.body).toEqual({
      Data: true,
      Message: 'Device registered successfully.',
      ErrorList: [''],
    });
    const [created] = await records();

    await appStart('phone-1', 'token-1').expect(ok);

    const [updated, ...others] = await records();
    expect(others).toEqual([]);
    expect(updated.customerId).toBeNull();
    expect(updated.createdAt).toEqual(created.createdAt);
    expect(updated.updatedAt.getTime()).toBeGreaterThan(
      created.updatedAt.getTime(),
    );
  });

  it('never holds a token or a device twice', async () => {
    await appStart('phone-1', 'token-1').expect(ok);
    // The token changes.
    await appStart('phone-1', 'token-2').expect(ok);
    expect(await records()).toMatchObject([
      { mobileDeviceId: 1, deviceId: 'phone-1', subscriptionId: 'token-2' },
    ]);

    // The same token from a reinstalled app.
    await appStart('phone-2', 'token-2').expect(ok);
    expect(await records()).toMatchObject([
      { mobileDeviceId: 1, deviceId: 'phone-2' },
    ]);

    // Token and device on two records: the token's record stays.
    await appStart('phone-3', 'token-3').expect(ok);
    await appStart('phone-3', 'token-2').expect(ok);
    expect(await records()).toMatchObject([
      { mobileDeviceId: 1, deviceId: 'phone-3', subscriptionId: 'token-2' },
    ]);
  });

  it('keeps one record when the same start arrives many times at once', async () => {
    await expect(
      statuses(Array.from({ length: 8 }, () => appStart('phone-1', 'token-1'))),
    ).resolves.toEqual(Array(8).fill(200));

    expect(await records()).toHaveLength(1);
  });

  it('follows sign-in, sign-out and another account on the same phone', async () => {
    await appStart('phone-1', 'token-1').expect(ok);
    const jane = await store.customer(1, 'phone-1');
    expect(await owners()).toEqual({ 'phone-1': 1 });

    await store
      .call('get', '/customer/logout', { token: jane, deviceId: 'phone-1' })
      .expect(ok);
    expect(await owners()).toEqual({ 'phone-1': null });

    await store.customer(2, 'phone-1');
    expect(await owners()).toEqual({ 'phone-1': 2 });
    await store.login('customer1@example.com', PASSWORD, 'phone-1').expect(ok);
    expect(await owners()).toEqual({ 'phone-1': 1 });
  });

  it("signs the customer's other devices out with a password change", async () => {
    const token = await store.customer(1, 'phone-1');
    await appStart('phone-1', 'token-1', { token }).expect(ok);
    await appStart('phone-2', 'token-2', { token }).expect(ok);
    expect(await owners()).toEqual({ 'phone-1': 1, 'phone-2': 1 });

    await store
      .call('post', '/customer/changepassword', {
        token,
        deviceId: 'phone-1',
      })
      .send({
        Data: {
          OldPassword: PASSWORD,
          NewPassword: 'n3w-secret',
          ConfirmNewPassword: 'n3w-secret',
        },
      })
      .expect(ok);

    expect(await owners()).toEqual({ 'phone-1': 1, 'phone-2': null });
    // The old token is refused, so it cannot claim the device again.
    await appStart('phone-2', 'token-2', { token }).expect(401);
  });

  it('refuses a bad request in the mobile envelope', async () => {
    const res = await appStart('phone-1', 'token-1', { deviceType: 7 }).expect(
      400,
    );

    expect(res.body).toMatchObject({
      Data: null,
      ErrorList: ['deviceType must be 5, 10 or 20'],
    });
    expect(await records()).toEqual([]);
  });

  it('lists devices with search, filter and paging', async () => {
    const admin = await store.admin(9);
    const jane = await store.customer(1, 'phone-1');
    await appStart('phone-1', 'alpha-1', { token: jane }).expect(ok);
    await appStart('phone-2', 'beta-2', { deviceType: 10 }).expect(ok);
    await appStart('phone-3', 'beta-3', { deviceType: 20 }).expect(ok);

    const list = async (query: string) => {
      const res = await store
        .call('get', `/admin/mobile-devices${query}`, { token: admin })
        .expect(ok);
      return (res.body as { data: { items: Device[]; totalCount: number } })
        .data;
    };
    const tokens = async (query: string) =>
      (await list(query)).items.map((d) => d.subscriptionId);

    expect(await tokens('')).toEqual(['beta-3', 'beta-2', 'alpha-1']);
    expect(await tokens('?subscriptionId=beta')).toEqual(['beta-3', 'beta-2']);
    expect(await tokens('?deviceType=10')).toEqual(['beta-2']);
    expect(await tokens('?email=CUSTOMER1@')).toEqual(['alpha-1']);
    expect(await tokens('?email=nobody')).toEqual([]);
    expect(await list('?pageSize=2&pageNumber=2')).toMatchObject({
      totalCount: 3,
      items: [{ subscriptionId: 'alpha-1' }],
    });

    const [guest, , registered] = (await list('')).items;
    expect(guest).toMatchObject({
      customerType: 'Guest',
      customerEmail: 'Guest',
      customerId: null,
      deviceTypeName: 'Others',
    });
    const res = await store
      .call('get', `/admin/mobile-devices/${registered.mobileDeviceId}`, {
        token: admin,
      })
      .expect(ok);
    expect((res.body as { data: Device }).data).toMatchObject({
      customerType: 'Registered',
      customerEmail: 'customer1@example.com',
      deviceId: 'phone-1',
    });
    await store
      .call('get', '/admin/mobile-devices/999', { token: admin })
      .expect(404);
  });

  it.each([
    '/admin/mobile-devices',
    '/admin/firebase-service-account',
    '/admin/settings/app-landing',
  ])('keeps %s to administrators', async (path) => {
    const customer = await store.customer(1);

    await store.call('get', path).expect(401);
    await store.call('get', path, { token: customer }).expect(403);
  });

  it('sends saved configuration to the app', async () => {
    const admin = await store.admin(9);
    const current = await store
      .call('get', '/admin/settings/app-landing', { token: admin })
      .expect(ok);

    await store
      .call('put', '/admin/settings/app-landing', { token: admin })
      .send({
        ...(current.body as { data: object }).data,
        androidVersion: '6.1.0',
        androidForceUpdate: true,
        countryCode: '+880',
      })
      .expect(ok);

    const res = await store.call('get', '/home/applandingsettings').expect(ok);
    expect(res.body).toMatchObject({
      Data: {
        AndroidVersion: '6.1.0',
        AndriodForceUpdate: true,
        CountryCode: '+880',
      },
    });
  });

  it("counts the caller's own cart and wishlist on app launch", async () => {
    const counts = async (token?: string, deviceId?: string) => {
      const res = await store
        .call('get', '/home/applandingsettings', { token, deviceId })
        .expect(ok);
      const { Data } = res.body as { Data: Record<string, number> };
      return [Data.TotalShoppingCartProducts, Data.TotalWishListProducts];
    };
    await store.model<Product>(Product.name).create(eraser());
    const jane = await store.customer(1, 'phone-1');
    await store.addToCart(jane, 1003, 2, 'phone-1').expect(ok);
    await store
      .call('post', '/wishlist/items', { deviceId: 'phone-2' })
      .send({ Data: { ProductId: 1003, Quantity: 1, Attributes: [] } })
      .expect(ok);

    expect(await counts(jane, 'phone-1')).toEqual([2, 0]);
    expect(await counts(undefined, 'phone-2')).toEqual([0, 1]);
    // Without the Token the phone is a guest, who never sees Jane's cart.
    expect(await counts(undefined, 'phone-1')).toEqual([0, 0]);
  });

  it('stores the service account encrypted and never returns the key', async () => {
    const admin = await store.admin(9);
    const upload = (buffer: Buffer) =>
      store
        .call('put', '/admin/firebase-service-account', { token: admin })
        .attach('file', buffer, 'key.json');

    await upload(keyFile('first-project')).expect(ok);
    const replaced = await upload(keyFile('second-project')).expect(ok);
    expect(replaced.body).toMatchObject({
      data: { configured: true, projectId: 'second-project' },
    });
    expect(JSON.stringify(replaced.body)).not.toContain('PRIVATE KEY');

    const stored = await store
      .model<FirebaseServiceAccountRecord>(FirebaseServiceAccountRecord.name)
      .find()
      .lean()
      .exec();
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain('PRIVATE KEY');
    await expect(
      store.app.get(FirebaseServiceAccountService).credentials(),
    ).resolves.toMatchObject({
      project_id: 'second-project',
      private_key: privateKey,
    });

    // A refused file changes nothing and is not echoed back.
    const bad = await upload(Buffer.from('{"private_key": "LEAK')).expect(400);
    expect(JSON.stringify(bad.body)).not.toContain('LEAK');
    await upload(Buffer.alloc(33 * 1024, 32)).expect(413);
    const status = await store
      .call('get', '/admin/firebase-service-account', { token: admin })
      .expect(ok);
    expect(status.body).toMatchObject({
      data: { projectId: 'second-project' },
    });
  });
});
