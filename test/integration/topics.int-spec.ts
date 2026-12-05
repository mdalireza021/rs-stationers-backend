import { TopicAdminService } from '../../src/modules/topic/topic-admin.service.js';
import { ok, statuses, TestApp } from './support/test-app.js';

/** Topics against MongoDB: unique system names and seNames under racing creates. */
describe('Topics against MongoDB', () => {
  let store: TestApp;
  let admin: string;

  const create = (body: object) =>
    store.call('post', '/admin/topics', { token: admin }).send(body);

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

  it('saves one of two topics with the same system name, ignoring case', async () => {
    const codes = await statuses([
      create({ systemName: 'Help', title: 'Help' }),
      create({ systemName: 'HELP', title: 'Help desk' }),
    ]);
    expect([...codes].sort()).toEqual([201, 409]);
  });

  it('gives two topics with the same title their own seNames', async () => {
    const responses = await Promise.all([
      create({ systemName: 'One', title: 'Help' }),
      create({ systemName: 'Two', title: 'Help' }),
      create({ systemName: 'Three', title: 'Help' }),
    ]);
    expect(responses.map((res) => res.status)).toEqual([201, 201, 201]);
    const seNames = responses.map(
      (res) => (res.body as { data: { seName: string } }).data.seName,
    );
    expect([...seNames].sort()).toEqual(['help', 'help-2', 'help-3']);
  });

  it('seeds the system topics once and finds them by system name in any case', async () => {
    const topics = store.app.get(TopicAdminService);
    const [first, second] = await Promise.all([
      topics.insertMissingDefaults(),
      topics.insertMissingDefaults(),
    ]);
    expect([...first, ...second].sort()).toEqual([
      'AboutUs',
      'ConditionsOfUse',
      'PrivacyInfo',
      'ReturnPolicy',
      'ShippingInfo',
    ]);

    const res = await store.call('get', '/topics/aboutus').expect(ok);
    expect(res.body).toMatchObject({
      Data: { SystemName: 'AboutUs', SeName: 'about-us' },
    });
    const menu = await store.call('get', '/topics').expect(ok);
    expect((menu.body as { Data: unknown[] }).Data).toHaveLength(5);
  });
});
