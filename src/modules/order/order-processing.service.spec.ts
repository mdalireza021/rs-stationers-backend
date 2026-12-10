import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Transaction } from '../../database/transaction-runner.js';
import {
  janeAddress,
  notebookItem,
  placedOrder,
  sneakerItem,
} from '../../../test/fixtures/order.fixtures.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { Customer } from '../customer/schemas/customer.schema.js';
import { DiscountType } from '../discount/discount-type.js';
import { EmailTemplate } from '../email/email-message.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
import {
  DiscountService,
  DiscountUnavailableError,
} from '../discount/discount.service.js';
import { CashOnDeliveryPaymentMethod } from '../payment/cash-on-delivery.payment-method.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { PaymentService } from '../payment/payment.service.js';
import { ShippingResolverService } from '../shipping/shipping-resolver.service.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import type { CheckoutPlan } from './checkout-plan.js';
import {
  CART_CHANGED_ERROR,
  DISCOUNT_UNAVAILABLE_ERROR,
  ORDER_CHANGED_MESSAGE,
  OrderProcessingService,
} from './order-processing.service.js';
import { DuplicateOrderError, OrderRepository } from './order.repository.js';
import { OrderPushEvent } from '../push/order-push.js';
import { PushService } from '../push/push.service.js';
import { OrderAction } from './order-state.js';
import { OrderStatus, ShippingStatus } from './order-status.js';
import { noVariants } from '../../../test/fixtures/catalog-line.fixtures.js';

const now = new Date('2026-12-04T12:00:00Z');
const request = {
  idempotencyKey: 'checkout-0001',
  requestHash: 'request-hash-0001',
};
const session = { id: 'session' } as unknown as Transaction;
const owner = { key: 'customer:5', customerId: 5, deviceId: 'device-1' };

const insideDhaka = {
  shippingMethodId: 1,
  name: 'Standard delivery',
  description: null,
  charge: 60,
  priceVersion: 1,
};

const plan = (): CheckoutPlan => ({
  owner,
  customer: { customerId: 5, email: 'jane@example.com' } as Customer,
  lines: [
    { cartLineId: 301, item: sneakerItem() },
    { cartLineId: 302, item: notebookItem() },
  ],
  shippingAddress: janeAddress(),
  billingAddress: janeAddress(),
  shipping: { ...insideDhaka },
  freeShipping: false,
  paymentMethod: new CashOnDeliveryPaymentMethod(),
  totals: {
    subTotal: 3260,
    subTotalDiscount: 0,
    shipping: 60,
    paymentFee: 0,
    discount: 0,
    total: 3320,
  },
  discounts: [],
  customerNote: 'Please call first',
});

const welcome = {
  discountId: 2,
  name: 'Welcome tk 100 off',
  discountType: DiscountType.AssignedToOrderSubTotal,
  couponCode: 'WELCOME100',
  amount: 100,
};

/** The plan with the welcome coupon's tk 100 off the subtotal. */
const discountedPlan = (): CheckoutPlan => ({
  ...plan(),
  totals: { ...plan().totals, subTotalDiscount: 100, total: 3220 },
  discounts: [welcome],
});

const conflictOf = async (promise: Promise<unknown>) => {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ConflictException);
  return (error as ConflictException).getResponse();
};

