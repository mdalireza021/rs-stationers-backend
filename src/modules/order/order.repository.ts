import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, QueryFilter } from 'mongoose';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { escapeRegex } from '../../common/utils/regex.util.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import type { PaymentStatus } from '../payment/payment-status.js';
import {
  EDITABLE_STATE,
  type OrderChange,
  type OrderState,
} from './order-state.js';
import type { OrderStatus, ShippingStatus } from './order-status.js';
import { Order, type OrderNote } from './schemas/order.schema.js';

/** A new order; `createdAt` is set when it is saved. */
export type OrderInput = Omit<Order, 'createdAt' | 'updatedAt'>;

/** What an administrator's edit changes on an order. */
export type OrderEditFields = Partial<
  Pick<
    Order,
    | 'items'
    | 'shippingAddress'
    | 'billingAddress'
    | 'orderSubtotal'
    | 'orderSubTotalDiscount'
    | 'orderShipping'
    | 'orderDiscount'
    | 'orderTotal'
  >
>;

/** Filters of the admin order list. */
export interface AdminOrderQuery {
  orderStatus?: OrderStatus;
  paymentStatus?: PaymentStatus;
  shippingStatus?: ShippingStatus;
  customerId?: number;
  /** Placed at or after. */
  createdFrom?: Date;
  /** Placed at or before. */
  createdTo?: Date;
  /** Part of the order number, the customer's email or the delivery phone. */
  q?: string;
}

/** The owner already placed an order with this idempotency key. */
export class DuplicateOrderError extends Error {
  constructor() {
    super('An order with this idempotency key already exists');
  }
}

const NEWEST_FIRST = { createdAt: -1, orderId: -1 } as const;

/** Notes an order keeps at most; status changes add theirs past it. */
export const MAX_ORDER_NOTES = 100;

/** MongoDB access for orders. Returns plain objects. */
@Injectable()
export class OrderRepository {
  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    private readonly ids: IdSequenceService,
  ) {}

  /**
   * A new order id. Taken before the order is placed, outside its
   * transaction, so concurrent checkouts never contend for the counter; an
   * order that then fails leaves a gap in the numbers.
   */
  nextOrderId(): Promise<number> {
    return this.ids.next(ID_SEQUENCES.ORDER);
  }

  /**
   * Saves a new order.
   * @throws DuplicateOrderError when the owner already has an order with
   *   its idempotency key.
   */
  async create(order: OrderInput, session?: ClientSession): Promise<Order> {
    try {
      const [created] = await this.orders.create([order], { session });
      return created.toObject<Order>();
    } catch (error) {
      if (isDuplicateKeyOn(error, 'idempotencyKey')) {
        throw new DuplicateOrderError();
      }
      throw error;
    }
  }

  findById(orderId: number): Promise<Order | null> {
    return this.orders.findOne({ orderId }).lean<Order>().exec();
  }

  /** The order the owner placed with this idempotency key, if any. */
  findByIdempotencyKey(
    ownerKey: string,
    idempotencyKey: string,
  ): Promise<Order | null> {
    return this.orders
      .findOne({ ownerKey, idempotencyKey })
      .lean<Order>()
      .exec();
  }

  /** One page of a customer's orders, newest first. */
  async findCustomerPage(
    customerId: number,
    page: PageRequest,
  ): Promise<Page<Order>> {
    return this.findPage({ customerId }, page);
  }

  /** One page of every order that passes the filters, newest first. */
  findAdminPage(
    query: AdminOrderQuery,
    page: PageRequest,
  ): Promise<Page<Order>> {
    return this.findPage(adminFilter(query), page);
  }

  /**
   * Up to `limit` orders that pass the filters, newest first, for an export:
   * without their notes.
   */
  findAdminExport(
    query: AdminOrderQuery,
    limit: number,
  ): Promise<Omit<Order, 'notes'>[]> {
    return this.orders
      .find(adminFilter(query))
      .select({ notes: 0, requestHash: 0 })
      .sort(NEWEST_FIRST)
      .limit(limit)
      .lean<Omit<Order, 'notes'>[]>()
      .exec();
  }

  /**
   * Applies an allowed change, only if the order is still in state `from`:
   * null, changing nothing, when another request changed it first.
   */
  transition(
    orderId: number,
    from: OrderState,
    change: Pick<OrderChange, 'state' | 'timestamps'>,
    note: OrderNote,
    session?: ClientSession,
  ): Promise<Order | null> {
    return this.orders
      .findOneAndUpdate(
        { orderId, ...from },
        {
          $set: { ...change.state, ...change.timestamps },
          $push: { notes: note },
        },
        { returnDocument: 'after', session },
      )
      .lean<Order>()
      .exec();
  }

  /**
   * Saves an edit, only if the order is still as the administrator read it
   * (`updatedAt`) and still editable: null, changing nothing, otherwise.
   * Every change to an order moves its `updatedAt`.
   */
  applyEdit(
    orderId: number,
    updatedAt: Date,
    fields: OrderEditFields,
    notes: OrderNote[],
    session?: ClientSession,
  ): Promise<Order | null> {
    return this.orders
      .findOneAndUpdate(
        { orderId, updatedAt, ...EDITABLE_STATE },
        { $set: fields, $push: { notes: { $each: notes } } },
        { returnDocument: 'after', session },
      )
      .lean<Order>()
      .exec();
  }

  /**
   * Adds a note to the order's history, while it has fewer than
   * `MAX_ORDER_NOTES`; null when there is no such order or it is full.
   */
  addNote(orderId: number, note: OrderNote): Promise<Order | null> {
    return this.orders
      .findOneAndUpdate(
        { orderId, [`notes.${MAX_ORDER_NOTES - 1}`]: { $exists: false } },
        { $push: { notes: note } },
        { returnDocument: 'after' },
      )
      .lean<Order>()
      .exec();
  }

  private async findPage(
    filter: QueryFilter<Order>,
    page: PageRequest,
  ): Promise<Page<Order>> {
    const [items, totalCount] = await Promise.all([
      this.orders
        .find(filter)
        .sort(NEWEST_FIRST)
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<Order[]>()
        .exec(),
      // Counting every order would read them all; the collection's own
      // count is enough for the unfiltered admin list.
      Object.keys(filter).length === 0
        ? this.orders.estimatedDocumentCount().exec()
        : this.orders.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }
}

/** The filters of the admin order list and export. */
function adminFilter(query: AdminOrderQuery): QueryFilter<Order> {
  const filter: QueryFilter<Order> = {};
  if (query.orderStatus) filter.orderStatus = query.orderStatus;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.shippingStatus) filter.shippingStatus = query.shippingStatus;
  if (query.customerId !== undefined) filter.customerId = query.customerId;
  if (query.createdFrom || query.createdTo) {
    filter.createdAt = {
      ...(query.createdFrom ? { $gte: query.createdFrom } : {}),
      ...(query.createdTo ? { $lte: query.createdTo } : {}),
    };
  }
  if (query.q) {
    const text = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [
      { customOrderNumber: text },
      { customerEmail: text },
      { 'shippingAddress.phone': text },
    ];
  }
  return filter;
}
