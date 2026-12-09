import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  gte,
  ilike,
  inArray,
  lte,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { omit } from '../../common/utils/omit.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { orders } from '../../database/schema/order.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { PaymentStatus } from '../payment/payment-status.js';
import {
  EDITABLE_STATE,
  type OrderChange,
  type OrderState,
} from './order-state.js';
import type { OrderStatus, ShippingStatus } from './order-status.js';
import type { Order, OrderNote } from './schemas/order.schema.js';

/** The database, or the transaction a caller is running. */
type Executor = Database | Transaction;

/** Names the unique index on the owner and idempotency key. */
export const ORDER_IDEMPOTENCY_UNIQUE = 'orders_owner_idempotency_uq';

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

/** Notes an order keeps at most; status changes add theirs past it. */
export const MAX_ORDER_NOTES = 100;

const NEWEST_FIRST = [desc(orders.createdAt), desc(orders.orderId)];

/** The columns of an order list export: no notes, no request hash. */
const EXPORT_COLUMNS = omit(getTableColumns(orders), 'notes', 'requestHash');

type OrderRow = typeof orders.$inferSelect;

/** Notes keep their dates as JSON text; give them back as dates. */
export const toOrder = (row: OrderRow): Order => ({
  ...row,
  notes: row.notes.map((note) => ({
    ...note,
    createdAt: new Date(note.createdAt),
  })),
});

const notesJson = (notes: OrderNote[]): SQL =>
  sql`${JSON.stringify(notes)}::jsonb`;

/** PostgreSQL access for orders. Returns plain objects. */
@Injectable()
export class OrderRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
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
  async create(
    order: OrderInput,
    executor: Executor = this.db,
  ): Promise<Order> {
    try {
      const [created] = await executor.insert(orders).values(order).returning();
      return toOrder(created);
    } catch (error) {
      if (isDuplicateKeyOn(error, ORDER_IDEMPOTENCY_UNIQUE)) {
        throw new DuplicateOrderError();
      }
      throw error;
    }
  }

  async findById(orderId: number): Promise<Order | null> {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(eq(orders.orderId, orderId));
    return order ? toOrder(order) : null;
  }

  /** The order the owner placed with this idempotency key, if any. */
  async findByIdempotencyKey(
    ownerKey: string,
    idempotencyKey: string,
  ): Promise<Order | null> {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.ownerKey, ownerKey),
          eq(orders.idempotencyKey, idempotencyKey),
        ),
      );
    return order ? toOrder(order) : null;
  }

  /** One page of a customer's orders, newest first. */
  findCustomerPage(
    customerId: number,
    page: PageRequest,
  ): Promise<Page<Order>> {
    return this.findPage(eq(orders.customerId, customerId), page);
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
  async findAdminExport(
    query: AdminOrderQuery,
    limit: number,
  ): Promise<Omit<Order, 'notes'>[]> {
    return this.db
      .select(EXPORT_COLUMNS)
      .from(orders)
      .where(adminFilter(query))
      .orderBy(...NEWEST_FIRST)
      .limit(limit);
  }

  /**
   * Applies an allowed change, only if the order is still in state `from`:
   * null, changing nothing, when another request changed it first.
   */
  async transition(
    orderId: number,
    from: OrderState,
    change: Pick<OrderChange, 'state' | 'timestamps'>,
    note: OrderNote,
    executor: Executor = this.db,
  ): Promise<Order | null> {
    const [updated] = await executor
      .update(orders)
      .set({
        ...change.state,
        ...change.timestamps,
        notes: sql`${orders.notes} || ${notesJson([note])}`,
      })
      .where(
        and(
          eq(orders.orderId, orderId),
          eq(orders.orderStatus, from.orderStatus),
          eq(orders.paymentStatus, from.paymentStatus),
          eq(orders.shippingStatus, from.shippingStatus),
        ),
      )
      .returning();
    return updated ? toOrder(updated) : null;
  }

  /**
   * Saves an edit, only if the order is still as the administrator read it
   * (`updatedAt`) and still editable: null, changing nothing, otherwise.
   * Every change to an order moves its `updatedAt`.
   */
  async applyEdit(
    orderId: number,
    updatedAt: Date,
    fields: OrderEditFields,
    notes: OrderNote[],
    executor: Executor = this.db,
  ): Promise<Order | null> {
    const [updated] = await executor
      .update(orders)
      .set({
        ...fields,
        notes: sql`${orders.notes} || ${notesJson(notes)}`,
      })
      .where(
        and(
          eq(orders.orderId, orderId),
          // The database keeps microseconds; the read date has milliseconds.
          sql`date_trunc('milliseconds', ${orders.updatedAt}) = ${updatedAt.toISOString()}::timestamptz`,
          inArray(orders.orderStatus, [...EDITABLE_STATE.orderStatuses]),
          eq(orders.shippingStatus, EDITABLE_STATE.shippingStatus),
          eq(orders.paymentStatus, EDITABLE_STATE.paymentStatus),
        ),
      )
      .returning();
    return updated ? toOrder(updated) : null;
  }

  /**
   * Adds a note to the order's history, while it has fewer than
   * `MAX_ORDER_NOTES`; null when there is no such order or it is full.
   */
  async addNote(orderId: number, note: OrderNote): Promise<Order | null> {
    const [updated] = await this.db
      .update(orders)
      .set({ notes: sql`${orders.notes} || ${notesJson([note])}` })
      .where(
        and(
          eq(orders.orderId, orderId),
          sql`jsonb_array_length(${orders.notes}) < ${MAX_ORDER_NOTES}`,
        ),
      )
      .returning();
    return updated ? toOrder(updated) : null;
  }

  private async findPage(
    where: SQL | undefined,
    page: PageRequest,
  ): Promise<Page<Order>> {
    const [rows, [total]] = await Promise.all([
      this.db
        .select()
        .from(orders)
        .where(where)
        .orderBy(...NEWEST_FIRST)
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(orders).where(where),
    ]);
    return { items: rows.map(toOrder), totalCount: total.value };
  }
}

/** The filters of the admin order list and export. */
function adminFilter(query: AdminOrderQuery): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  if (query.orderStatus) {
    conditions.push(eq(orders.orderStatus, query.orderStatus));
  }
  if (query.paymentStatus) {
    conditions.push(eq(orders.paymentStatus, query.paymentStatus));
  }
  if (query.shippingStatus) {
    conditions.push(eq(orders.shippingStatus, query.shippingStatus));
  }
  if (query.customerId !== undefined) {
    conditions.push(eq(orders.customerId, query.customerId));
  }
  if (query.createdFrom)
    conditions.push(gte(orders.createdAt, query.createdFrom));
  if (query.createdTo) conditions.push(lte(orders.createdAt, query.createdTo));
  if (query.q) {
    const text = containsPattern(query.q);
    conditions.push(
      or(
        ilike(orders.customOrderNumber, text),
        ilike(orders.customerEmail, text),
        sql`${orders.shippingAddress}->>'phone' ilike ${text}`,
      ),
    );
  }
  return and(...conditions);
}
