import { INDEXED_MODELS } from '../../src/scripts/indexed-models.js';
import { TestApp } from './support/test-app.js';

interface IndexInfo {
  name: string;
  key: Record<string, unknown>;
  expireAfterSeconds?: number;
}

describe('MongoDB indexes', () => {
  let store: TestApp;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  it.each(INDEXED_MODELS)(
    'builds every index the %s schema declares',
    async (name) => {
      const model = store.model<unknown>(name);
      await model.createIndexes();
      // Nothing declared is missing, and nothing built is undeclared.
      await expect(model.diffIndexes()).resolves.toEqual({
        toDrop: [],
        toCreate: [],
      });
    },
  );

  it.each([
    ['revoked_tokens', 'expiresAt'],
    ['shopping_cart_items', 'expiresAt'],
    ['cart_states', 'expiresAt'],
    ['rate_limits', 'expiresAt'],
    ['activity_log', 'createdAt'],
    ['queued_emails', 'sentAt'],
  ])('expires %s documents by %s', async (collection, field) => {
    const indexes = (await store.connection
      .collection(collection)
      .indexes()) as IndexInfo[];
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { [field]: 1 },
        expireAfterSeconds: expect.any(Number) as number,
      }),
    );
  });
});
