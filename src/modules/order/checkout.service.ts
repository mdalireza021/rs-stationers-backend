import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { catalogLineProblems } from '../catalog-lines/catalog-line.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import {
  type CouponPreview,
  CouponValidationService,
} from '../coupon/coupon-validation.service.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import {
  DEFAULT_SUCCESS_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
} from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { formatPrice, roundMoney } from '../catalog/price.formatter.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import {
  addressValues,
  defaultAddressIdOf,
  normalizeAddress,
  toAddressDraft,
} from '../customer/customer-address.mapper.js';
import { checkCustomerAddress } from '../customer/customer-address.validator.js';
import { text } from '../customer/customer.mapper.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import type { CustomerAddressFormDto } from '../customer/dto/customer-address.dto.js';
import type { CustomerAddressInput } from '../customer/schemas/customer-address.schema.js';
import type { Customer } from '../customer/schemas/customer.schema.js';
import { DirectoryService } from '../directory/directory.service.js';
import { OrderStockService } from '../inventory/order-stock.service.js';
import { CASH_ON_DELIVERY } from '../payment/cash-on-delivery.payment-method.js';
import { PaymentService } from '../payment/payment.service.js';
import {
  orderSubTotal,
  type OrderTotals,
  orderTotals,
} from '../pricing/order-totals.js';
import type { AddressSettings } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import type { StorefrontSettings } from '../settings/setting-groups.js';
import type { StoreSettings } from '../settings/store-settings.js';
import { qualifiesForFreeShipping } from '../shipping/shipping-rates.js';
import {
  type ResolvedShipping,
  ShippingResolverService,
} from '../shipping/shipping-resolver.service.js';
import {
  ShippingErrorCode,
  ShippingException,
} from '../shipping/shipping.errors.js';
import { CartStateRepository } from '../shopping-cart/cart-state.repository.js';
import { cartOwner, type CartOwner } from '../shopping-cart/cart-owner.js';
import { otherLines, stockedLine } from '../shopping-cart/cart-warnings.js';
import {
  CART_DISABLED_WARNING,
  toCartItemDto,
} from '../shopping-cart/cart.mapper.js';
import {
  ShoppingCartRepository,
  type StoredCartLine,
} from '../shopping-cart/shopping-cart.repository.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import type { CheckoutPlan, PlannedLine } from './checkout-plan.js';
import type {
  CheckoutFormDto,
  CheckoutRequestDto,
  CheckoutSummaryResponseDto,
  ShippingQuoteRequestDto,
  ShippingQuoteResponseDto,
} from './dto/checkout.dto.js';
import type { OrderDetailsResponseDto } from './dto/order.dto.js';
import {
  type IdempotentRequest,
  requestHashOf,
  retriedOrder,
} from './idempotency.js';
import type { Order, OrderItem } from './schemas/order.schema.js';
import {
  toCheckoutSummaryDto,
  toOrderAddress,
  toOrderDetailsDto,
} from './order.mapper.js';
import { variantLinesOf, variantOrderItem } from './variant-order-item.js';
import { OrderProcessingService } from './order-processing.service.js';
import { OrderRepository } from './order.repository.js';
import { ShippingQuoteService } from './shipping-quote.service.js';

export const SIGN_IN_TO_CHECK_OUT_MESSAGE = 'Please sign in to check out';
export const CART_EMPTY_MESSAGE = 'Your shopping cart is empty';
export const CART_NOT_READY_MESSAGE = 'Your cart cannot be checked out';
export const ORDER_PLACED_MESSAGE = 'Your order has been placed';
export const TOTAL_CHANGED_MESSAGE = 'The order total has changed';

/** Letters, digits, `-`, `_`, `:` and `.`; a UUID fits. */
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_\-:.]{8,100}$/;

/** Who is checking out. */
export interface CheckoutCaller {
  session: CustomerTokenClaims | null | undefined;
  client: ClientInfo | undefined;
}

/** A cart priced for the coupon screens. */
export interface PricedCart {
  items: OrderItem[];
  coupon: CouponPreview | null;
  /** After free delivery; null while there is no address. */
  shippingCharge: number | null;
  paymentFee: number;
  totals: OrderTotals;
}

interface Checkout {
  customer: Customer | null;
  owner: CartOwner;
  settings: StoreSettings;
  storefront: StorefrontSettings;
}

/** Message of the 503 answered while the store is closed. */
export const STORE_CLOSED_MESSAGE = 'The store is closed';

