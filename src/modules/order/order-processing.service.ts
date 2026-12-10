import { ConflictException, Injectable } from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { ProductRepository } from '../catalog/product.repository.js';
import {
  DiscountService,
  DiscountUnavailableError,
} from '../discount/discount.service.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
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
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import type { CheckoutPlan, PlannedLine } from './checkout-plan.js';
import { orderActionEmails, orderPlacedEmails } from './order-emails.js';
import { stateOf, toCustomOrderNumber, toOrderInput } from './order.mapper.js';
import { type IdempotentRequest, retriedOrder } from './idempotency.js';
import { DuplicateOrderError, OrderRepository } from './order.repository.js';
import { ACTION_DONE, type OrderAction, transition } from './order-state.js';
import type { Order } from './schemas/order.schema.js';

export const ORDER_NOT_PLACED_MESSAGE = 'Your order could not be placed';
export const ORDER_CHANGED_MESSAGE = 'The order has changed';
export const CART_CHANGED_ERROR =
  'Your cart changed during checkout; review it and try again';
export const DISCOUNT_UNAVAILABLE_ERROR =
  'the discount can no longer be used; review your cart and try again';

/** A line's stock ran out between checking the cart and placing the order. */
class OutOfStockError extends Error {
  constructor(readonly line: PlannedLine) {
    super(`Not enough stock of product ${line.item.productId}`);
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
    private readonly discounts: DiscountService,
    private readonly outbox: EmailOutbox,
    private readonly transactions: TransactionRunner,
    private readonly push: PushService,
    private readonly shipping: ShippingResolverService,
  ) {}

  /**
   * Places the order a checkout plan describes. In one transaction it takes
   * every line's stock, removes the lines from the cart, records the
   * discount uses (enforcing their limits), forgets the coupon codes, queues
   * the order emails and saves the order, so either all of it happens or
   * none; the emails go out right after the response. A request with the
   * same idempotency key and body as one that placed an order, even one
   * running at the same time, gets that order.
   * @throws ConflictException when a product sold out, a discount can no
   *   longer be used or the cart changed since the plan was made: nothing was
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
          const { productId, stockKey, quantity } = line.item;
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
        await this.discounts.recordUses(
          {
            orderId,
            customOrderNumber: order.customOrderNumber,
            customerId: order.customerId,
          },
          plan.discounts.map(({ discountId, amount }) => ({
            discountId,
            amount,
          })),
          now,
          session,
        );
        await this.discounts.clearCoupons(plan.owner, session);
        await this.outbox.save(emails, session);
        return this.orders.create(order, session);
      });
      if (emails.length > 0) this.outbox.sendQueuedSoon();
      this.push.notifyOrder(placed, OrderPushEvent.Placed);
      return placed;
    } catch (error) {
      if (
        error instanceof DuplicateOrderError ||
        error instanceof OutOfStockError ||
        error instanceof CartChangedError ||
        error instanceof DiscountUnavailableError ||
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
      if (error instanceof CartChangedError) {
        throw new ConflictException({
          message: ORDER_NOT_PLACED_MESSAGE,
          errors: [CART_CHANGED_ERROR],
        });
      }
      if (error instanceof DiscountUnavailableError) {
        const name =
          plan.discounts.find(
            (discount) => discount.discountId === error.discountId,
          )?.name ?? `Discount ${error.discountId}`;
        throw new ConflictException({
          message: ORDER_NOT_PLACED_MESSAGE,
          errors: [`${name}: ${DISCOUNT_UNAVAILABLE_ERROR}`],
        });
      }
      throw error;
    }
  }

  /**
   * Applies an action to an order, if its rules allow it now, and returns
   * the changed order. Cancelling also puts the stock back and gives the
   * discount uses back, and shipping, delivering and cancelling queue an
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
    const updated =
      change.releasesStock || emails.length > 0
        ? await this.transactions.run(async (session) => {
            const saved = await this.orders.transition(
              order.orderId,
              from,
              change,
              note,
              session,
            );
            if (saved && change.releasesStock) {
              // The items as saved: an edit since `order` was read changed them.
              for (const item of saved.items) {
                await this.products.releaseStock(
                  item.productId,
                  item.stockKey,
                  item.quantity,
                  session,
                );
              }
              await this.discounts.giveBackUses(order.orderId, session);
            }
            if (saved) await this.outbox.save(emails, session);
            return saved;
          })
        : await this.orders.transition(order.orderId, from, change, note);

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
