import type { QueryFilter } from 'mongoose';
import { CustomerRepository } from '../../src/modules/customer/customer.repository.js';
import { Customer } from '../../src/modules/customer/schemas/customer.schema.js';
import { OrderStatus } from '../../src/modules/order/order-status.js';
import { Order } from '../../src/modules/order/schemas/order.schema.js';
import { TestApp } from './support/test-app.js';

/** Every stage of a query plan, outermost first. */
function stagesOf(plan: unknown): Record<string, unknown>[] {
  if (Array.isArray(plan)) return plan.flatMap(stagesOf);
  if (typeof plan !== 'object' || plan === null) return [];
  const stage = plan as Record<string, unknown>;
  return [
    ...(typeof stage.stage === 'string' ? [stage] : []),
    ...stagesOf(stage.inputStage),
    ...stagesOf(stage.inputStages),
    ...stagesOf(stage.queryPlan),
  ];
}

interface ProfiledQuery {
  op: string;
  planSummary: string;
}

describe('Query plans against MongoDB', () => {
  let store: TestApp;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  beforeEach(async () => {
    await store.clear();
  });

  /** The plans MongoDB used for the queries `work` sent to `collection`. */
  const profile = async (
    collection: string,
    work: () => Promise<unknown>,
  ): Promise<ProfiledQuery[]> => {
    const db = store.connection.db;
    if (!db) throw new Error('Not connected');
    await db.command({ profile: 2 });
    try {
      await work();
    } finally {
      await db.command({ profile: 0 });
    }
    const queries = await db
      .collection<ProfiledQuery>('system.profile')
      .find({
        ns: `${db.databaseName}.${collection}`,
        planSummary: { $exists: true },
      })
      .project<ProfiledQuery>({ _id: 0, op: 1, planSummary: 1 })
      .toArray();
    await db.collection('system.profile').drop();
    return queries;
  };

  it('finds customers by email and phone through their partial indexes', async () => {
    const customers = store.model<Customer>(Customer.name);
    await customers.createIndexes();
    await customers.insertMany(
      Array.from({ length: 40 }, (_, i) => ({
        customerId: 9000 + i,
        email: `shopper${i}@example.com`,
        phone: `0171000${String(i).padStart(4, '0')}`,
      })),
    );
    const repository = store.app.get(CustomerRepository);
    const now = new Date();

    const queries = await profile('customers', async () => {
      await repository.reserveLoginAttempt(
        { email: 'shopper1@example.com' },
        now,
      );
      // Unknown: the attempt finds no one, then the lockout check runs.
      await repository.reserveLoginAttempt(
        { email: 'nobody@example.com' },
        now,
      );
      await repository.findTakenContactField({
        email: 'new@example.com',
        phone: '01710000007',
      });
      await repository.startPasswordRecovery(
        { email: 'shopper3@example.com' },
        'token-hash',
        new Date(now.getTime() + 60_000),
        now,
        0,
      );
      await repository.addRole('shopper4@example.com', 'Administrators');
      await repository.findAdminPage(
        { text: 'Shopper5@' },
        { pageNumber: 1, pageSize: 10 },
      );
    });

    // Two sign-in attempts and a lockout check, two contact checks, one
    // recovery, one role and the admin page with its count.
    expect(queries).toHaveLength(9);
    for (const query of queries) {
      expect(query.planSummary).toMatch(
        /^(EXPRESS_)?IXSCAN \{ (email|phone): 1 \}/,
      );
    }
  });

  it.each<[string, QueryFilter<Order>]>([
    ['every order', {}],
    ["a customer's orders", { customerId: 5 }],
    ['orders by status', { orderStatus: OrderStatus.Pending }],
  ])(
    'lists %s newest first from an index, without sorting',
    async (_, filter) => {
      const orders = store.model<Order>(Order.name);
      await orders.createIndexes();

      const explained = (await orders
        .find(filter)
        .sort({ createdAt: -1, orderId: -1 })
        .limit(10)
        .explain('queryPlanner')) as unknown as {
        queryPlanner: { winningPlan: unknown };
      };
      const stages = stagesOf(explained.queryPlanner.winningPlan);

      expect(stages.map((stage) => stage.stage)).not.toContain('SORT');
      expect(stages).toContainEqual(
        expect.objectContaining({
          stage: 'IXSCAN',
          keyPattern: expect.objectContaining({
            createdAt: -1,
            orderId: -1,
          }) as unknown,
        }),
      );
    },
  );
});
