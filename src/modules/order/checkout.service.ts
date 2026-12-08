import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { formatPrice, roundMoney } from '../catalog/price.formatter.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  addressValues,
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
import {
  type AppliedDiscount,
  type DiscountCalculator,
  totalsByDiscount,
} from '../discount/discount-engine.js';
import {
  discountedSubTotal,
  discountedTotals,
  discountLine,
} from '../discount/discount-pricing.js';
import { DiscountService } from '../discount/discount.service.js';
import { PaymentService } from '../payment/payment.service.js';
import { orderSubTotal } from '../pricing/order-totals.js';
import { rolesOf } from '../security/permissions.js';
import type { AddressSettings } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import type { StorefrontSettings } from '../settings/setting-groups.js';
import type { StoreSettings } from '../settings/store-settings.js';
import { ShippingService } from '../shipping/shipping.service.js';
import { cartOwner, type CartOwner } from '../shopping-cart/cart-owner.js';
import { otherLines, stockedLine } from '../shopping-cart/cart-warnings.js';
import {
  CART_DISABLED_WARNING,
  toCartItemDto,
} from '../shopping-cart/cart.mapper.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import type { CheckoutPlan, PlannedLine } from './checkout-plan.js';
import type {
  CheckoutFormDto,
  CheckoutRequestDto,
  CheckoutSummaryResponseDto,
} from './dto/checkout.dto.js';
import type { OrderDetailsResponseDto } from './dto/order.dto.js';
import {
  type IdempotentRequest,
  requestHashOf,
  retriedOrder,
} from './idempotency.js';
import type { Order, OrderDiscount } from './schemas/order.schema.js';
import {
  toCheckoutSummaryDto,
  toOrderAddress,
  toOrderDetailsDto,
} from './order.mapper.js';
import { OrderProcessingService } from './order-processing.service.js';
import { OrderRepository } from './order.repository.js';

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

interface Checkout {
  customer: Customer | null;
  owner: CartOwner;
  settings: StoreSettings;
  storefront: StorefrontSettings;
  discounts: DiscountCalculator;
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

/** What each discount took off, as the order keeps it. */
const toOrderDiscounts = (
  applied: readonly AppliedDiscount[],
): OrderDiscount[] =>
  totalsByDiscount(applied).map(({ discount, amount }) => ({
    discountId: discount.discountId,
    name: discount.name,
    discountType: discount.discountType,
    couponCode: discount.couponCode,
    amount,
  }));

/**
 * Checkout without server-side checkout state, as the mobile app and
 * serverless need: every request carries the whole form, the summary shows
 * what confirming it would place, and confirming places it. The cart, the
 * addresses, the shipping options, the discounts and the totals are worked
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
    private readonly shipping: ShippingService,
    private readonly payments: PaymentService,
    private readonly discounts: DiscountService,
    private readonly orders: OrderRepository,
    private readonly processing: OrderProcessingService,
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
      await this.checkout(caller, now),
      request.Data,
    );
    return { Data: toCheckoutSummaryDto(plan), Message: '', ErrorList: [''] };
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
      requestHash: requestHashOf(request.Data),
    };
    const checkout = await this.checkout(caller, now);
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
      plan = await this.plan(checkout, form);
    } catch (error) {
      // An attempt running at the same time may have placed the order since
      // the lookup, emptying the cart: answer with that order.
      if (error instanceof BadRequestException) {
        const placed = await this.placedBefore(checkout, idempotent);
        if (placed) return placed;
      }
      throw error;
    }
    if (
      form.ExpectedTotal !== null &&
      form.ExpectedTotal !== undefined &&
      roundMoney(form.ExpectedTotal) !== plan.totals.total
    ) {
      throw new ConflictException({
        message: TOTAL_CHANGED_MESSAGE,
        errors: [
          `The total is now ${formatPrice(plan.totals.total)}; review the order and confirm it again`,
        ],
        data: toCheckoutSummaryDto(plan),
      });
    }
    return this.processing.placeOrder(plan, idempotent, now);
  }

  /**
   * Who checks out, with whose cart and discounts, under which store
   * settings.
   * @throws ServiceUnavailableException while the store is closed.
   */
  private async checkout(caller: CheckoutCaller, now: Date): Promise<Checkout> {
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
    const { calculator } = await this.discounts.forShopper(
      { owner, roles: customer ? rolesOf(customer) : [] },
      now,
    );
    return { customer, owner, settings, storefront, discounts: calculator };
  }

  /** The order the form would place from the cart as it is now. */
  private async plan(
    { customer, owner, settings, storefront, discounts }: Checkout,
    form: CheckoutFormDto,
  ): Promise<CheckoutPlan> {
    const cartLines = await this.cart.findByOwner(
      owner,
      ShoppingCartType.ShoppingCart,
    );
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
    const lines: (PlannedLine & { product: Product })[] = [];
    const applied: AppliedDiscount[] = [];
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
      const discounted = discountLine(
        discounts,
        product,
        resolution.variant.price,
        line.quantity,
      );
      applied.push(...discounted.applied);
      lines.push({
        cartLineId: line.id,
        product,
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
          unitPrice: discounted.unitPrice,
          subTotal: discounted.subTotal,
          discount: discounted.discount,
        },
      });
    }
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

    // Then shipping, which depends on the address and the cart.
    const shipping = await this.shipping.getOptions({
      items: lines.map((line) => ({
        isFreeShipping: line.product.isFreeShipping,
      })),
      subTotal: discountedSubTotal(discounts, subTotal),
      districtId: shippingAddress.districtId,
      cityId: shippingAddress.cityId,
    });
    // Without a choice, the first method that delivers, in display order.
    const chosen = form.ShippingMethodId ?? null;
    const option =
      chosen === null
        ? shipping.options.at(0)
        : shipping.options.find(
            (candidate) => candidate.shippingMethodId === chosen,
          );
    if (!option) {
      throw invalid(
        chosen === null
          ? 'No shipping method delivers to the address'
          : 'Data.ShippingMethodId must be a shipping method that delivers to the address',
      );
    }

    const totals = discountedTotals(discounts, {
      subTotal,
      shippingRate: option.rate,
      paymentFee: paymentMethod.additionalFee(settings),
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
      shippingMethod: {
        shippingMethodId: option.shippingMethodId,
        name: option.name,
      },
      freeShipping: shipping.freeShipping,
      paymentMethod,
      totals: totals.totals,
      discounts: toOrderDiscounts([...applied, ...totals.applied]),
      customerNote: text(form.CustomerNote),
    };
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
        errors.push(`${idField} needs a signed-in customer; send ${formField}`);
        return null;
      }
      const saved = customer.addresses?.find((a) => a.addressId === addressId);
      if (!saved) {
        errors.push(
          `${idField}: there is no address ${addressId} in your address book`,
        );
        return null;
      }
      // The directory or the settings may have changed since it was saved.
      const input = normalizeAddress(addressValues(saved));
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
}
