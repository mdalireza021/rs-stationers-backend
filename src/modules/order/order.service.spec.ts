import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eraser, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import {
  notebookItem,
  placedOrder,
  sneakerItem,
} from '../../../test/fixtures/order.fixtures.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import {
  cannotAddToCart,
  ShoppingCartService,
} from '../shopping-cart/shopping-cart.service.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { InvoiceService } from './invoice/invoice.service.js';
import { OrderProcessingService } from './order-processing.service.js';
import { OrderRepository } from './order.repository.js';
import {
  ORDER_CANCELLED_MESSAGE,
  OrderService,
  REORDERED_PARTLY_MESSAGE,
} from './order.service.js';
import { OrderAction } from './order-state.js';
import { OrderStatus } from './order-status.js';

const now = new Date('2026-12-04T12:00:00Z');
const session = { CustomerId: 5, exp: 2_000_000_000, iat: 1_700_000_000 };
const client = { deviceId: 'device-1' } as Parameters<
  OrderService['reorder']
>[1];

describe('OrderService', () => {
  let service: OrderService;
  const sessions = { load: vi.fn() };
  const orders = { findById: vi.fn(), findCustomerPage: vi.fn() };
  const processing = { apply: vi.fn() };
  const products = { findPublished: vi.fn() };
  const shoppingCart = { addProduct: vi.fn() };
  const cart = { countProducts: vi.fn() };
  const invoices = { file: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    sessions.load.mockResolvedValue({ customerId: 5 });
    orders.findById.mockResolvedValue(placedOrder());
    const moduleRef = await Test.createTestingModule({
      providers: [
        OrderService,
        { provide: CustomerSessionService, useValue: sessions },
        { provide: OrderRepository, useValue: orders },
        { provide: OrderProcessingService, useValue: processing },
        { provide: ProductRepository, useValue: products },
        { provide: ShoppingCartService, useValue: shoppingCart },
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: InvoiceService, useValue: invoices },
      ],
    }).compile();
    service = moduleRef.get(OrderService);
  });

  it("pages the customer's orders, newest first", async () => {
    orders.findCustomerPage.mockResolvedValue({
      items: [placedOrder()],
      totalCount: 21,
    });

    const res = await service.history(session, { PageNumber: 2, PageSize: 20 });
    expect(orders.findCustomerPage).toHaveBeenCalledWith(5, {
      pageNumber: 2,
      pageSize: 20,
    });
    expect(res.Data).toEqual({
      Orders: [
        {
          OrderId: 7,
          CustomOrderNumber: 'RS-000007',
          CreatedOn: now,
          OrderStatus: 'Pending',
          Status: 'OrderPlaced',
          StatusName: 'Order Placed',
          PaymentMethod: 'Payments.CashOnDelivery',
          PaymentMethodName: 'Cash on delivery',
          PaymentStatus: 'Pending',
          ShippingStatus: 'NotYetShipped',
          ItemCount: 5,
          OrderTotal: 3320,
          FormattedOrderTotal: 'tk 3,320.00',
          IsCancellable: true,
        },
      ],
      PageNumber: 2,
      PageSize: 20,
      TotalItems: 21,
      TotalPages: 2,
    });
  });

  it("gives the invoice of the customer's own order that is not cancelled", async () => {
    await service.invoice(session, 7);
    expect(invoices.file).toHaveBeenCalledWith(placedOrder());

    invoices.file.mockClear();
    orders.findById.mockResolvedValue(placedOrder({ customerId: 6 }));
    await expect(service.invoice(session, 7)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    orders.findById.mockResolvedValue(
      placedOrder({ orderStatus: OrderStatus.Cancelled }),
    );
    await expect(service.invoice(session, 7)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(invoices.file).not.toHaveBeenCalled();
  });

  it("shows only the customer's own orders", async () => {
    await expect(service.details(session, 7)).resolves.toMatchObject({
      Data: { OrderId: 7 },
    });

    orders.findById.mockResolvedValue(placedOrder({ customerId: 6 }));
    const error: unknown = await service
      .details(session, 7)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NotFoundException);
    expect((error as NotFoundException).getResponse()).toEqual({
      message: 'Order not found',
      errors: ['There is no order 7 in your order history'],
    });

    orders.findById.mockResolvedValue(null);
    await expect(service.details(session, 8)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('cancels as the customer', async () => {
    processing.apply.mockResolvedValue(
      placedOrder({ orderStatus: OrderStatus.Cancelled }),
    );

    const res = await service.cancel(session, 7, now);
    expect(processing.apply).toHaveBeenCalledWith(
      placedOrder(),
      OrderAction.Cancel,
      { byCustomer: true },
      now,
    );
    expect(res).toMatchObject({
      Data: { OrderStatus: 'Cancelled', IsCancellable: false },
      Message: ORDER_CANCELLED_MESSAGE,
    });
  });

  it("adds the order's products to the cart, saying why any could not be", async () => {
    orders.findById.mockResolvedValue(
      placedOrder({
        items: [
          sneakerItem(),
          notebookItem(),
          {
            ...notebookItem(),
            productId: 1003,
            productName: 'Dust-Free Eraser',
          },
        ],
      }),
    );
    products.findPublished.mockImplementation((productId: number) =>
      Promise.resolve(
        productId === 1001 ? sneaker() : productId === 1003 ? eraser() : null,
      ),
    );
    shoppingCart.addProduct
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(cannotAddToCart('Only 1 left in stock'));
    cart.countProducts.mockResolvedValue(2);

    const res = await service.reorder(session, client, 7, now);
    expect(shoppingCart.addProduct).toHaveBeenCalledWith(
      { key: 'customer:5', customerId: 5, deviceId: 'device-1' },
      sneaker(),
      2,
      sneakerItem().attributes,
      now,
    );
    expect(res).toEqual({
      Data: {
        AddedProducts: 1,
        Warnings: [
          'A5 Spiral Notebook: This product is no longer available',
          'Dust-Free Eraser: Only 1 left in stock',
        ],
        TotalShoppingCartProducts: 2,
      },
      Message: REORDERED_PARTLY_MESSAGE,
      ErrorList: [''],
    });
  });
});