describe('OrderProcessingService', () => {
  let service: OrderProcessingService;
  const orders = {
    nextOrderId: vi.fn(),
    create: vi.fn(),
    findByIdempotencyKey: vi.fn(),
    transition: vi.fn(),
  };
  const products = { reserveStock: vi.fn(), releaseStock: vi.fn() };
  const cart = { removeCheckedOutLines: vi.fn() };
  const discounts = {
    recordUses: vi.fn(),
    clearCoupons: vi.fn(),
    giveBackUses: vi.fn(),
  };
  const transactions = {
    run: vi.fn((work: (s: Transaction) => Promise<unknown>) => work(session)),
  };
  /** Email on: each message gets id 40, 41, ... */
  const prepareAll = (messages: object[]) =>
    Promise.resolve(messages.map((m, i) => ({ ...m, queuedEmailId: 40 + i })));
  const outbox = {
    store: { name: 'Rs Stationers', websiteUrl: null },
    storeOwnerEmail: null as string | null,
    prepare: vi.fn(prepareAll),
    save: vi.fn(),
    sendQueuedSoon: vi.fn(),
  };
  const push = { notifyOrder: vi.fn() };
  const shipping = { lock: vi.fn() };
  /** Email off: nothing is queued. */
  const emailOff = () => outbox.prepare.mockResolvedValue([]);

  beforeEach(async () => {
    vi.clearAllMocks();
    outbox.prepare.mockImplementation(prepareAll);
    shipping.lock.mockResolvedValue({ ...insideDhaka });
    orders.nextOrderId.mockResolvedValue(7);
    orders.create.mockImplementation((order: object) =>
      Promise.resolve({ ...order, createdAt: now }),
    );
    products.reserveStock.mockResolvedValue(true);
    cart.removeCheckedOutLines.mockResolvedValue(true);
    orders.findByIdempotencyKey.mockResolvedValue(null);
    discounts.recordUses.mockReset();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ...noVariants,
        OrderProcessingService,
        { provide: ShippingResolverService, useValue: shipping },
        { provide: OrderRepository, useValue: orders },
        { provide: ProductRepository, useValue: products },
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: DiscountService, useValue: discounts },
        {
          provide: PaymentService,
          useValue: new PaymentService([new CashOnDeliveryPaymentMethod()]),
        },
        { provide: EmailOutbox, useValue: outbox },
        { provide: TransactionRunner, useValue: transactions },
        { provide: PushService, useValue: push },
      ],
    }).compile();
    service = moduleRef.get(OrderProcessingService);
  });

  describe('placeOrder', () => {
    it('pushes the placed order to the customer', async () => {
      const order = await service.placeOrder(plan(), request, now);

      expect(push.notifyOrder).toHaveBeenCalledWith(
        order,
        OrderPushEvent.Placed,
      );
    });

    it('takes the stock, removes the cart lines and saves the order in one transaction', async () => {
      const order = await service.placeOrder(plan(), request, now);

      expect(transactions.run).toHaveBeenCalledTimes(1);
      expect(products.reserveStock.mock.calls).toEqual([
        [1001, '1:11|2:21', 2, session],
        [1002, null, 3, session],
      ]);
      expect(cart.removeCheckedOutLines).toHaveBeenCalledWith(
        owner,
        [
          { id: 301, quantity: 2 },
          { id: 302, quantity: 3 },
        ],
        session,
      );
      const { createdAt, updatedAt, ...input } = placedOrder({
        customerNote: 'Please call first',
      });
      expect(createdAt).toBeDefined();
      expect(updatedAt).toBeUndefined();
      expect(orders.create).toHaveBeenCalledWith(
        { ...input, shippingPriceVersion: 1, shippingBaseCharge: 60 },
        session,
      );
      expect(order).toMatchObject({
        orderId: 7,
        customOrderNumber: 'RS-000007',
        orderStatus: OrderStatus.Pending,
        paymentStatus: PaymentStatus.Pending,
      });
      expect(discounts.clearCoupons).toHaveBeenCalledWith(owner, session);
    });

    it("queues the customer's confirmation and the store's notification in the transaction", async () => {
      outbox.storeOwnerEmail = 'owner@rs.example';
      try {
        await service.placeOrder(plan(), request, now);
      } finally {
        outbox.storeOwnerEmail = null;
      }

      expect(outbox.prepare).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            template: EmailTemplate.OrderPlacedCustomer,
            to: 'jane@example.com',
            subject: 'Order RS-000007 received',
            orderId: 7,
          }),
          expect.objectContaining({
            template: EmailTemplate.OrderPlacedStoreOwner,
            to: 'owner@rs.example',
            subject: 'New order RS-000007',
          }),
        ],
        now,
      );
      expect(outbox.save).toHaveBeenCalledWith(
        [
          expect.objectContaining({ queuedEmailId: 40 }),
          expect.objectContaining({ queuedEmailId: 41 }),
        ],
        session,
      );
      // Sent right after the response, once the transaction committed.
      expect(outbox.sendQueuedSoon).toHaveBeenCalledTimes(1);
      expect(outbox.sendQueuedSoon.mock.invocationCallOrder[0]).toBeGreaterThan(
        orders.create.mock.invocationCallOrder[0],
      );
    });

    it('queues and sends no email when an order is not placed', async () => {
      products.reserveStock.mockResolvedValueOnce(false);

      await conflictOf(service.placeOrder(plan(), request, now));
      expect(outbox.save).not.toHaveBeenCalled();
      expect(outbox.sendQueuedSoon).not.toHaveBeenCalled();
    });

    it('sends nothing soon while email is off', async () => {
      emailOff();

      await service.placeOrder(plan(), request, now);
      expect(outbox.sendQueuedSoon).not.toHaveBeenCalled();
    });

    it("records the order's discount uses in the transaction", async () => {
      await service.placeOrder(discountedPlan(), request, now);

      expect(discounts.recordUses).toHaveBeenCalledWith(
        { orderId: 7, customOrderNumber: 'RS-000007', customerId: 5 },
        [{ discountId: 2, amount: 100 }],
        now,
        session,
      );
      expect(orders.create).toHaveBeenCalledWith(
        expect.objectContaining({
          orderSubTotalDiscount: 100,
          orderTotal: 3220,
          discounts: [welcome],
        }),
        session,
      );
    });

    it('places nothing when a discount can no longer be used', async () => {
      discounts.recordUses.mockRejectedValue(new DiscountUnavailableError(2));

      expect(
        await conflictOf(service.placeOrder(discountedPlan(), request, now)),
      ).toEqual({
        message: 'Your order could not be placed',
        errors: [`Welcome tk 100 off: ${DISCOUNT_UNAVAILABLE_ERROR}`],
      });
      expect(orders.create).not.toHaveBeenCalled();
    });

    it('returns the order a double tap placed when it used up the discount', async () => {
      const placed = placedOrder();
      discounts.recordUses.mockRejectedValue(new DiscountUnavailableError(2));
      orders.findByIdempotencyKey.mockResolvedValue(placed);

      await expect(
        service.placeOrder(discountedPlan(), request, now),
      ).resolves.toBe(placed);
    });

    it('places nothing when a product sold out meanwhile', async () => {
      products.reserveStock
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      expect(
        await conflictOf(service.placeOrder(plan(), request, now)),
      ).toEqual({
        message: 'Your order could not be placed',
        errors: ['A5 Spiral Notebook: there is no longer enough in stock'],
      });
      expect(cart.removeCheckedOutLines).not.toHaveBeenCalled();
      expect(orders.create).not.toHaveBeenCalled();
    });

    it('places nothing when the cart changed meanwhile', async () => {
      cart.removeCheckedOutLines.mockResolvedValue(false);

      expect(
        await conflictOf(service.placeOrder(plan(), request, now)),
      ).toEqual({
        message: 'Your order could not be placed',
        errors: [CART_CHANGED_ERROR],
      });
      expect(orders.create).not.toHaveBeenCalled();
      expect(orders.findByIdempotencyKey).toHaveBeenCalledWith(
        'customer:5',
        'checkout-0001',
      );
    });

    it.each([
      [
        'took the cart lines',
        () => cart.removeCheckedOutLines.mockResolvedValue(false),
      ],
      [
        'took the last of the stock',
        () => products.reserveStock.mockResolvedValue(false),
      ],
    ])(
      'returns the order a double tap with the same key placed, when it %s',
      async (_, arrange) => {
        const placed = placedOrder();
        arrange();
        orders.findByIdempotencyKey.mockResolvedValue(placed);

        await expect(service.placeOrder(plan(), request, now)).resolves.toBe(
          placed,
        );
        expect(orders.create).not.toHaveBeenCalled();
      },
    );

    it('returns the order a concurrent retry with the same key placed', async () => {
      const placed = placedOrder();
      orders.create.mockRejectedValue(new DuplicateOrderError());
      orders.findByIdempotencyKey.mockResolvedValue(placed);

      await expect(service.placeOrder(plan(), request, now)).resolves.toBe(
        placed,
      );
      expect(orders.findByIdempotencyKey).toHaveBeenCalledWith(
        'customer:5',
        'checkout-0001',
      );
    });

    it('refuses when a concurrent request placed another body with the key', async () => {
      orders.create.mockRejectedValue(new DuplicateOrderError());
      orders.findByIdempotencyKey.mockResolvedValue(
        placedOrder({ requestHash: 'another-body' }),
      );

      await expect(
        service.placeOrder(plan(), request, now),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });

  describe('apply', () => {
    it('saves an allowed change only if the order is still as it was read', async () => {
      // With email off, shipping changes one document: no transaction.
      emailOff();
      const updated = placedOrder({ shippingStatus: ShippingStatus.Shipped });
      orders.transition.mockResolvedValue(updated);

      await expect(
        service.apply(
          placedOrder({ orderStatus: OrderStatus.Processing }),
          OrderAction.Ship,
          { byCustomer: false },
          now,
        ),
      ).resolves.toBe(updated);
      expect(orders.transition).toHaveBeenCalledWith(
        7,
        {
          orderStatus: OrderStatus.Processing,
          paymentStatus: PaymentStatus.Pending,
          shippingStatus: ShippingStatus.NotYetShipped,
        },
        expect.objectContaining({
          state: {
            orderStatus: OrderStatus.Processing,
            paymentStatus: PaymentStatus.Pending,
            shippingStatus: ShippingStatus.Shipped,
          },
          timestamps: { shippedAt: now },
        }),
        {
          note: 'The order has been shipped',
          displayToCustomer: false,
          createdAt: now,
        },
      );
      expect(transactions.run).not.toHaveBeenCalled();
    });

    it("queues the customer's email in the same transaction as the change", async () => {
      orders.transition.mockResolvedValue(
        placedOrder({ shippingStatus: ShippingStatus.Shipped }),
      );

      await service.apply(
        placedOrder({ orderStatus: OrderStatus.Processing }),
        OrderAction.Ship,
        { byCustomer: false },
        now,
      );
      expect(outbox.prepare).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            template: EmailTemplate.OrderShipped,
            to: 'jane@example.com',
            subject: 'Order RS-000007 has shipped',
          }),
        ],
        now,
      );
      expect(transactions.run).toHaveBeenCalledTimes(1);
      expect(orders.transition).toHaveBeenCalledWith(
        7,
        expect.anything(),
        expect.anything(),
        expect.anything(),
        session,
      );
      expect(outbox.save).toHaveBeenCalledWith(
        [expect.objectContaining({ queuedEmailId: 40 })],
        session,
      );
      expect(outbox.sendQueuedSoon).toHaveBeenCalledTimes(1);
      expect(products.releaseStock).not.toHaveBeenCalled();
    });

    it('queues no email when another request changed the order first', async () => {
      orders.transition.mockResolvedValue(null);

      await conflictOf(
        service.apply(
          placedOrder(),
          OrderAction.Cancel,
          { byCustomer: true },
          now,
        ),
      );
      expect(outbox.save).not.toHaveBeenCalled();
      expect(outbox.sendQueuedSoon).not.toHaveBeenCalled();
      expect(products.releaseStock).not.toHaveBeenCalled();
    });

    it('sends no email for processing or marking paid', async () => {
      orders.transition.mockResolvedValue(placedOrder());

      await service.apply(
        placedOrder({ orderStatus: OrderStatus.Confirmed }),
        OrderAction.Process,
        { byCustomer: false },
        now,
      );
      expect(outbox.prepare).toHaveBeenCalledWith([], now);
      expect(transactions.run).not.toHaveBeenCalled();
      expect(outbox.sendQueuedSoon).not.toHaveBeenCalled();
    });

    it('collects cash on delivery when delivering', async () => {
      orders.transition.mockResolvedValue(placedOrder());
      const shipped = placedOrder({
        orderStatus: OrderStatus.Processing,
        shippingStatus: ShippingStatus.Shipped,
      });

      await service.apply(
        shipped,
        OrderAction.Deliver,
        { byCustomer: false },
        now,
      );
      expect(orders.transition).toHaveBeenCalledWith(
        7,
        expect.anything(),
        expect.objectContaining({
          state: {
            orderStatus: OrderStatus.Complete,
            paymentStatus: PaymentStatus.Paid,
            shippingStatus: ShippingStatus.Delivered,
          },
        }),
        expect.anything(),
        session,
      );
      expect(outbox.save).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            template: EmailTemplate.OrderDelivered,
            subject: 'Order RS-000007 has been delivered',
          }),
        ],
        session,
      );
    });

    it('cancels and puts the stock back in one transaction', async () => {
      orders.transition.mockResolvedValue(
        placedOrder({ orderStatus: OrderStatus.Cancelled }),
      );

      await service.apply(
        placedOrder(),
        OrderAction.Cancel,
        { byCustomer: true },
        now,
      );
      expect(transactions.run).toHaveBeenCalledTimes(1);
      expect(orders.transition).toHaveBeenCalledWith(
        7,
        expect.anything(),
        expect.objectContaining({ timestamps: { cancelledAt: now } }),
        expect.objectContaining({ note: 'The customer cancelled the order' }),
        session,
      );
      expect(products.releaseStock.mock.calls).toEqual([
        [1001, '1:11|2:21', 2, session],
        [1002, null, 3, session],
      ]);
      expect(discounts.giveBackUses).toHaveBeenCalledWith(7, session);
    });

    it('puts back the stock of the items as saved, not as read', async () => {
      // An administrator edited the order after it was read.
      orders.transition.mockResolvedValue(
        placedOrder({
          orderStatus: OrderStatus.Cancelled,
          items: [notebookItem({ quantity: 5, subTotal: 600 })],
        }),
      );

      await service.apply(
        placedOrder(),
        OrderAction.Cancel,
        { byCustomer: false },
        now,
      );

      expect(products.releaseStock.mock.calls).toEqual([
        [1002, null, 5, session],
      ]);
    });

    it('refuses what the order state does not allow, changing nothing', async () => {
      const shipped = placedOrder({ shippingStatus: ShippingStatus.Shipped });

      expect(
        await conflictOf(
          service.apply(
            shipped,
            OrderAction.Cancel,
            { byCustomer: false },
            now,
          ),
        ),
      ).toEqual({
        message: 'The order cannot be cancelled',
        errors: ['A shipped order cannot be cancelled'],
      });
      expect(orders.transition).not.toHaveBeenCalled();
    });

    it('refuses when another request changed the order first', async () => {
      orders.transition.mockResolvedValue(null);

      expect(
        await conflictOf(
          service.apply(
            placedOrder(),
            OrderAction.Cancel,
            { byCustomer: false },
            now,
          ),
        ),
      ).toMatchObject({ message: ORDER_CHANGED_MESSAGE });
      // The stock and discount uses go back only with the status change.
      expect(products.releaseStock).not.toHaveBeenCalled();
      expect(discounts.giveBackUses).not.toHaveBeenCalled();
    });

    it('pushes the update to the customer after saving it', async () => {
      const shipped = placedOrder({ shippingStatus: ShippingStatus.Shipped });
      orders.transition.mockResolvedValue(shipped);

      await service.apply(
        placedOrder({ orderStatus: OrderStatus.Processing }),
        OrderAction.Ship,
        { byCustomer: false },
        now,
      );

      expect(push.notifyOrder).toHaveBeenCalledWith(
        shipped,
        OrderPushEvent.Shipped,
      );
    });

    it('pushes nothing when another request changed the order first', async () => {
      orders.transition.mockResolvedValue(null);

      await expect(
        service.apply(
          placedOrder({ orderStatus: OrderStatus.Processing }),
          OrderAction.Ship,
          { byCustomer: false },
          now,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(push.notifyOrder).not.toHaveBeenCalled();
    });

    it('pushes nothing for marking an order paid', async () => {
      emailOff();
      orders.transition.mockResolvedValue(
        placedOrder({ paymentStatus: PaymentStatus.Paid }),
      );

      await service.apply(
        placedOrder({ orderStatus: OrderStatus.Processing }),
        OrderAction.MarkPaid,
        { byCustomer: false },
        now,
      );

      expect(push.notifyOrder).not.toHaveBeenCalled();
    });
  });

  describe('shipping at the moment of placing', () => {
    it.each([
      [{ priceVersion: 2 }, 'SHIPPING_PRICE_CHANGED'],
      [{ shippingMethodId: 2 }, 'SHIPPING_METHOD_CHANGED'],
    ])('places nothing when shipping became %o', async (change, code) => {
      shipping.lock.mockResolvedValue({ ...insideDhaka, ...change });

      await expect(
        service.placeOrder(plan(), request, now),
      ).rejects.toMatchObject({ status: 409, response: { code } });
      expect(products.reserveStock).not.toHaveBeenCalled();
      expect(orders.create).not.toHaveBeenCalled();
    });

    it('locks the delivery district and saves the price snapshot', async () => {
      await service.placeOrder(plan(), request, now);

      expect(shipping.lock).toHaveBeenCalledWith(
        janeAddress().districtId,
        session,
      );
      expect(orders.create).toHaveBeenCalledWith(
        expect.objectContaining({
          shippingPriceVersion: 1,
          shippingBaseCharge: 60,
        }),
        session,
      );
    });
  });
});
