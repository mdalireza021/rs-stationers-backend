import { OrderStatus } from './order-status.js';
import { PaymentStatus } from '../payment/payment-status.js';
import { CouponRedemptionService } from '../coupon/coupon-redemption.service.js';
import { CouponException } from '../coupon/coupon.errors.js';
import { ConflictException, Injectable } from '@nestjs/common';
import {
  type Transaction,
  TransactionRunner,
} from '../../database/transaction-runner.js';
import { linePrice } from '../catalog-lines/catalog-line.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
import {
  OrderStockService,
  OrderStockShortError,
} from '../inventory/order-stock.service.js';
import { PaymentService } from '../payment/payment.service.js';
import { eventOfAction, OrderPushEvent } from '../push/order-push.js';
import { PushService } from '../push/push.service.js';
import {
  type ResolvedShipping,
  ShippingResolverService,
} from '../shipping/shipping-resolver.service.js';
import {
  ShippingErrorCode,
  ShippingException,
} from '../shipping/shipping.errors.js';
import { CartStateRepository } from '../shopping-cart/cart-state.repository.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import type { CheckoutPlan, PlannedLine } from './checkout-plan.js';
import { orderActionEmails, orderPlacedEmails } from './order-emails.js';
import { stateOf, toCustomOrderNumber, toOrderInput } from './order.mapper.js';
import { type IdempotentRequest, retriedOrder } from './idempotency.js';
import { DuplicateOrderError, OrderRepository } from './order.repository.js';
import { ACTION_DONE, OrderAction, transition } from './order-state.js';
import type { Order, OrderItem } from './schemas/order.schema.js';
import { variantLinesOf } from './variant-order-item.js';

export const ORDER_NOT_PLACED_MESSAGE = 'Your order could not be placed';
export const ORDER_CHANGED_MESSAGE = 'The order has changed';
export const CART_CHANGED_ERROR =
  'Your cart changed during checkout; review it and try again';

/** A line's stock ran out between checking the cart and placing the order. */
class OutOfStockError extends Error {
  constructor(readonly line: PlannedLine) {
    super(`Not enough stock of product ${line.item.productId}`);
  }
}

/** A variant's price or status changed while its order was being placed. */
class CatalogChangedError extends Error {
  constructor(readonly productName: string) {
    super(`${productName} changed during checkout`);
  }
}

/** The cart lines were changed or taken by another request. */
class CartChangedError extends Error {}

/**
 * @throws ShippingException when the method or its charge is no longer the
 *   one the plan was priced with.
 */
function assertSameShipping(
  planned: ResolvedShipping,
  current: ResolvedShipping,
): void {
  if (current.shippingMethodId !== planned.shippingMethodId) {
    throw new ShippingException(
      ShippingErrorCode.MethodChanged,
      'Delivery to your district has changed; review the order again',
    );
  }
  if (current.priceVersion !== planned.priceVersion) {
    throw new ShippingException(
      ShippingErrorCode.PriceChanged,
      'The shipping charge changed; review the order again',
    );
  }
}

/**
 * Places orders and moves them through their life, as nopCommerce's order
 * processing service. Writes that must happen together run in one PostgreSQL
 * transaction. Each change then pushes to the customer's phone, after the
 * response, as the emails go.
 */
