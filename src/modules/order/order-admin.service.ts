import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import type {
  AdminOrderDto,
  AdminOrderListQueryDto,
  AdminOrderNoteFormDto,
  AdminOrderPageDto,
} from './dto/admin-order.dto.js';
import { toAdminOrderDto, toAdminOrderListItemDto } from './order.mapper.js';
import { OrderProcessingService } from './order-processing.service.js';
import { MAX_ORDER_NOTES, OrderRepository } from './order.repository.js';
import type { OrderAction } from './order-state.js';
import type { Order } from './schemas/order.schema.js';

const notFound = (orderId: number): NotFoundException =>
  new NotFoundException({
    message: 'Order not found',
    errors: [`There is no order with id ${orderId}`],
  });

/** Orders for administrators: find them and move them along. */
@Injectable()
export class OrderAdminService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly processing: OrderProcessingService,
  ) {}

  async list(query: AdminOrderListQueryDto): Promise<AdminOrderPageDto> {
    const page = await this.orders.findAdminPage(
      {
        orderStatus: query.orderStatus,
        paymentStatus: query.paymentStatus,
        shippingStatus: query.shippingStatus,
        customerId: query.customerId,
        createdFrom: query.createdFrom,
        createdTo: query.createdTo,
        q: query.q || undefined,
      },
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
    );
    return {
      items: page.items.map(toAdminOrderListItemDto),
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
    };
  }

  /** @throws NotFoundException when there is no such order. */
  async get(orderId: number): Promise<AdminOrderDto> {
    return toAdminOrderDto(await this.find(orderId));
  }

  /**
   * Processes, ships, delivers, marks paid, cancels or returns the order.
   * @throws NotFoundException when there is no such order.
   * @throws ConflictException when its state does not allow it.
   */
  async act(
    orderId: number,
    action: OrderAction,
    now: Date = new Date(),
  ): Promise<AdminOrderDto> {
    const order = await this.find(orderId);
    return toAdminOrderDto(
      await this.processing.apply(order, action, { byCustomer: false }, now),
    );
  }

  /**
   * @throws NotFoundException when there is no such order.
   * @throws ConflictException when the order has `MAX_ORDER_NOTES` notes.
   */
  async addNote(
    orderId: number,
    form: AdminOrderNoteFormDto,
    now: Date = new Date(),
  ): Promise<AdminOrderDto> {
    const order = await this.orders.addNote(orderId, {
      note: form.note,
      displayToCustomer: form.displayToCustomer ?? false,
      createdAt: now,
    });
    if (order) return toAdminOrderDto(order);
    await this.find(orderId);
    throw new ConflictException({
      message: 'The note was not added',
      errors: [`An order keeps at most ${MAX_ORDER_NOTES} notes`],
    });
  }

  private async find(orderId: number): Promise<Order> {
    const order = await this.orders.findById(orderId);
    if (!order) throw notFound(orderId);
    return order;
  }
}
