import { eq } from 'drizzle-orm';
import { customers } from '../../src/database/schema/customer.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { DHAKA, MIRPUR, ok, statuses, TestApp } from './support/test-app.js';

interface Model {
  Id: number;
  IsDefaultAddress: boolean;
  FullName: string;
  StreetAddress: string;
}

describe('The address book against PostgreSQL', () => {
  let store: TestApp;
  const stored = async () =>
    (await store.db.select().from(customers).limit(1))[0];
  const form = (change: object = {}) => ({
    Data: {
      AddressType: 2,
      FullName: 'Jane Doe',
      Phone: '+8801700000000',
      DistrictId: DHAKA,
      AreaId: MIRPUR,
      StreetAddress: 'House 8',
      ...change,
    },
  });
  const list = async (token: string): Promise<Model[]> => {
    const res = await store
      .call('get', '/customer/addresses', { token })
      .expect(ok);
    return (res.body as { Data: { Addresses: Model[] } }).Data.Addresses;
  };
  const defaults = async (token: string) =>
    (await list(token)).filter((a) => a.IsDefaultAddress).map((a) => a.Id);

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
  });

  it('stores what was added and edited, with one default', async () => {
    const token = await store.customer(1);

    await store
      .call('post', '/customer/addresses', { token })
      .send(form({ IsDefaultAddress: true }))
      .expect(ok);
    expect(await defaults(token)).toEqual([2]);
    await store
      .call('put', '/customer/addresses/1', { token })
      .send(form({ AddressType: 3, IsDefaultAddress: true }))
      .expect(ok);

    expect(await defaults(token)).toEqual([1]);
    expect((await stored()).addresses[0]).toMatchObject({
      addressId: 1,
      addressType: 3,
      fullName: 'Jane Doe',
      cityId: MIRPUR,
      streetAddress: 'House 8',
    });
    await store.call('delete', '/customer/addresses/1', { token }).expect(ok);
    expect(await defaults(token)).toEqual([2]);
  });

  it('reads an address saved before FullName, and converts it on edit', async () => {
    const token = await store.customer(1);
    const { customerId, addresses } = await stored();
    const [first, ...rest] = addresses as unknown as Record<string, unknown>[];
    const legacy: Record<string, unknown> = { ...first };
    delete legacy.fullName;
    delete legacy.addressType;
    await store.db
      .update(customers)
      .set({
        addresses: [
          {
            ...legacy,
            firstName: 'Old',
            lastName: 'Record',
            area: 'Mirpur 10',
          },
          ...rest,
        ] as never,
      })
      .where(eq(customers.customerId, customerId));

    const [old] = await list(token);
    expect(old).toMatchObject({
      FullName: 'Old Record',
      AddressType: 1,
      StreetAddress: 'House 12, Road 5, Mirpur 10',
    });

    // An old record can be checked out as it is.
    await store.insertProducts(eraser());
    await store.addToCart(token, 1003, 1).expect(ok);
    const order = await store.confirm(token, 'old-record-0001').expect(ok);
    expect(order.body).toMatchObject({
      Data: {
        ShippingAddress: {
          FullName: 'Old Record',
          StreetAddress: 'House 12, Road 5, Mirpur 10',
          AreaName: 'Mirpur',
        },
      },
    });

    // Saving the model as it was shown does not repeat the old area.
    await store
      .call('put', '/customer/addresses/1', { token })
      .send({ Data: old })
      .expect(ok);
    expect((await list(token))[0].StreetAddress).toBe(
      'House 12, Road 5, Mirpur 10',
    );
    const [address] = (await stored()).addresses;
    expect(address.fullName).toBe('Old Record');
    expect(address).not.toHaveProperty('firstName');
    expect(address).not.toHaveProperty('lastName');
    expect(address).not.toHaveProperty('area');
  });

  it('keeps the configured number of addresses when adds race', async () => {
    const token = await store.admin(1);
    const settings = await store
      .call('get', '/admin/settings/address', { token })
      .expect(ok);
    await store
      .call('put', '/admin/settings/address', { token })
      .send({
        ...(settings.body as { data: object }).data,
        addressMaxPerCustomer: 3,
      })
      .expect(ok);

    expect(
      await statuses(
        Array.from({ length: 5 }, () =>
          store.call('post', '/customer/addresses', { token }).send(form()),
        ),
      ),
    ).toEqual([200, 200, 400, 400, 400]);
    expect((await stored()).addresses).toHaveLength(3);
  });
});