@Injectable()
export class OrderProcessingService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
    private readonly cart: ShoppingCartRepository,
    private readonly payments: PaymentService,
    private readonly outbox: EmailOutbox,
    private readonly transactions: TransactionRunner,
    private readonly push: PushService,
    private readonly shipping: ShippingResolverService,
    private readonly catalog: CatalogLineRepository,
    private readonly stock: OrderStockService,
    private readonly coupons: CouponRedemptionService,
    private readonly cartStates: CartStateRepository,
  ) {}

  /**
   * Places the order a checkout plan describes. In one transaction it takes
   * every line's stock, removes the lines from the cart, queues the
   * order emails and saves the order, so either all of it happens or
   * none; the emails go out right after the response. A request with the
   * same idempotency key and body as one that placed an order, even one
   * running at the same time, gets that order.
   * @throws ConflictException when a product sold out or the cart changed
   *   since the plan was made: nothing was
   *   ordered.
   * @throws UnprocessableEntityException when another body placed an order
   *   with the key meanwhile.
   */
  async placeOrder(
    plan: CheckoutPlan,
    { idempotencyKey, requestHash }: IdempotentRequest,
    now: Date = new Date(),
  ): Promise<Order> {
    const orderId = await this.orders.nextOrderId();
    const variantLines = variantLinesOf(plan.lines.map((line) => line.item));
    const reservationCode =
      variantLines.length > 0 ? await this.stock.newReservationCode() : 0;
    // Collected before the order is saved, as nopCommerce does. Cash on
    // delivery collects nothing; a gateway would void it if placing fails.
    const { paymentStatus } = await plan.paymentMethod.processPayment({
      customOrderNumber: toCustomOrderNumber(orderId),
      orderTotal: plan.totals.total,
    });
    const order = toOrderInput(plan, {
      orderId,
      idempotencyKey,
      requestHash,
      paymentStatus,
      now,
    });
    const emails = await this.outbox.prepare(
      orderPlacedEmails(order, this.outbox.store, this.outbox.storeOwnerEmail),
      now,
    );

    try {
      const placed = await this.transactions.run(async (session) => {
        // Held until commit: the order is saved with a charge that applies.
        const current = await this.shipping.lock(
          plan.shippingAddress.districtId,
          session,
        );
        assertSameShipping(plan.shipping, current);
        for (const line of plan.lines) {
          const { productId, variantId, stockKey, quantity } = line.item;
          if (variantId !== undefined) continue;
          if (
            !(await this.products.reserveStock(
              productId,
              stockKey,
              quantity,
              session,
            ))
          ) {
            throw new OutOfStockError(line);
          }
        }
        const removed = await this.cart.removeCheckedOutLines(
          plan.owner,
          plan.lines.map((line) => ({
            id: line.cartLineId,
            quantity: line.item.quantity,
          })),
          session,
        );
        if (!removed) throw new CartChangedError();
        await this.outbox.save(emails, session);
        const saved = await this.orders.create(order, session);
        // After the order: its reservation and movements refer to it.
        if (variantLines.length > 0) {
          await this.assertSameVariants(plan.lines, now, session);
          await this.stock.hold(
            orderId,
            variantLines,
            order.customerId,
            reservationCode,
            session,
          );
        }
        // Last, so the coupon is locked only briefly.
        if (plan.coupon && saved.customerId !== null) {
          await this.coupons.reserve(session, {
            coupon: plan.coupon,
            orderId,
            customerId: saved.customerId,
            idempotencyKey,
            now,
          });
          // Spent on this order: the next cart starts without it.
          await this.cartStates.clearCouponCode(plan.owner, session);
        }
        return saved;
      });
      if (emails.length > 0) this.outbox.sendQueuedSoon();
      this.push.notifyOrder(placed, OrderPushEvent.Placed);
      return placed;
    } catch (error) {
      if (
        error instanceof DuplicateOrderError ||
        error instanceof OutOfStockError ||
        error instanceof CartChangedError ||
        error instanceof CatalogChangedError ||
        error instanceof CouponException ||
        error instanceof OrderStockShortError ||
        error instanceof ShippingException
      ) {
        // A concurrent request with the same key (a double tap) may have
        // placed the order while this one ran, taking its cart lines and
        // stock: answer with that order, as a later retry would get.
        const placed = await this.orders.findByIdempotencyKey(
          plan.owner.key,
          idempotencyKey,
        );
        if (placed) return retriedOrder(placed, requestHash);
      }
      if (error instanceof OutOfStockError) {
        throw new ConflictException({
          message: ORDER_NOT_PLACED_MESSAGE,
          errors: [
            `${error.line.item.productName}: there is no longer enough in stock`,
          ],
        });
      }
      if (error instanceof OrderStockShortError) {
        throw new ConflictException({
          message: ORDER_NOT_PLACED_MESSAGE,
          errors: plan.lines
            .filter(({ item }) =>
              error.variantIds.includes(item.variantId ?? 0),
            )
            .map(
              ({ item }) =>
                `${item.productName}: there is no longer enough in stock`,
            ),
        });
      }
      if (error instanceof CatalogChangedError) {
        throw new ConflictException({
          message: ORDER_NOT_PLACED_MESSAGE,
          errors: [
            `${error.productName}: it changed during checkout; review the order again`,
          ],
        });
      }
      if (error instanceof CartChangedError) {
        throw new ConflictException({
          message: ORDER_NOT_PLACED_MESSAGE,
          errors: [CART_CHANGED_ERROR],
        });
      }
      throw error;
    }
  }

  /**
   * Locks the ordered variants and reads them again.
   * @throws CatalogChangedError when one is no longer on sale at the price
   *   the order was planned with.
   */
  private async assertSameVariants(
    lines: readonly PlannedLine[],
    now: Date,
    session: Transaction,
  ): Promise<void> {
    const items = lines.map((line) => line.item);
    const current = await this.catalog.lockByCodes(
      variantLinesOf(items).map((line) => line.variantId),
      session,
    );
    for (const item of items) {
      if (item.variantId === undefined) continue;
      const variant = current.find((v) => v.variantId === item.variantId);
      if (
        !variant?.onSale ||
        linePrice(variant, now)?.unitPrice !== item.unitPrice
      ) {
        throw new CatalogChangedError(item.productName);
      }
    }
  }

  /** What a status change does to the stock of the order's lines. */
  private async moveStock(
    action: OrderAction,
    releasesStock: boolean,
    orderId: number,
    items: readonly OrderItem[],
    actorCustomerId: number | null,
    session: Transaction,
  ): Promise<void> {
    const hasVariants = variantLinesOf(items).length > 0;
    if (releasesStock) {
      for (const item of items) {
        if (item.variantId !== undefined) continue;
        await this.products.releaseStock(
          item.productId,
          item.stockKey,
          item.quantity,
          session,
        );
      }
    }
    if (!hasVariants) return;
    if (action === OrderAction.Ship) {
      await this.stock.consume(orderId, actorCustomerId, session);
    } else if (action === OrderAction.Cancel) {
      await this.stock.release(orderId, actorCustomerId, session);
    } else if (action === OrderAction.Return) {
      await this.stock.takeBack(orderId, actorCustomerId, session);
    }
  }

  /**
   * Applies an action to an order, if its rules allow it now, and returns
   * the changed order. Shipping takes the held units of variant lines off
   * the shelf. Cancelling also puts the stock back, and shipping, delivering and cancelling queue an
   * email to the customer, in the same transaction as the status change, so
   * each happens exactly once.
   * @throws ConflictException when the rules do not allow it, or another
   *   request changed the order first.
   */
  async apply(
    order: Order,
    action: OrderAction,
    options: { byCustomer: boolean },
    now: Date = new Date(),
  ): Promise<Order> {
    const from = stateOf(order);
    const result = transition(from, action, {
      now,
      paidOnDelivery:
        this.payments.find(order.paymentMethodSystemName)?.paidOnDelivery ??
        false,
      byCustomer: options.byCustomer,
    });
    if (!result.ok) {
      throw new ConflictException({
        message: `The order cannot be ${ACTION_DONE[action]}`,
        errors: [result.error],
      });
    }

    const { change } = result;
    const note = {
      note: change.note,
      displayToCustomer: false,
      createdAt: now,
    };
    const emails = await this.outbox.prepare(
      orderActionEmails(order, action, this.outbox.store),
      now,
    );
    // Only variant lines move stock when an order ships.
    const movesStock =
      change.releasesStock ||
      (action === OrderAction.Ship && variantLinesOf(order.items).length > 0);
    // A coupon's use is spent once the order is paid and freed if it is
    // cancelled, in the transaction that says so.
    const paid =
      change.state.paymentStatus === PaymentStatus.Paid &&
      from.paymentStatus !== PaymentStatus.Paid;
    const cancelled = change.state.orderStatus === OrderStatus.Cancelled;
    const settlesCoupon = Boolean(order.coupon) && (paid || cancelled);
    const updated =
      movesStock || settlesCoupon || emails.length > 0
        ? await this.transactions.run(async (session) => {
            const saved = await this.orders.transition(
              order.orderId,
              from,
              change,
              note,
              session,
            );
            if (saved && movesStock) {
              // The items as saved: an edit since `order` was read changed them.
              await this.moveStock(
                action,
                change.releasesStock,
                order.orderId,
                saved.items,
                options.byCustomer ? order.customerId : null,
                session,
              );
            }
            if (saved && settlesCoupon) {
              if (cancelled) {
                await this.coupons.release(session, order.orderId);
              } else {
                await this.coupons.redeem(session, order.orderId, now);
              }
            }
            if (saved) await this.outbox.save(emails, session);
            return saved;
          })
        : await this.orders.transition(order.orderId, from, change, note);
    // An edit that added the first variant line since `order` was read.
    if (
      !movesStock &&
      action === OrderAction.Ship &&
      updated &&
      variantLinesOf(updated.items ?? []).length > 0
    ) {
      await this.transactions.run((session) =>
        this.stock.consume(order.orderId, null, session),
      );
    }

    if (!updated) {
      throw new ConflictException({
        message: ORDER_CHANGED_MESSAGE,
        errors: ['Someone else changed the order; reload it and try again'],
      });
    }
    if (emails.length > 0) this.outbox.sendQueuedSoon();
    const event = eventOfAction(action);
    if (event) this.push.notifyOrder(updated, event);
    return updated;
  }
}
