import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { City } from '../../src/modules/directory/schemas/city.schema.js';
import { District } from '../../src/modules/directory/schemas/district.schema.js';
import { DHAKA, MIRPUR, statuses, TestApp } from './support/test-app.js';

/** The directory admin against MongoDB: unique names and reference counts. */
describe('Directory admin against MongoDB', () => {
  let store: TestApp;
  let admin: string;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    // Customer 9 has an address in Mirpur, Dhaka.
    admin = await store.admin(9);
  });

  it('gives a name, in any case, to only one of two districts created at once', async () => {
    const codes = await statuses([
      store
        .call('post', '/admin/directory/districts', { token: admin })
        .send({ name: 'Gazipur' }),
      store
        .call('post', '/admin/directory/districts', { token: admin })
        .send({ name: 'GAZIPUR' }),
    ]);

    expect(codes).toEqual([201, 409]);
  });

  it('refuses to delete a city a customer address uses', async () => {
    await store
      .call('put', `/admin/directory/cities/${MIRPUR}`, { token: admin })
      .send({ name: 'Mirpur', published: false })
      .expect(200);

    const res = await store
      .call('delete', `/admin/directory/cities/${MIRPUR}`, { token: admin })
      .expect(409);

    expect((res.body as { errors: string[] }).errors).toEqual([
      `1 customer use city ${MIRPUR}; keep it unpublished instead`,
    ]);
  });

  it('refuses to delete a district that still has a city', async () => {
    await store
      .call('put', `/admin/directory/districts/${DHAKA}`, { token: admin })
      .send({ name: 'Dhaka', published: false })
      .expect(200);
    await store
      .call('put', `/admin/directory/cities/${MIRPUR}`, { token: admin })
      .send({ name: 'Mirpur', published: false })
      .expect(200);

    const res = await store
      .call('delete', `/admin/directory/districts/${DHAKA}`, { token: admin })
      .expect(409);

    expect((res.body as { errors: string[] }).errors).toEqual([
      `District ${DHAKA} has 1 city; delete them first`,
    ]);
  });

  const importFile = (csv: Buffer) =>
    store
      .call('post', '/admin/directory/import', { token: admin })
      .attach('file', csv, 'places.csv');
  const count = (name: string) => store.model(name).countDocuments().exec();

  it('imports the Bangladesh upazila file once', async () => {
    const csv = readFileSync(
      join(
        import.meta.dirname,
        '../../docs/data/bangladesh-districts-upazilas.csv',
      ),
    );

    const first = await importFile(csv).expect(200);
    const second = await importFile(csv).expect(200);

    expect(first.body).toMatchObject({
      data: { districtsAdded: 63, areasAdded: 503, rowsSkipped: 0 },
    });
    expect(second.body).toMatchObject({
      data: { districtsAdded: 0, areasAdded: 0, rowsSkipped: 503 },
    });
    expect(await count(District.name)).toBe(64);
    // And Mirpur, seeded before.
    expect(await count(City.name)).toBe(504);
  });

  it('adds each place once when the same file is imported twice at once', async () => {
    const csv = Buffer.from('District,Area\nFeni,Parshuram\nFeni,Fulgazi\n');

    const codes = await statuses([importFile(csv), importFile(csv)]);

    expect(codes[0]).toBe(200);
    expect([200, 409]).toContain(codes[1]);
    expect(await count(District.name)).toBe(2);
    expect(await count(City.name)).toBe(3);
  });
});
