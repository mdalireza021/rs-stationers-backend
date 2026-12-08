import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { mongo } from 'mongoose';
import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import { IdSequenceService } from '../../database/id-sequence.service.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { DuplicateOrderError, OrderRepository } from './order.repository.js';
import { OrderStatus, ShippingStatus } from './order-status.js';
import { Order } from './schemas/order.schema.js';

const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
const lean = <T>(value: T) => ({ lean: () => exec(value) });

describe('OrderRepository', () => {
  const model = {
    create: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    estimatedDocumentCount: vi.fn(),
    findOneAndUpdate: vi.fn(),
  };
  const ids = { next: vi.fn() };
  let repository: OrderRepository;

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        OrderRepository,
        { provide: getModelToken(Order.name), useValue: model },
        { provide: IdSequenceService, useValue: ids },
      ],
    }).compile();
    repository = moduleRef.get(OrderRepository);
  });

  it('takes order ids from the orderId sequence', async () => {
    ids.next.mockResolvedValue(7);
    await expect(repository.nextOrderId()).resolves.toBe(7);
    expect(ids.next).toHaveBeenCalledWith('orderId');
  });

  it('saves an order in the session, and reports a reused idempotency key', async () => {
    const { createdAt, ...input } = placedOrder();
    const session = { id: 'session' } as never;
    model.create.mockResolvedValue([
      { toObject: () => ({ ...input, createdAt }) },
    ]);

    await expect(repository.create(input, session)).resolves.toMatchObject({
      orderId: 7,
    });
    expect(model.create).toHaveBeenCalledWith([input], { session });

    model.create.mockRejectedValue(
      new mongo.MongoServerError({
        message: 'E11000 duplicate key',
        code: 11000,
        keyPattern: { ownerKey: 1, idempotencyKey: 1 },
      }),
    );
    await expect(repository.create(input)).rejects.toBeInstanceOf(
      DuplicateOrderError,
    );
  });

  it('changes an order only if it is still in the state it was read in', async () => {
    const shippedAt = new Date('2026-12-05T09:00:00Z');
    const note = {
      note: 'The order has been shipped',
      displayToCustomer: false,
      createdAt: shippedAt,
    };
    model.findOneAndUpdate.mockReturnValue(lean(null));
    const from = {
      orderStatus: OrderStatus.Pending,
      paymentStatus: PaymentStatus.Pending,
      shippingStatus: ShippingStatus.NotYetShipped,
    };

    await expect(
      repository.transition(
        7,
        from,
        {
          state: {
            ...from,
            orderStatus: OrderStatus.Processing,
            shippingStatus: ShippingStatus.Shipped,
          },
          timestamps: { shippedAt },
        },
        note,
      ),
    ).resolves.toBeNull();
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { orderId: 7, ...from },
      {
        $set: {
          orderStatus: OrderStatus.Processing,
          paymentStatus: PaymentStatus.Pending,
          shippingStatus: ShippingStatus.Shipped,
          shippedAt,
        },
        $push: { notes: note },
      },
      { returnDocument: 'after', session: undefined },
    );
  });

  it('adds a note only while the order has fewer than 100', async () => {
    model.findOneAndUpdate.mockReturnValue(lean(null));
    const note = {
      note: 'Called the customer',
      displayToCustomer: false,
      createdAt: new Date('2026-12-04T12:00:00Z'),
    };

    await expect(repository.addNote(7, note)).resolves.toBeNull();
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { orderId: 7, 'notes.99': { $exists: false } },
      { $push: { notes: note } },
      { returnDocument: 'after' },
    );
  });

  it('filters the admin list, searching order numbers, emails and phones literally', async () => {
    const chain = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    };
    model.find.mockReturnValue(chain);
    model.countDocuments.mockReturnValue(exec(0));
    const createdFrom = new Date('2026-12-01T00:00:00Z');

    await repository.findAdminPage(
      {
        orderStatus: OrderStatus.Pending,
        customerId: 5,
        createdFrom,
        q: '+880',
      },
      { pageNumber: 2, pageSize: 10 },
    );
    const text = /\+880/i;
    expect(model.find).toHaveBeenCalledWith({
      orderStatus: OrderStatus.Pending,
      customerId: 5,
      createdAt: { $gte: createdFrom },
      $or: [
        { customOrderNumber: text },
        { customerEmail: text },
        { 'shippingAddress.phone': text },
      ],
    });
    expect(chain.sort).toHaveBeenCalledWith({ createdAt: -1, orderId: -1 });
    expect(chain.skip).toHaveBeenCalledWith(10);
    expect(chain.limit).toHaveBeenCalledWith(10);
    expect(model.estimatedDocumentCount).not.toHaveBeenCalled();
  });

  it('counts every order from the collection when nothing filters the list', async () => {
    const chain = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    };
    model.find.mockReturnValue(chain);
    model.estimatedDocumentCount.mockReturnValue(exec(1234));

    await expect(
      repository.findAdminPage({}, { pageNumber: 1, pageSize: 10 }),
    ).resolves.toEqual({ items: [], totalCount: 1234 });
    expect(model.find).toHaveBeenCalledWith({});
    expect(model.countDocuments).not.toHaveBeenCalled();
  });
});
