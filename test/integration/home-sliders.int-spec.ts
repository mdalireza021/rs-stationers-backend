import { SliderLinkType } from '../../src/modules/home/home-slider-link.js';
import { homeSliders } from '../../src/database/schema/content.js';
import { eraser } from '../fixtures/catalog.fixtures.js';
import { ok, TestApp } from './support/test-app.js';

const DAY = 24 * 60 * 60 * 1000;

/** The home page slider against MongoDB: its dates and links. */
describe('Home page slider against MongoDB', () => {
  let store: TestApp;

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

  it('shows the published slides of now whose item customers can see', async () => {
    const admin = await store.admin(9);
    await store.insertProducts(eraser());
    const now = Date.now();
    const create = (body: object) =>
      store
        .call('post', '/admin/home-sliders', { token: admin })
        .send({ pictureUrl: 'https://cdn.test/a.jpg', ...body })
        .expect(201);

    await create({ title: 'Eraser', linkType: 'Product', entityId: 1003 });
    await create({
      title: 'This week',
      startDate: new Date(now - DAY).toISOString(),
      endDate: new Date(now + DAY).toISOString(),
    });
    await create({
      title: 'Later',
      startDate: new Date(now + DAY).toISOString(),
    });
    await create({
      title: 'Ended',
      endDate: new Date(now - DAY).toISOString(),
    });
    // Saved before the dates existed: no startDate or endDate at all.
    await store.db.insert(homeSliders).values({
      sliderId: 99,
      pictureUrl: 'https://cdn.test/old.jpg',
      linkType: SliderLinkType.None,
      published: true,
      displayOrder: 5,
    });

    const res = await store.call('get', '/home/sliders').expect(ok);
    const titles = (
      res.body as { Data: { Sliders: { Title: string | null }[] } }
    ).Data.Sliders.map((slide) => slide.Title);
    expect(titles).toEqual(['Eraser', 'This week', null]);
  });
});
