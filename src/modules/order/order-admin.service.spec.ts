import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { csvLines } from '../../../test/fixtures/csv.js';
import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import { EXPORT_READ_LIMIT } from '../../common/csv/csv-export.js';
import { InvoiceService } from './invoice/invoice.service.js';
import { OrderAdminService } from './order-admin.service.js';
import { OrderProcessingService } from './order-processing.service.js';
import { OrderRepository } from './order.repository.js';
import { OrderAction } from './order-state.js';
import { OrderStatus, ShippingStatus } from './order-status.js';

const now = new Date('2026-12-04T12:00:00Z');

describe('OrderAdminService', () => {
  let service: OrderAdminService;
  const orders = {
    findAdminPage: vi.fn(),
    findAdminExport: vi.fn(),
    findById: vi.fn(),
    addNote: vi.fn(),
  };
  const processing = { apply: vi.fn() };
  const invoices = { file: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        OrderAdminService,
        { provide: OrderRepository, useValue: orders },
        { provide: OrderProcessingService, useValue: processing },
        { provide: InvoiceService, useValue: invoices },
      ],
    }).compile();
    service = moduleRef.get(OrderAdminService);
  });

  it('exports the orders that pass the filters, a line each', async () => {
    const order = placedOrder();
    orders.findAdminExport.mockResolvedValue([order]);

    const file = await service.export(
      { orderStatus: OrderStatus.Pending, q: '' },
      now,
    );

    expect(orders.findAdminExport).toHaveBeenCalledWith(
      expect.objectContaining({
        orderStatus: OrderStatus.Pending,
        q: undefined,
      }),
      EXPORT_READ_LIMIT,
    );
    expect(file.getHeaders().disposition).toBe(
      'attachment; filename="orders-2026-12-04.csv"',
    );
    const [header, row, end] = await csvLines(file);
    expect(header.split(',')).toHaveLength(27);
    expect(row).toMatch(
      new RegExp(`^${order.orderId},${order.customOrderNumber},`),
    );
    expect(row.split(',')).toContain(String(order.orderTotal));
    expect(end).toBe('');
  });

  it('gives the invoice of any order, cancelled ones too', async () => {
    const order = placedOrder({ orderStatus: OrderStatus.Cancelled });
    orders.findById.mockResolvedValue(order);
    await service.invoice(7);
    expect(invoices.file).toHaveBeenCalledWith(order);

    orders.findById.mockResolvedValue(null);
    await expect(service.invoice(8)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('pages orders with the filters', async () => {
    orders.findAdminPage.mockResolvedValue({
      items: [placedOrder()],
      totalCount: 1,
    });
    const createdFrom = new Date('2026-12-01T00:00:00Z');

    const page = await service.list({
      pageNumber: 1,
      pageSize: 20,
      orderStatus: OrderStatus.Pending,
      createdFrom,
      q: '',
    });
    expect(orders.findAdminPage).toHaveBeenCalledWith(
      {
        orderStatus: OrderStatus.Pending,
        paymentStatus: undefined,
        shippingStatus: undefined,
        customerId: undefined,
        createdFrom,
        createdTo: undefined,
        q: undefined,
      },
      { pageNumber: 1, pageSize: 20 },
    );
    expect(page).toEqual({
      items: [
        {
          orderId: 7,
          customOrderNumber: 'RS-000007',
          customerId: 5,
          customerName: 'Jane Doe',
          customerEmail: 'jane@example.com',
          phone: '+8801700000000',
          orderStatus: 'Pending',
          paymentStatus: 'Pending',
          shippingStatus: 'NotYetShipped',
          itemCount: 5,
          orderTotal: 3320,
          createdAt: now,
        },
      ],
      pageNumber: 1,
      pageSize: 20,
      totalCount: 1,
      totalPages: 1,
    });
  });

  it('applies an action as the store', async () => {
    orders.findById.mockResolvedValue(placedOrder());
    processing.apply.mockResolvedValue(
      placedOrder({ shippingStatus: ShippingStatus.Shipped }),
    );

    await expect(service.act(7, OrderAction.Ship, now)).resolves.toMatchObject({
      orderId: 7,
      shippingStatus: 'Shipped',
    });
    expect(processing.apply).toHaveBeenCalledWith(
      placedOrder(),
      OrderAction.Ship,
      { byCustomer: false },
      now,
    );

    orders.findById.mockResolvedValue(null);
    await expect(service.act(8, OrderAction.Ship, now)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('adds a note, hidden from the customer unless asked', async () => {
    orders.addNote.mockResolvedValue(placedOrder());

    await service.addNote(7, { note: 'Called the customer' }, now);
    expect(orders.addNote).toHaveBeenCalledWith(7, {
      note: 'Called the customer',
      displayToCustomer: false,
      createdAt: now,
    });

    orders.addNote.mockResolvedValue(null);
    orders.findById.mockResolvedValue(null);
    await expect(
      service.addNote(8, { note: 'x', displayToCustomer: true }, now),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a note once the order has 100', async () => {
    orders.addNote.mockResolvedValue(null);
    orders.findById.mockResolvedValue(placedOrder());

    const result = service.addNote(7, { note: 'One more' }, now);
    await expect(result).rejects.toBeInstanceOf(ConflictException);
    await expect(result).rejects.toMatchObject({
      response: { errors: ['An order keeps at most 100 notes'] },
    });
  });
});
