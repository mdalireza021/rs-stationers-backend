import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  type StreamableFile,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import { PRODUCT_UNAVAILABLE_WARNING } from '../shopping-cart/cart-warnings.js';
import { cartOwner } from '../shopping-cart/cart-owner.js';
import { ShoppingCartService } from '../shopping-cart/shopping-cart.service.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import type {
  OrderDetailsResponseDto,
  OrderHistoryQueryDto,
  OrderListResponseDto,
  ReorderResponseDto,
} from './dto/order.dto.js';
import { InvoiceService } from './invoice/invoice.service.js';
import {
  isInvoiceAvailable,
  toOrderDetailsDto,
  toOrderSummaryDto,
} from './order.mapper.js';
import { OrderProcessingService } from './order-processing.service.js';
import { OrderRepository } from './order.repository.js';
import { OrderAction } from './order-state.js';
import type { Order } from './schemas/order.schema.js';

export const ORDER_NOT_FOUND_MESSAGE = 'Order not found';
export const ORDER_CANCELLED_MESSAGE = 'Your order has been cancelled';
export const REORDERED_MESSAGE =
  'The products have been added to your shopping cart';
export const REORDERED_PARTLY_MESSAGE =
  'Some products could not be added to your shopping cart';

/** The `errors` of a 400 the cart threw, e.g. why a product cannot be added. */
function errorsOf(error: BadRequestException): string[] {
  const response = error.getResponse();
  const errors =
    typeof response === 'object' && 'errors' in response
      ? response.errors
      : null;
  return Array.isArray(errors)
    ? errors.filter((item): item is string => typeof item === 'string')
    : [error.message];
}

/** A signed-in customer's own orders, as nopCommerce's order pages. */
@Injectable()
export class OrderService {
  constructor(
    private readonly sessions: CustomerSessionService,
    private readonly orders: OrderRepository,
    private readonly processing: OrderProcessingService,
    private readonly products: ProductRepository,
    private readonly shoppingCart: ShoppingCartService,
    private readonly cart: ShoppingCartRepository,
    private readonly invoices: InvoiceService,
  ) {}

  /** The customer's orders, newest first. */
  async history(
    session: CustomerTokenClaims,
    query: OrderHistoryQueryDto,
  ): Promise<OrderListResponseDto> {
    const { customerId } = await this.sessions.load(session);
    const page = await this.orders.findCustomerPage(customerId, {
      pageNumber: query.PageNumber,
      pageSize: query.PageSize,
    });
    return {
      Data: {
        Orders: page.items.map(toOrderSummaryDto),
        PageNumber: query.PageNumber,
        PageSize: query.PageSize,
        TotalItems: page.totalCount,
        TotalPages: totalPages(page.totalCount, query.PageSize),
      },
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  /** @throws NotFoundException when it is not one of the customer's orders. */
  async details(
    session: CustomerTokenClaims,
    orderId: number,
  ): Promise<OrderDetailsResponseDto> {
    const { order } = await this.ownOrder(session, orderId);
    return {
      Data: toOrderDetailsDto(order),
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * The order's invoice as a PDF.
   * @throws NotFoundException when it is not one of the customer's orders.
   * @throws BadRequestException when the order is cancelled.
   */
  async invoice(
    session: CustomerTokenClaims,
    orderId: number,
  ): Promise<StreamableFile> {
    const { order } = await this.ownOrder(session, orderId);
    if (!isInvoiceAvailable(order)) {
      throw new BadRequestException({
        message: 'The invoice is not available',
        errors: ['A cancelled order has no invoice'],
      });
    }
    return this.invoices.file(order);
  }

  /**
   * Cancels the order while the store has not started on it; the stock goes
   * back.
   * @throws NotFoundException when it is not one of the customer's orders.
   * @throws ConflictException when it can no longer be cancelled.
   */
  async cancel(
    session: CustomerTokenClaims,
    orderId: number,
    now: Date = new Date(),
  ): Promise<OrderDetailsResponseDto> {
    const { order } = await this.ownOrder(session, orderId);
    const cancelled = await this.processing.apply(
      order,
      OrderAction.Cancel,
      { byCustomer: true },
      now,
    );
    return {
      Data: toOrderDetailsDto(cancelled),
      Message: ORDER_CANCELLED_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * Adds the order's products, with the same values and quantities, to the
   * customer's cart at today's prices, with every check of adding to the
   * cart. Products that cannot be added are skipped and said why.
   * @throws NotFoundException when it is not one of the customer's orders.
   */
  async reorder(
    session: CustomerTokenClaims,
    client: ClientInfo | undefined,
    orderId: number,
    now: Date = new Date(),
  ): Promise<ReorderResponseDto> {
    const { customerId, order } = await this.ownOrder(session, orderId);
    const owner = cartOwner({ customerId }, client);
    let added = 0;
    const warnings: string[] = [];

    for (const item of order.items) {
      if (item.variantId !== undefined) {
        try {
          await this.shoppingCart.addVariant(
            owner,
            item.variantId,
            item.quantity,
            now,
          );
          added += 1;
        } catch (error) {
          if (
            !(error instanceof BadRequestException) &&
            !(error instanceof NotFoundException)
          ) {
            throw error;
          }
          warnings.push(`${item.productName}: ${errorsOf(error).join('; ')}`);
        }
        continue;
      }
      const product = await this.products.findPublished(item.productId);
      if (!product) {
        warnings.push(`${item.productName}: ${PRODUCT_UNAVAILABLE_WARNING}`);
        continue;
      }
      try {
        await this.shoppingCart.addProduct(
          owner,
          product,
          item.quantity,
          item.attributes,
          now,
        );
        added += 1;
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
        warnings.push(`${item.productName}: ${errorsOf(error).join('; ')}`);
      }
    }

    return {
      Data: {
        AddedProducts: added,
        Warnings: warnings,
        TotalShoppingCartProducts: await this.cart.countProducts(
          owner,
          ShoppingCartType.ShoppingCart,
        ),
      },
      Message:
        warnings.length === 0 ? REORDERED_MESSAGE : REORDERED_PARTLY_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * The order, if the signed-in customer placed it. Other customers' orders
   * are a 404 too, so ids reveal nothing.
   */
  private async ownOrder(
    session: CustomerTokenClaims,
    orderId: number,
  ): Promise<{ customerId: number; order: Order }> {
    const [{ customerId }, order] = await Promise.all([
      this.sessions.load(session),
      this.orders.findById(orderId),
    ]);
    if (!order || order.customerId !== customerId) {
      throw new NotFoundException({
        message: ORDER_NOT_FOUND_MESSAGE,
        errors: [`There is no order ${orderId} in your order history`],
      });
    }
    return { customerId, order };
  }
}
