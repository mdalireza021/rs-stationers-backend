import { and, count, isNotNull, isNull } from 'drizzle-orm';
import { shippingRates } from '../../src/database/schema/shipping.js';
import { ShippingService } from '../../src/modules/shipping/shipping.service.js';
import { DHAKA, MIRPUR, statuses, TestApp } from './support/test-app.js';

interface Saved {
  data: {
    rates: { shippingRateId: number; districtId: number; rate: number }[];
    removedAreaRates: number;
  };
}

/** One rate for many districts, against PostgreSQL: upserts and their races. */
describe('District shipping rates against PostgreSQL', () => {
  let store: TestApp;
  let admin: string;
  let bogura: number;
  let sherpur: number;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    // Dhaka, Mirpur, and method 1 with a default rate of 60.
    await store.seedStore();
    admin = await store.admin(9);
    const district = await store
      .call('post', '/admin/directory/districts', { token: admin })
      .send({ name: 'Bogura' })
      .expect(201);
    bogura = (district.body as { data: { districtId: number } }).data
      .districtId;
    const city = await store
      .call('post', `/admin/directory/districts/${bogura}/cities`, {
        token: admin,
      })
      .send({ name: 'Sherpur' })
      .expect(201);
    sherpur = (city.body as { data: { cityId: number } }).data.cityId;
  });

  const setRates = (body: object) =>
    store
      .call('put', '/admin/shipping/rates/districts', { token: admin })
      .send({ shippingMethodId: 1, ...body });

  const charge = async (districtId: number, cityId: number) => {
    const { options } = await store.app
      .get(ShippingService, { strict: false })
      .getOptions({
        items: [{ isFreeShipping: false }],
        subTotal: 100,
        districtId,
        cityId,
      });
    return options[0]?.rate;
  };

  const districtRateCount = async () =>
    (
      await store.db
        .select({ value: count() })
        .from(shippingRates)
        .where(
          and(
            isNotNull(shippingRates.districtId),
            isNull(shippingRates.cityId),
          ),
        )
    )[0].value;

  it('charges every area of a district its rate', async () => {
    await setRates({ districtIds: [DHAKA], rate: 80 }).expect(200);
    await setRates({ districtIds: [bogura], rate: 150 }).expect(200);

    expect(await charge(DHAKA, MIRPUR)).toBe(80);
    expect(await charge(bogura, sherpur)).toBe(150);
  });

  it('replaces the rate of a district, keeping its id', async () => {
    const first = await setRates({ districtIds: [DHAKA], rate: 80 });
    const second = await setRates({
      districtIds: [DHAKA, bogura],
      rate: 90,
    }).expect(200);

    const [dhaka] = (first.body as Saved).data.rates;
    expect((second.body as Saved).data.rates).toEqual([
      expect.objectContaining({
        shippingRateId: dhaka.shippingRateId,
        districtId: DHAKA,
        rate: 90,
      }),
      expect.objectContaining({ districtId: bogura, rate: 90 }),
    ]);
    expect(await districtRateCount()).toBe(2);
  });

  it('keeps area rates unless asked to remove them', async () => {
    await store
      .call('post', '/admin/shipping/rates', { token: admin })
      .send({
        shippingMethodId: 1,
        districtId: DHAKA,
        cityId: MIRPUR,
        rate: 40,
      })
      .expect(201);

    await setRates({ districtIds: [DHAKA], rate: 80 }).expect(200);
    expect(await charge(DHAKA, MIRPUR)).toBe(40);

    const res = await setRates({
      districtIds: [DHAKA],
      rate: 80,
      removeAreaRates: true,
    }).expect(200);
    expect((res.body as Saved).data.removedAreaRates).toBe(1);
    expect(await charge(DHAKA, MIRPUR)).toBe(80);
  });

  it('saves nothing when one district is unknown or the list is bad', async () => {
    await setRates({ districtIds: [DHAKA, 9999], rate: 80 }).expect(400);
    await setRates({ districtIds: [DHAKA, DHAKA], rate: 80 }).expect(400);
    await setRates({ districtIds: [], rate: 80 }).expect(400);

    expect(await districtRateCount()).toBe(0);
  });

  it('leaves one rate per district when two requests race', async () => {
    const body = { districtIds: [DHAKA, bogura], rate: 80 };

    const codes = await statuses([setRates(body), setRates(body)]);

    expect(codes).toEqual([200, 200]);
    expect(await districtRateCount()).toBe(2);
  });
});
