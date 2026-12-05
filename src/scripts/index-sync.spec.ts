import {
  type IndexSyncTarget,
  indexSyncSummary,
  syncIndexesOf,
} from './index-sync.js';

/** A model of `collection` whose indexes are `names`. */
function fakeModel(collection: string, names: string[]) {
  const indexes = [...names];
  return {
    createIndexes: vi.fn(() => Promise.resolve()),
    listIndexes: vi.fn(() =>
      Promise.resolve(indexes.map((name) => ({ name }))),
    ),
    collection: {
      collectionName: collection,
      dropIndex: vi.fn((name: string) => {
        indexes.splice(indexes.indexOf(name), 1);
        return Promise.resolve();
      }),
    },
  };
}

const target = (model: ReturnType<typeof fakeModel>, extra = {}) =>
  ({ model, ...extra }) as unknown as IndexSyncTarget;

describe('syncIndexesOf', () => {
  const logger = { log: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('readies, builds, then drops the indexes newer ones replaced', async () => {
    const order: string[] = [];
    const orders = fakeModel('orders', [
      '_id_',
      'createdAt_-1',
      'createdAt_-1_orderId_-1',
    ]);
    orders.createIndexes.mockImplementation(() => {
      order.push('build');
      return Promise.resolve();
    });
    const prepare = vi.fn(() => {
      order.push('prepare');
      return Promise.resolve();
    });

    await expect(
      syncIndexesOf(
        [
          target(orders, {
            prepare,
            replaced: ['createdAt_-1', 'customerId_1_createdAt_-1'],
          }),
        ],
        logger,
      ),
    ).resolves.toEqual([
      { collection: 'orders', indexes: ['_id_', 'createdAt_-1_orderId_-1'] },
    ]);
    expect(order).toEqual(['prepare', 'build']);
    // Only a replaced index that exists is dropped.
    expect(orders.collection.dropIndex.mock.calls).toEqual([['createdAt_-1']]);
  });

  it('goes on past a collection that fails', async () => {
    const carts = fakeModel('shopping_cart_items', ['_id_']);
    carts.createIndexes.mockRejectedValue(
      new Error('E11000 duplicate key error'),
    );
    const emails = fakeModel('queued_emails', ['_id_', 'sentAt_1']);

    const results = await syncIndexesOf(
      [target(carts), target(emails)],
      logger,
    );

    expect(results).toEqual([
      {
        collection: 'shopping_cart_items',
        error: 'E11000 duplicate key error',
      },
      { collection: 'queued_emails', indexes: ['_id_', 'sentAt_1'] },
    ]);
    expect(logger.error).toHaveBeenCalledWith(
      'shopping_cart_items: E11000 duplicate key error',
    );
    expect(indexSyncSummary(results)).toBe(
      'Indexes failed on 1 of 2 collections: shopping_cart_items',
    );
  });

  it('says when every collection is in place', () => {
    expect(
      indexSyncSummary([{ collection: 'orders', indexes: ['_id_'] }]),
    ).toBe('Indexes are in place on all 1 collections');
  });
});
