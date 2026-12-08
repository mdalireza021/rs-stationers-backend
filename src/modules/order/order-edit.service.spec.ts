import { ADDRESS_SETTINGS } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ClientSession } from 'mongoose';
import {
  eraser,
  notebook,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import {
  notebookItem,
  placedOrder,
  sneakerItem,
} from '../../../test/fixtures/order.fixtures.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { DirectoryService } from '../directory/directory.service.js';
import { DiscountCalculator } from '../discount/discount-engine.js';
import { DiscountService } from '../discount/discount.service.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { ShippingService } from '../shipping/shipping.service.js';
import {
  AdminOrderAddressesFormDto,
  AdminOrderItemsFormDto,
} from './dto/admin-order.dto.js';
import { OrderEditService } from './order-edit.service.js';
import { ShippingStatus } from './order-status.js';
import { OrderRepository } from './order.repository.js';
import type { Order } from './schemas/order.schema.js';

const now = new Date('2026-12-05T10:00:00Z');
const read = new Date('2026-12-04T12:00:00Z');
const session = {} as ClientSession;
const SNEAKER = [
  { attributeId: 1, valueIds: [11] },
  { attributeId: 2, valueIds: [21] },
];

const order = (change: Partial<Order> = {}): Order =>
  placedOrder({ updatedAt: read, ...change });
const itemsForm = (
  values: Partial<AdminOrderItemsFormDto>,
): AdminOrderItemsFormDto =>
  Object.assign(new AdminOrderItemsFormDto(), { updatedAt: read, ...values });
const addressesForm = (
  values: Partial<AdminOrderAddressesFormDto>,
): AdminOrderAddressesFormDto =>
  Object.assign(new AdminOrderAddressesFormDto(), {
    updatedAt: read,
    ...values,
  });

describe('OrderEditService', () => {
  let service: OrderEditService;
  const orders = {
    findById: vi.fn(),
    applyEdit: vi.fn<OrderRepository['applyEdit']>(),
  };
  const products = {
    findPublishedByIds: vi.fn(),
    reserveStock: vi.fn(),
    releaseStock: vi.fn(),
  };
  const discounts = { forOrderEdit: vi.fn() };
  const customers = { findByCustomerId: vi.fn() };
  const shipping = { getOptions: vi.fn() };
  const directory = { names: vi.fn(), addressChoices: vi.fn() };
  const transactions = {
    run: vi.fn((work: (s: ClientSession) => Promise<unknown>) => work(session)),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    orders.findById.mockResolvedValue(order());
    orders.applyEdit.mockImplementation((_id, _at, fields) =>
      Promise.resolve({ ...order(), ...fields, updatedAt: now }),
    );
    products.findPublishedByIds.mockResolvedValue([
      sneaker(),
      notebook(),
      eraser(),
    ]);
    products.reserveStock.mockResolvedValue(true);
    discounts.forOrderEdit.mockResolvedValue(DiscountCalculator.NONE);
    customers.findByCustomerId.mockResolvedValue({
      customerId: 5,
      roles: ['Registered'],
    });
    directory.names.mockResolvedValue({
      districts: new Map([[14, 'Dhaka']]),
      cities: new Map([[6, 'Mirpur']]),
    });
    directory.addressChoices.mockResolvedValue({
      districts: [{ id: 14, name: 'Dhaka' }],
      cities: [{ id: 6, name: 'Mirpur' }],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrderEditService,
        ProductVariantResolver,
        { provide: OrderRepository, useValue: orders },
        { provide: ProductRepository, useValue: products },
        { provide: DiscountService, useValue: discounts },
        { provide: CustomerRepository, useValue: customers },
        { provide: ShippingService, useValue: shipping },
        { provide: DirectoryService, useValue: directory },
        { provide: TransactionRunner, useValue: transactions },
        {
          provide: SettingsService,
          useValue: {
            getAddressSettings: () =>
              Promise.resolve({ ...ADDRESS_SETTINGS.defaults }),
          },
        },
      ],
    }).compile();
    service = moduleRef.get(OrderEditService);
  });

  describe('editItems', () => {
    it('keeps items, prices new lines now and moves the stock in one transaction', async () => {
      const edited = await service.editItems(
        7,
        itemsForm({
          items: [
            { productId: 1001, attributes: SNEAKER, quantity: 1 },
            { productId: 1003, quantity: 2 },
          ],
          note: 'Asked by phone',
          displayNoteToCustomer: true,
        }),
        now,
      );

      expect(discounts.forOrderEdit).toHaveBeenCalledWith(
        { customerId: 5, roles: ['Registered'] },
        now,
      );
      const [orderId, at, fields, notes, inSession] =
        orders.applyEdit.mock.calls[0];
      expect([orderId, at, inSession]).toEqual([7, read, session]);
      expect(fields).toEqual({
        items: [
          { ...sneakerItem(), quantity: 1, subTotal: 1450, discount: 0 },
          expect.objectContaining({
            productId: 1003,
            productName: 'Dust-Free Eraser',
            sku: 'ER-DF',
            stockKey: null,
            quantity: 2,
            unitPrice: 15,
            subTotal: 30,
          }),
        ],
        orderSubtotal: 1480,
        orderSubTotalDiscount: 0,
        orderShipping: 60,
        orderDiscount: 0,
        orderTotal: 1540,
      });
      expect(notes).toEqual([
        {
          note: 'The order was edited: Classic Canvas Sneaker (Color: Red; Size: M): quantity 2 → 1; Dust-Free Eraser: added 2 at tk 15.00; A5 Spiral Notebook (Pages: 100 pages): removed 3. Total tk 3,320.00 → tk 1,540.00',
          displayToCustomer: false,
          createdAt: now,
        },
        { note: 'Asked by phone', displayToCustomer: true, createdAt: now },
      ]);
      expect(products.releaseStock.mock.calls).toEqual([
        [1001, '1:11|2:21', 1, session],
        [1002, null, 3, session],
      ]);
      expect(products.reserveStock.mock.calls).toEqual([
        [1003, null, 2, session],
      ]);
      expect(edited).toMatchObject({ orderTotal: 1540, editable: true });
    });

    it('refuses a missing, uneditable or changed order', async () => {
      const form = itemsForm({ items: [{ productId: 1003, quantity: 1 }] });

      orders.findById.mockResolvedValueOnce(null);
      await expect(service.editItems(7, form, now)).rejects.toThrow(
        NotFoundException,
      );

      orders.findById.mockResolvedValueOnce(
        order({ shippingStatus: ShippingStatus.Shipped }),
      );
      await expect(service.editItems(7, form, now)).rejects.toMatchObject({
        response: { errors: ['A shipped order cannot be edited'] },
      });

      orders.findById.mockResolvedValueOnce(
        order({ paymentStatus: PaymentStatus.Paid }),
      );
      await expect(service.editItems(7, form, now)).rejects.toThrow(
        ConflictException,
      );

      orders.findById.mockResolvedValueOnce(
        order({ updatedAt: new Date('2026-12-04T12:00:01Z') }),
      );
      await expect(service.editItems(7, form, now)).rejects.toMatchObject({
        response: { message: 'The order has changed' },
      });
      expect(orders.applyEdit).not.toHaveBeenCalled();
    });

    it('throws inside the transaction, undoing the stock, when another edit saved first', async () => {
      orders.applyEdit.mockResolvedValueOnce(null);

      await expect(
        service.editItems(
          7,
          itemsForm({ items: [{ productId: 1003, quantity: 1 }] }),
          now,
        ),
      ).rejects.toMatchObject({
        response: { message: 'The order has changed' },
      });
      expect(transactions.run).toHaveBeenCalledTimes(1);
      expect(products.reserveStock).toHaveBeenCalledWith(
        1003,
        null,
        1,
        session,
      );
    });

    it('refuses an edit the stock cannot cover, inside the transaction', async () => {
      products.reserveStock.mockResolvedValueOnce(false);

      await expect(
        service.editItems(
          7,
          itemsForm({
            items: [
              { productId: 1001, attributes: SNEAKER, quantity: 2 },
              {
                productId: 1002,
                attributes: [{ attributeId: 1, valueIds: [11] }],
                quantity: 9,
              },
            ],
          }),
          now,
        ),
      ).rejects.toMatchObject({
        response: {
          message: 'Not enough stock',
          errors: [
            'A5 Spiral Notebook (Pages: 100 pages): not 6 more in stock',
          ],
        },
      });
      expect(products.releaseStock).not.toHaveBeenCalled();
      expect(orders.applyEdit).not.toHaveBeenCalled();
    });

    it('refuses repeated lines, products not for sale and unknown values', async () => {
      products.findPublishedByIds.mockResolvedValue([sneaker()]);

      await expect(
        service.editItems(
          7,
          itemsForm({
            items: [
              { productId: 1003, quantity: 1 },
              { productId: 1003, attributes: [], quantity: 2 },
            ],
          }),
          now,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.editItems(
          7,
          itemsForm({
            items: [
              { productId: 1003, quantity: 1 },
              {
                productId: 1001,
                attributes: [
                  { attributeId: 1, valueIds: [13] },
                  { attributeId: 2, valueIds: [99] },
                ],
                quantity: 1,
              },
            ],
          }),
          now,
        ),
      ).rejects.toMatchObject({
        response: {
          errors: [
            'items[0].productId: product 1003 is not for sale',
            expect.stringMatching(/^items\[1\]\.attributes: /),
          ],
        },
      });
    });

    it('prices shipping again only when asked, with the order method', async () => {
      shipping.getOptions.mockResolvedValue({
        options: [{ shippingMethodId: 1, name: 'Standard delivery', rate: 80 }],
        freeShipping: false,
        amountToFreeShipping: null,
      });
      const items = [{ productId: 1003, quantity: 2 }];

      await service.editItems(
        7,
        itemsForm({ items, recalculateShipping: true }),
        now,
      );
      expect(shipping.getOptions).toHaveBeenCalledWith({
        items: [{ isFreeShipping: false }],
        subTotal: 30,
        districtId: 14,
        cityId: 6,
      });
      expect(orders.applyEdit.mock.calls[0][2]).toMatchObject({
        orderShipping: 80,
        orderTotal: 110,
      });

      await service.editItems(7, itemsForm({ items, orderShipping: 0 }), now);
      expect(orders.applyEdit.mock.calls[1][2]).toMatchObject({
        orderShipping: 0,
        orderTotal: 30,
      });

      await expect(
        service.editItems(
          7,
          itemsForm({ items, recalculateShipping: true, orderShipping: 0 }),
          now,
        ),
      ).rejects.toThrow(BadRequestException);

      shipping.getOptions.mockResolvedValue({
        options: [],
        freeShipping: false,
        amountToFreeShipping: null,
      });
      await expect(
        service.editItems(
          7,
          itemsForm({ items, recalculateShipping: true }),
          now,
        ),
      ).rejects.toMatchObject({
        response: {
          errors: [
            'Standard delivery does not deliver to the address; set orderShipping instead',
          ],
        },
      });
    });
  });

  describe('editAddresses', () => {
    const address = {
      fullName: 'Sam Roy',
      phone: '01800-000000',
      districtId: 14,
      cityId: 6,
      streetAddress: 'House 3, Road 9',
    };

    it('replaces an address and keeps the other', async () => {
      await service.editAddresses(
        7,
        addressesForm({ shippingAddress: address }),
        now,
      );

      const [, , fields, notes] = orders.applyEdit.mock.calls[0];
      expect(fields).toMatchObject({
        shippingAddress: {
          fullName: 'Sam Roy',
          phone: '01800000000',
          districtName: 'Dhaka',
          cityName: 'Mirpur',
        },
        billingAddress: placedOrder().billingAddress,
        orderTotal: 3320,
      });
      expect(notes[0].note).toBe(
        'The order was edited: delivery address now Sam Roy, 01800000000, House 3, Road 9, Mirpur, Dhaka',
      );
      expect(products.reserveStock).not.toHaveBeenCalled();
    });

    it('names the bad fields of each address', async () => {
      await expect(
        service.editAddresses(7, addressesForm({}), now),
      ).rejects.toMatchObject({
        response: { errors: ['Give shippingAddress, billingAddress or both'] },
      });
      await expect(
        service.editAddresses(
          7,
          addressesForm({
            billingAddress: { ...address, phone: 'call me' },
          }),
          now,
        ),
      ).rejects.toMatchObject({
        response: {
          errors: [
            'billingAddress.phone must be 7 to 15 digits, optionally starting with +',
          ],
        },
      });
    });
  });

  it('keeps an item of a product no longer sold, at a lower quantity', async () => {
    orders.findById.mockResolvedValueOnce(
      order({ items: [sneakerItem(), notebookItem()] }),
    );
    products.findPublishedByIds.mockResolvedValue([]);

    await service.editItems(
      7,
      itemsForm({
        items: [{ productId: 1001, attributes: SNEAKER, quantity: 1 }],
      }),
      now,
    );

    expect(discounts.forOrderEdit).not.toHaveBeenCalled();
    expect(products.releaseStock).toHaveBeenCalledTimes(2);
  });
});