const invalid = (...errors: string[]): BadRequestException =>
  new BadRequestException({ message: VALIDATION_ERROR_MESSAGE, errors });

/**
 * The `Idempotency-Key` header, which lets a client retry a confirmation
 * safely.
 * @throws BadRequestException when it is missing or malformed.
 */
export function parseIdempotencyKey(header: string | undefined): string {
  const key = header?.trim();
  if (!key) throw invalid('Idempotency-Key header is required');
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw invalid(
      'Idempotency-Key must be 8 to 100 letters, digits, -, _, : or . (a UUID works)',
    );
  }
  return key;
}

/**
 * Checkout without server-side checkout state, as the mobile app and
 * serverless need: every request carries the whole form, the summary shows
 * what confirming it would place, and confirming places it. The cart, the
 * addresses, the shipping options, and the totals are worked
 * out the same way both times, from the cart as it is then.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly sessions: CustomerSessionService,
    private readonly settings: SettingsService,
    private readonly cart: ShoppingCartRepository,
    private readonly products: ProductRepository,
    private readonly variants: ProductVariantResolver,
    private readonly directory: DirectoryService,
    private readonly shipping: ShippingResolverService,
    private readonly quotes: ShippingQuoteService,
    private readonly payments: PaymentService,
    private readonly orders: OrderRepository,
    private readonly processing: OrderProcessingService,
    private readonly catalog: CatalogLineRepository,
    private readonly stock: OrderStockService,
    private readonly coupons: CouponValidationService,
    private readonly cartStates: CartStateRepository,
  ) {}

  /**
   * What the order would be if confirmed now.
   * @throws UnauthorizedException for a guest while guest checkout is off.
   * @throws BadRequestException when the cart is empty or cannot be bought
   *   as it is, or the form is invalid.
   */
  async summary(
    caller: CheckoutCaller,
    request: CheckoutRequestDto,
    now: Date = new Date(),
  ): Promise<CheckoutSummaryResponseDto> {
    const plan = await this.plan(
      await this.checkout(caller),
      request.Data,
      now,
    );
    return {
      Data: this.summaryOf(plan, now),
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * How the address would be delivered and at what charge, with a quote to
   * place the order with. Needs no cart.
   * @throws as `summary`, for the caller and the address.
   */
  async shippingQuote(
    caller: CheckoutCaller,
    { Data: form }: ShippingQuoteRequestDto,
    now: Date = new Date(),
  ): Promise<ShippingQuoteResponseDto> {
    const { customer, owner } = await this.checkout(caller);
    const errors: string[] = [];
    const address = await this.address(
      customer,
      form.ShippingAddressId,
      form.ShippingAddress,
      'Shipping',
      await this.settings.getAddressSettings(),
      errors,
    );
    if (!address) throw invalid(...errors);
    const shipping = await this.shipping.resolve(
      address.districtId,
      address.cityId,
    );
    const quote = this.quotes.sign(owner.key, shipping, now);
    return {
      Data: {
        ShippingQuote: quote.token,
        ExpiresAt: quote.expiresAt,
        ShippingMethodId: shipping.shippingMethodId,
        ShippingMethodName: shipping.name,
        Description: shipping.description,
        ShippingCharge: shipping.charge,
        FormattedShippingCharge: formatPrice(shipping.charge),
      },
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * The customer's cart with `code` applied, or without a coupon when null:
   * every amount is worked out here, from the cart as it is now. The delivery
   * address is the one given, else the customer's default; without either the
   * delivery charge is not known yet. The store's minimum order is left to
   * checkout.
   * @throws CouponException when the code does not apply.
   * @throws BadRequestException when the cart is empty and a code is given, or
   *   a line cannot be bought as it is.
   * @throws ShippingException when the given address cannot be delivered to.
   */
  async priceCart(
    caller: CheckoutCaller,
    code: string | null,
    addressId: number | null | undefined,
    now: Date = new Date(),
  ): Promise<PricedCart> {
    const { customer, owner, settings, storefront } =
      await this.checkout(caller);
    const cartLines = await this.cartLines(owner);
    if (cartLines.length === 0 && code) {
      throw new BadRequestException({
        message: CART_EMPTY_MESSAGE,
        errors: ['Add products to your cart first'],
      });
    }
    const { lines, problems } = await this.priceLines(
      cartLines,
      storefront,
      now,
    );
    if (cartLines.length > 0 && problems.length > 0) {
      throw new BadRequestException({
        message: CART_NOT_READY_MESSAGE,
        errors: problems,
      });
    }
    const subTotal = orderSubTotal(lines.map((line) => line.item.subTotal));
    const shipping =
      lines.length > 0 ? await this.deliveryTo(customer, addressId) : undefined;
    const delivery =
      shipping === undefined
        ? null
        : qualifiesForFreeShipping(
              lines,
              subTotal,
              settings.freeShippingOverAmount,
            )
          ? 0
          : shipping.charge;
    const coupon = await this.coupon(
      code,
      customer,
      lines.map((line) => line.item),
      subTotal,
      delivery,
      now,
    );
    const discount = Number(coupon?.discountAmount ?? 0);
    const shippingCharge =
      delivery === null
        ? null
        : roundMoney(delivery - Number(coupon?.shippingDiscountAmount ?? 0));
    const paymentFee =
      lines.length > 0
        ? (this.payments.find(CASH_ON_DELIVERY)?.additionalFee(settings) ?? 0)
        : 0;
    return {
      items: lines.map((line) => line.item),
      coupon,
      shippingCharge,
      paymentFee,
      totals: orderTotals({
        subTotal,
        subTotalDiscount: discount,
        shipping: shippingCharge ?? 0,
        paymentFee,
        discount: 0,
      }),
    };
  }

  /**
   * How the cart would be delivered; undefined while no address says where.
   * Only an address the caller named is reported when it cannot be used.
   */
  private async deliveryTo(
    customer: Customer | null,
    addressId: number | null | undefined,
  ): Promise<ResolvedShipping | undefined> {
    const wanted =
      addressId ?? (customer ? defaultAddressIdOf(customer) : null);
    const saved = customer?.addresses?.find((a) => a.addressId === wanted);
    if (addressId && !saved) {
      throw new ShippingException(
        ShippingErrorCode.AddressNotFound,
        `There is no address ${addressId} in your address book`,
      );
    }
    if (!saved) return undefined;
    const { districtId, cityId } = normalizeAddress(addressValues(saved));
    if (districtId === null) return undefined;
    try {
      await this.assertDeliveryPlace('Shipping', districtId, cityId);
      return await this.shipping.resolve(districtId, cityId);
    } catch (error) {
      if (!addressId && error instanceof ShippingException) return undefined;
      throw error;
    }
  }

  /** The summary of a plan, with a fresh quote for its shipping. */
  private summaryOf(
    plan: CheckoutPlan,
    now: Date,
  ): CheckoutSummaryResponseDto['Data'] {
    const quote = this.quotes.sign(plan.owner.key, plan.shipping, now);
    return {
      ...toCheckoutSummaryDto(plan),
      ShippingQuote: quote.token,
      ShippingQuoteExpiresAt: quote.expiresAt,
    };
  }

  /**
   * Places the order. A retry with the same idempotency key and body returns
   * the order the first attempt placed, without placing another, even while
   * that attempt is still running.
   * @throws as `summary`; BadRequestException for a bad idempotency key;
   *   ConflictException when the total is not `ExpectedTotal`, or stock ran
   *   out or the cart changed meanwhile; UnprocessableEntityException when
   *   the key placed an order with another body.
   */
  async confirm(
    caller: CheckoutCaller,
    request: CheckoutRequestDto,
    idempotencyKeyHeader: string | undefined,
    now: Date = new Date(),
  ): Promise<OrderDetailsResponseDto> {
    const idempotent: IdempotentRequest = {
      idempotencyKey: parseIdempotencyKey(idempotencyKeyHeader),
      // A retry may carry a newer quote and is still the same order.
      requestHash: requestHashOf({
        ...request.Data,
        ShippingQuote: undefined,
      }),
    };
    const checkout = await this.checkout(caller);
    const order =
      (await this.placedBefore(checkout, idempotent)) ??
      (await this.place(checkout, request.Data, idempotent, now));
    return {
      Data: toOrderDetailsDto(order),
      Message: ORDER_PLACED_MESSAGE,
      ErrorList: [''],
    };
  }

  /** The order an earlier attempt of this request placed, if any. */
  private async placedBefore(
    { owner }: Checkout,
    { idempotencyKey, requestHash }: IdempotentRequest,
  ): Promise<Order | null> {
    const order = await this.orders.findByIdempotencyKey(
      owner.key,
      idempotencyKey,
    );
    return order && retriedOrder(order, requestHash);
  }

  private async place(
    checkout: Checkout,
    form: CheckoutFormDto,
    idempotent: IdempotentRequest,
    now: Date,
  ): Promise<Order> {
    let plan: CheckoutPlan;
    try {
      plan = await this.plan(checkout, form, now);
    } catch (error) {
      // An attempt running at the same time may have placed the order since
      // the lookup, emptying the cart: answer with that order.
      if (error instanceof HttpException) {
        const placed = await this.placedBefore(checkout, idempotent);
        if (placed) return placed;
      }
      throw error;
    }
    this.quotes.verify(
      form.ShippingQuote,
      plan.owner.key,
      plan.shipping,
      now,
      this.summaryOf(plan, now),
    );
    if (
      form.ExpectedTotal !== null &&
      form.ExpectedTotal !== undefined &&
      roundMoney(form.ExpectedTotal) !== plan.totals.total
    ) {
      // A double tap: the first attempt may have just placed the order.
      const placed = await this.placedBefore(checkout, idempotent);
      if (placed) return placed;
      throw new ConflictException({
        message: TOTAL_CHANGED_MESSAGE,
        errors: [
          `The total is now ${formatPrice(plan.totals.total)}; review the order and confirm it again`,
        ],
        data: this.summaryOf(plan, now),
      });
    }
    return this.processing.placeOrder(plan, idempotent, now);
  }

  /**
   * The variants of the cart's variant lines, by row id, as the database has
   * them now, overdue checkout holds freed first.
   */
  private async cartVariants(cartLines: readonly StoredCartLine[], now: Date) {
    const rowIds = cartLines.flatMap((line) => line.variantRowId ?? []);
    let variants = await this.catalog.byRowIds(rowIds);
    const freed = await this.stock.expireOverdue(
      variants.map((variant) => variant.variantId),
      now,
    );
    if (freed > 0) variants = await this.catalog.byRowIds(rowIds);
    return new Map(variants.map((v) => [v.variantRowId, v]));
  }

  /**
   * Who checks out, with whose cart, under which store
   * settings.
   * @throws ServiceUnavailableException while the store is closed.
   */
  private async checkout(caller: CheckoutCaller): Promise<Checkout> {
    const [customer, { store: settings, storefront }] = await Promise.all([
      caller.session ? this.sessions.load(caller.session) : null,
      this.settings.getSettings(),
    ]);
    if (storefront.storeClosed) {
      throw new ServiceUnavailableException({
        message: STORE_CLOSED_MESSAGE,
        errors: ['The store is closed for now; try again later'],
      });
    }
    if (!customer && !settings.anonymousCheckoutAllowed) {
      throw new UnauthorizedException({
        message: SIGN_IN_TO_CHECK_OUT_MESSAGE,
        errors: ['Sign in or register to check out'],
      });
    }
    const owner = cartOwner(
      customer ? { customerId: customer.customerId } : null,
      caller.client,
    );
    return { customer, owner, settings, storefront };
  }

  /** The order the form would place from the cart as it is now. */
  private async plan(
    { customer, owner, settings, storefront }: Checkout,
    form: CheckoutFormDto,
    now: Date,
  ): Promise<CheckoutPlan> {
    // Read before the cart: an order placed meanwhile empties the cart and
    // clears the code, and must not leave this plan with only the first.
    const couponCode =
      form.CouponCode ??
      (customer ? await this.cartStates.couponCode(owner) : null);
    const cartLines = await this.cartLines(owner);
    if (cartLines.length === 0) {
      throw new BadRequestException({
        message: CART_EMPTY_MESSAGE,
        errors: ['Add products to your cart before checking out'],
      });
    }

    // The form first: an address or a payment method the customer must fix.
    const errors: string[] = [];
    const addressSettings = await this.settings.getAddressSettings();
    const shippingAddress = await this.address(
      customer,
      form.ShippingAddressId,
      form.ShippingAddress,
      'Shipping',
      addressSettings,
      errors,
    );
    const billingAddress = await this.address(
      customer,
      form.BillingAddressId,
      form.BillingAddress,
      'Billing',
      addressSettings,
      errors,
    );
    const paymentMethod = this.payments.find(form.PaymentMethod);
    if (!paymentMethod) {
      errors.push(
        `Data.PaymentMethod must be one of: ${this.payments.systemNames().join(', ')}`,
      );
    }
    if (errors.length > 0 || !shippingAddress || !paymentMethod) {
      throw invalid(...errors);
    }

    // Then the cart: every line must be buyable as it is, as the cart shows.
    const { lines, problems } = await this.priceLines(
      cartLines,
      storefront,
      now,
    );
    const subTotal = orderSubTotal(lines.map((line) => line.item.subTotal));
    if (problems.length === 0 && subTotal < settings.orderMinimumSubtotal) {
      problems.push(
        `Minimum order sub-total amount is ${formatPrice(settings.orderMinimumSubtotal)}`,
      );
    }
    if (problems.length > 0) {
      throw new BadRequestException({
        message: CART_NOT_READY_MESSAGE,
        errors: problems,
      });
    }

    // Then shipping: the district decides the method and its charge.
    const shipping = await this.shipping.resolve(
      shippingAddress.districtId,
      shippingAddress.cityId,
    );
    const freeShipping = qualifiesForFreeShipping(
      lines,
      subTotal,
      settings.freeShippingOverAmount,
    );

    // The store's free delivery first; a coupon takes from what is left.
    const delivery = freeShipping ? 0 : shipping.charge;
    const coupon = await this.coupon(
      couponCode,
      customer,
      lines.map((line) => line.item),
      subTotal,
      delivery,
      now,
    );
    const discount = Number(coupon?.discountAmount ?? 0);
    const shippingDiscount = Number(coupon?.shippingDiscountAmount ?? 0);

    const totals = orderTotals({
      subTotal,
      subTotalDiscount: discount,
      shipping: delivery - shippingDiscount,
      paymentFee: paymentMethod.additionalFee(settings),
      discount: 0,
    });

    const billing = billingAddress ?? shippingAddress;
    const names = await this.directory.names([
      shippingAddress.cityId,
      billing.cityId,
    ]);
    return {
      owner,
      customer,
      lines: lines.map(({ cartLineId, item }) => ({ cartLineId, item })),
      shippingAddress: toOrderAddress(shippingAddress, names),
      billingAddress: toOrderAddress(billing, names),
      shipping,
      freeShipping,
      paymentMethod,
      totals,
      discounts: coupon
        ? [
            {
              name: coupon.name,
              couponCode: coupon.code,
              amount: roundMoney(discount + shippingDiscount),
            },
          ]
        : [],
      customerNote: text(form.CustomerNote),
      coupon,
    };
  }

  private cartLines(owner: CartOwner): Promise<StoredCartLine[]> {
    return this.cart.findByOwner(owner, ShoppingCartType.ShoppingCart);
  }

  /** The cart's lines as they would be ordered, and what stops any of them. */
  private async priceLines(
    cartLines: StoredCartLine[],
    storefront: StorefrontSettings,
    now: Date,
  ) {
    const products = new Map(
      (
        await this.products.findPublishedByIds(
          cartLines.map((line) => line.productId),
        )
      ).map((product) => [product.productId, product]),
    );
    const problems: string[] = storefront.shoppingCartEnabled
      ? []
      : [CART_DISABLED_WARNING];
    const lines: (PlannedLine & { isFreeShipping: boolean })[] = [];
    const variants = await this.cartVariants(cartLines, now);
    const resolved = cartLines.map((line) => {
      const product = products.get(line.productId) ?? null;
      const resolution = product
        ? this.variants.resolve(product, line.attributes)
        : null;
      return { line, product, resolution };
    });
    // A product's limits and stock count all its lines together.
    const besides = otherLines(
      resolved.map(({ line, product, resolution }) =>
        stockedLine(line.quantity, product, resolution),
      ),
    );
    for (const [index, { line, product, resolution }] of resolved.entries()) {
      if (line.variantRowId) {
        const variant = variants.get(line.variantRowId);
        const warnings = catalogLineProblems(variant, line.quantity);
        const item =
          variant && warnings.length === 0
            ? variantOrderItem(variant, line.quantity, now)
            : null;
        if (!variant || !item) {
          const name = variant?.productName ?? 'A product in your cart';
          problems.push(...warnings.map((warning) => `${name}: ${warning}`));
          continue;
        }
        lines.push({
          cartLineId: line.id,
          isFreeShipping: variant.isFreeShipping,
          item,
        });
        continue;
      }
      const priced = toCartItemDto(line, product, resolution, {
        otherLines: besides[index],
      });
      if (
        !product ||
        !resolution?.ok ||
        priced.Warnings.length > 0 ||
        priced.UnitPrice === null ||
        priced.SubTotal === null
      ) {
        const name = product?.name ?? `Product ${line.productId}`;
        problems.push(
          ...priced.Warnings.map((warning) => `${name}: ${warning}`),
        );
        continue;
      }
      lines.push({
        cartLineId: line.id,
        isFreeShipping: product.isFreeShipping,
        item: {
          productId: product.productId,
          productName: product.name,
          productSeName: product.seName,
          sku: priced.Sku,
          attributes: resolution.variant.selections,
          attributeInfo: priced.AttributeInfo,
          stockKey: resolution.variant.stockKey,
          pictureUrl: priced.Picture?.ThumbImageUrl ?? null,
          quantity: line.quantity,
          unitPrice: priced.UnitPrice,
          subTotal: priced.SubTotal,
          discount: 0,
        },
      });
    }
    return { lines, problems };
  }

  /**
   * What the form's coupon takes off these lines; null without a code.
   * @throws CouponException when it does not apply.
   * @throws ConflictException when a price changed while this was worked out.
   */
  private async coupon(
    code: string | null | undefined,
    customer: Customer | null,
    items: readonly OrderItem[],
    subTotal: number,
    delivery: number | null,
    now: Date,
  ): Promise<CouponPreview | null> {
    if (!code?.trim()) return null;
    const variants = variantLinesOf(items);
    const coupon = await this.coupons.preview({
      codes: [code],
      customerId: customer?.customerId ?? null,
      lines: variants,
      hasUnsupportedLines: variants.length !== items.length,
      shippingCharge: delivery,
      now,
    });
    // The discount must be of the very prices the order shows.
    if (Number(coupon.subtotal) !== subTotal) {
      throw new ConflictException({
        message: TOTAL_CHANGED_MESSAGE,
        errors: ['A price changed; review the order again'],
      });
    }
    return coupon;
  }

  /**
   * The address the form gives as an address book id or a whole address, or
   * null with the problems added to `errors`. A billing address may be left
   * out (null, no error): the delivery address is billed.
   */
  private async address(
    customer: Customer | null,
    addressId: number | null | undefined,
    form: CustomerAddressFormDto | null | undefined,
    kind: 'Shipping' | 'Billing',
    settings: AddressSettings,
    errors: string[],
  ): Promise<CustomerAddressInput | null> {
    const idField = `Data.${kind}AddressId`;
    const formField = `Data.${kind}Address`;
    const hasId = addressId !== null && addressId !== undefined;
    const hasForm = form !== null && form !== undefined;

    if (hasId && hasForm) {
      errors.push(`Send ${idField} or ${formField}, not both`);
      return null;
    }
    if (hasId) {
      if (!customer) {
        throw new ShippingException(
          ShippingErrorCode.AddressAccessDenied,
          `${idField} needs a signed-in customer; send ${formField}`,
        );
      }
      const saved = customer.addresses?.find((a) => a.addressId === addressId);
      if (!saved) {
        throw new ShippingException(
          ShippingErrorCode.AddressNotFound,
          `${idField}: there is no address ${addressId} in your address book`,
        );
      }
      // The directory or the settings may have changed since it was saved.
      const input = normalizeAddress(addressValues(saved));
      await this.assertDeliveryPlace(kind, input.districtId, input.cityId);
      const check = checkCustomerAddress(
        input,
        await this.directory.addressChoices(input.districtId),
        settings,
      );
      if (!check.valid) {
        errors.push(
          `${idField}: address ${addressId} is no longer valid; edit it or choose another`,
        );
        return null;
      }
      return check.address;
    }
    if (hasForm) {
      const draft = toAddressDraft(form);
      await this.assertDeliveryPlace(kind, draft.districtId, draft.cityId);
      const check = checkCustomerAddress(
        draft,
        await this.directory.addressChoices(draft.districtId),
        settings,
      );
      if (!check.valid) {
        errors.push(
          ...check.errors.map((error) =>
            error.replace(/^Data\./, `${formField}.`),
          ),
        );
        return null;
      }
      return check.address;
    }
    if (kind === 'Shipping') {
      errors.push(`${idField} or ${formField} is required`);
    }
    return null;
  }

  /**
   * Names what is wrong with a delivery address's district and area with a
   * code, before the address rules report it as a form error.
   */
  private async assertDeliveryPlace(
    kind: 'Shipping' | 'Billing',
    districtId: number | null,
    cityId: number | null,
  ): Promise<void> {
    if (kind === 'Shipping' && districtId !== null) {
      await this.shipping.assertPlace(districtId, cityId);
    }
  }
}
