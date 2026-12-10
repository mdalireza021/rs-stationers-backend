import { addressText } from '../directory/stored-address.js';
import type { AddressSettings } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import {
  type CatalogLine,
  catalogLineProblems,
} from '../catalog-lines/catalog-line.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import { formatPrice, roundMoney } from '../catalog/price.formatter.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import { normalizeAddress } from '../customer/customer-address.mapper.js';
import { checkCustomerAddress } from '../customer/customer-address.validator.js';
import {
  ADMIN_FIELDS,
  type FieldNaming,
} from '../customer/customer-profile.validator.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import type { AdminCustomerAddressFormDto } from '../customer/dto/admin/admin-customer-form.dto.js';
import type { CustomerAddressInput } from '../customer/schemas/customer-address.schema.js';
import { DirectoryService } from '../directory/directory.service.js';
import { DiscountService } from '../discount/discount.service.js';
import {
  OrderStockService,
  OrderStockShortError,
} from '../inventory/order-stock.service.js';
import { rolesOf } from '../security/permissions.js';
import { qualifiesForFreeShipping } from '../shipping/shipping-rates.js';
import { ShippingResolverService } from '../shipping/shipping-resolver.service.js';
import { toCartItemDto } from '../shopping-cart/cart.mapper.js';
import type {
  AdminOrderAddressesFormDto,
  AdminOrderDto,
  AdminOrderItemsFormDto,
} from './dto/admin-order.dto.js';
import {
  editedTotals,
  editNote,
  type EditLineRequest,
  itemLabel,
  lineKey,
  planItems,
  repeatedLines,
  type StockChange,
  totalsFields,
} from './order-edit.js';
import { stateOf, toAdminOrderDto, toOrderAddress } from './order.mapper.js';
import { OrderRepository } from './order.repository.js';
import { editability } from './order-state.js';
import { variantLinesOf, variantOrderItem } from './variant-order-item.js';
import type {
  Order,
  OrderAddress,
  OrderItem,
  OrderNote,
} from './schemas/order.schema.js';

export const ORDER_NOT_EDITABLE_MESSAGE = 'The order cannot be edited';
export const ORDER_EDIT_STALE_MESSAGE = 'The order has changed';
export const NOT_ENOUGH_STOCK_MESSAGE = 'Not enough stock';

const invalid = (...errors: string[]): BadRequestException =>
  new BadRequestException({ message: VALIDATION_ERROR_MESSAGE, errors });

const stale = (): ConflictException =>
  new ConflictException({
    message: ORDER_EDIT_STALE_MESSAGE,
    errors: [
      'Someone changed the order since it was read; reload it and edit again',
    ],
  });

/** Admin field names under a body property, e.g. `shippingAddress.phone`. */
const under = (property: string): FieldNaming => ({
  ...ADMIN_FIELDS,
  field: (name) => `${property}.${ADMIN_FIELDS.field(name)}`,
});

type EditForm = Pick<
  AdminOrderItemsFormDto,
  | 'updatedAt'
  | 'recalculateShipping'
  | 'orderShipping'
  | 'note'
  | 'displayNoteToCustomer'
>;

/**
 * Edits a placed order's items and addresses, as nopCommerce's order edit,
 * while it is Pending, Confirmed or Processing, not shipped and not paid:
 *
 * - Kept items keep their unit price and discount per unit; new lines are
 *   priced now with the customer's unlimited product discounts (no coupon
 *   codes); an administrator may set a unit price.
 * - The placed subtotal and order discounts are kept, capped at what they
 *   come off. Shipping changes only when asked to.
 * - Stock follows the quantities, and the order saves only if it is still as
 *   the administrator read it (`updatedAt`), in one transaction.
 * - A note says what changed. The customer gets no email.
 */
@Injectable()
export class OrderEditService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly products: ProductRepository,
    private readonly variants: ProductVariantResolver,
    private readonly discounts: DiscountService,
    private readonly customers: CustomerRepository,
    private readonly shipping: ShippingResolverService,
    private readonly directory: DirectoryService,
    private readonly transactions: TransactionRunner,
    private readonly settings: SettingsService,
    private readonly catalog: CatalogLineRepository,
    private readonly stock: OrderStockService,
  ) {}

  /**
   * Replaces the order's items.
   * @throws BadRequestException for a line that repeats another, or a new
   *   line that cannot be bought; for a shipping method that no longer
   *   delivers to the address.
   * @throws NotFoundException when there is no such order.
   * @throws ConflictException when the order cannot be edited, changed
   *   since it was read, or a stock runs short.
   */
  async editItems(
    orderId: number,
    form: AdminOrderItemsFormDto,
    now: Date = new Date(),
  ): Promise<AdminOrderDto> {
    const order = await this.editableOrder(orderId, form.updatedAt);
    checkShippingChoice(form);
    checkLines(form);
    const requests: EditLineRequest[] = form.items.map((line) => ({
      productId: line.productId ?? 0,
      ...(line.variantId === undefined ? {} : { variantId: line.variantId }),
      attributes: (line.attributes ?? []).map(({ attributeId, valueIds }) => ({
        attributeId,
        valueIds: [...new Set(valueIds)],
      })),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    }));
    const repeated = repeatedLines(requests);
    if (repeated.length > 0) throw invalid(...repeated);

    const products = await this.productsOf([
      ...requests.map((request) => request.productId),
      ...order.items.map((item) => item.productId),
    ]);
    const added = await this.priceNewLines(order, requests, products, now);
    const plan = planItems(order.items, requests, added);
    const shipping = await this.shippingFor(
      order,
      form,
      plan.items,
      order.shippingAddress,
      products,
    );
    const totals = editedTotals(order, plan.items, shipping.orderShipping);
    const changes = [...plan.changes, ...shippingChange(order, shipping)];

    // Stock first, most likely to fail: taking it, then putting back, then
    // the order, which throws to undo the stock if it changed meanwhile.
    const taken = plan.stock.filter((change) => change.quantity > 0);
    const returned = plan.stock.filter((change) => change.quantity < 0);
    const variantLines = variantLinesOf(plan.items);
    const movesVariants =
      variantLines.length > 0 || variantLinesOf(order.items).length > 0;
    const reservationCode = movesVariants
      ? await this.stock.newReservationCode()
      : 0;
    const saved = await this.transactions
      .run(async (session) => {
        for (const change of taken) {
          const reserved = await this.products.reserveStock(
            change.productId,
            change.stockKey,
            change.quantity,
            session,
          );
          if (!reserved) throw notEnoughStock(change, plan.items);
        }
        for (const change of returned) {
          await this.products.releaseStock(
            change.productId,
            change.stockKey,
            -change.quantity,
            session,
          );
        }
        const edited = await this.orders.applyEdit(
          orderId,
          form.updatedAt,
          { items: plan.items, ...totalsFields(totals), ...shipping.method },
          notes(form, editNote(changes, order.orderTotal, totals.total), now),
          session,
        );
        if (!edited) throw stale();
        // After the order row, as shipping and cancelling lock it first too.
        if (movesVariants) {
          await this.stock.hold(
            orderId,
            variantLines,
            null,
            reservationCode,
            session,
          );
        }
        return edited;
      })
      .catch((error: unknown) => {
        if (!(error instanceof OrderStockShortError)) throw error;
        throw new ConflictException({
          message: NOT_ENOUGH_STOCK_MESSAGE,
          errors: plan.items
            .filter((item) => error.variantIds.includes(item.variantId ?? 0))
            .map(
              (item) =>
                `${itemLabel(item)}: not enough in stock, or no longer sold`,
            ),
        });
      });
    return toAdminOrderDto(saved);
  }

  /**
   * Replaces the delivery or billing address, or both.
   * @throws BadRequestException when neither is given or one breaks an
   *   address rule; for a shipping method that does not deliver there.
   * @throws NotFoundException when there is no such order.
   * @throws ConflictException when the order cannot be edited or changed
   *   since it was read.
   */
  async editAddresses(
    orderId: number,
    form: AdminOrderAddressesFormDto,
    now: Date = new Date(),
  ): Promise<AdminOrderDto> {
    const order = await this.editableOrder(orderId, form.updatedAt);
    checkShippingChoice(form);
    if (!form.shippingAddress && !form.billingAddress) {
      throw invalid('Give shippingAddress, billingAddress or both');
    }
    const errors: string[] = [];
    const addressSettings = await this.settings.getAddressSettings();
    const shippingInput = await this.validAddress(
      form.shippingAddress,
      'shippingAddress',
      addressSettings,
      errors,
    );
    const billingInput = await this.validAddress(
      form.billingAddress,
      'billingAddress',
      addressSettings,
      errors,
    );
    if (errors.length > 0) throw invalid(...errors);

    const names = await this.directory.names([
      shippingInput?.cityId ?? null,
      billingInput?.cityId ?? null,
    ]);
    const shippingAddress = shippingInput
      ? toOrderAddress(shippingInput, names)
      : order.shippingAddress;
    const billingAddress = billingInput
      ? toOrderAddress(billingInput, names)
      : order.billingAddress;
    const products = form.recalculateShipping
      ? await this.productsOf(order.items.map((item) => item.productId))
      : new Map<number, Product>();
    const shipping = await this.shippingFor(
      order,
      form,
      order.items,
      shippingAddress,
      products,
    );
    const totals = editedTotals(order, order.items, shipping.orderShipping);
    const changes = [
      ...(shippingInput
        ? [`delivery address now ${describe(shippingAddress)}`]
        : []),
      ...(billingInput
        ? [`billing address now ${describe(billingAddress)}`]
        : []),
      ...shippingChange(order, shipping),
    ];

    const saved = await this.orders.applyEdit(
      orderId,
      form.updatedAt,
      {
        shippingAddress,
        billingAddress,
        ...totalsFields(totals),
        ...shipping.method,
      },
      notes(form, editNote(changes, order.orderTotal, totals.total), now),
    );
    if (!saved) throw stale();
    return toAdminOrderDto(saved);
  }

  /** The order, if it can be edited and is still as read. */
  private async editableOrder(
    orderId: number,
    updatedAt: Date,
  ): Promise<Order> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw new NotFoundException({
        message: 'Order not found',
        errors: [`There is no order with id ${orderId}`],
      });
    }
    const check = editability(stateOf(order));
    if (!check.editable) {
      throw new ConflictException({
        message: ORDER_NOT_EDITABLE_MESSAGE,
        errors: [check.reason],
      });
    }
    if (order.updatedAt?.getTime() !== updatedAt.getTime()) throw stale();
    return order;
  }

  private async productsOf(
    productIds: readonly number[],
  ): Promise<Map<number, Product>> {
    const products = await this.products.findPublishedByIds([
      ...new Set(productIds),
    ]);
    return new Map(products.map((product) => [product.productId, product]));
  }

  /**
   * The lines the order does not have yet, priced now, by `lineKey`.
   * @throws BadRequestException when one cannot be bought.
   */
  private async priceNewLines(
    order: Order,
    requests: readonly EditLineRequest[],
    products: ReadonlyMap<number, Product>,
    now: Date,
  ): Promise<Map<string, OrderItem>> {
    const keyOf = (line: EditLineRequest | OrderItem) =>
      lineKey(line.productId, line.attributes, line.variantId);
    const have = new Set(order.items.map(keyOf));
    const fresh = requests
      .map((request, index) => ({ request, index }))
      .filter(({ request }) => !have.has(keyOf(request)));
    if (fresh.length === 0) return new Map();
    const variants = await this.catalog.byCodes(
      fresh.flatMap(({ request }) => request.variantId ?? []),
    );

    const customer =
      order.customerId === null
        ? null
        : await this.customers.findByCustomerId(order.customerId);
    const discounts = await this.discounts.forOrderEdit(
      {
        customerId: order.customerId,
        roles: customer ? rolesOf(customer) : [],
      },
      now,
    );

    const errors: string[] = [];
    const priced = new Map<string, OrderItem>();
    for (const { request, index } of fresh) {
      if (request.variantId !== undefined) {
        const item = newVariantItem(
          variants.find((v) => v.variantId === request.variantId),
          request.quantity,
          now,
        );
        if (typeof item === 'string') {
          errors.push(`items[${index}].variantId: ${item}`);
        } else {
          priced.set(keyOf(request), item);
        }
        continue;
      }
      const product = products.get(request.productId);
      if (!product) {
        errors.push(
          `items[${index}].productId: product ${request.productId} is not for sale`,
        );
        continue;
      }
      const resolution = this.variants.resolve(product, [
        ...request.attributes,
      ]);
      if (
        !resolution.ok ||
        !resolution.variant.isSelectionComplete ||
        !resolution.variant.isAvailable
      ) {
        errors.push(
          ...(resolution.ok
            ? [
                `items[${index}].attributes: ${product.name} is not sold with these attribute values`,
              ]
            : resolution.errors.map(
                (error) => `items[${index}].attributes: ${error}`,
              )),
        );
        continue;
      }
      const { variant } = resolution;
      const line = toCartItemDto(
        {
          id: 0, // not a cart line
          productId: product.productId,
          attributes: variant.selections,
          attributesKey: variant.selectionKey,
          quantity: request.quantity,
        },
        product,
        resolution,
        { discounts, warnings: [] },
      );
      if (line.UnitPrice === null || line.SubTotal === null) {
        errors.push(`items[${index}]: ${product.name} has no price`);
        continue;
      }
      priced.set(lineKey(product.productId, request.attributes), {
        productId: product.productId,
        productName: product.name,
        productSeName: product.seName,
        sku: line.Sku,
        attributes: variant.selections,
        attributeInfo: line.AttributeInfo,
        stockKey: variant.stockKey,
        pictureUrl: line.Picture?.ThumbImageUrl ?? null,
        quantity: request.quantity,
        unitPrice: line.UnitPrice,
        subTotal: line.SubTotal,
        discount: line.Discount,
      });
    }
    if (errors.length > 0) throw invalid(...errors);
    return priced;
  }

  /**
   * The order's shipping after the edit: as given, priced again for the
   * address and items, or as it was. Pricing again takes the method of the
   * address's district today; nothing else changes an order's shipping.
   * @throws ShippingException when the district cannot be delivered to.
   */
  private async shippingFor(
    order: Order,
    form: EditForm,
    items: readonly OrderItem[],
    address: OrderAddress,
    products: ReadonlyMap<number, Product>,
  ): Promise<EditedShipping> {
    if (form.orderShipping !== undefined) {
      return { orderShipping: roundMoney(form.orderShipping) };
    }
    if (!form.recalculateShipping) {
      return { orderShipping: order.orderShipping };
    }

    const { subTotal, subTotalDiscount } = editedTotals(
      order,
      items,
      order.orderShipping,
    );
    const resolved = await this.shipping.resolve(
      address.districtId,
      address.cityId,
    );
    const { freeShippingOverAmount } = await this.settings.getStoreSettings();
    const variants = await this.catalog.byCodes(
      variantLinesOf(items).map((line) => line.variantId),
    );
    const free = qualifiesForFreeShipping(
      items.map((item) => ({
        isFreeShipping:
          (item.variantId === undefined
            ? products.get(item.productId)?.isFreeShipping
            : variants.find((v) => v.variantId === item.variantId)
                ?.isFreeShipping) ?? false,
      })),
      roundMoney(subTotal - subTotalDiscount),
      freeShippingOverAmount,
    );
    return {
      orderShipping: free ? 0 : resolved.charge,
      method: {
        shippingMethodId: resolved.shippingMethodId,
        shippingMethodName: resolved.name,
        shippingPriceVersion: resolved.priceVersion,
        shippingBaseCharge: resolved.charge,
      },
    };
  }

  /** The address in the form, checked, or null when there is none. */
  private async validAddress(
    form: AdminCustomerAddressFormDto | undefined,
    property: string,
    settings: AddressSettings,
    errors: string[],
  ): Promise<CustomerAddressInput | null> {
    if (!form) return null;
    const draft = normalizeAddress(form);
    const choices = await this.directory.addressChoices(draft.districtId);
    const check = checkCustomerAddress(
      draft,
      choices,
      settings,
      under(property),
    );
    if (check.valid) return check.address;
    errors.push(...check.errors);
    return null;
  }
}

/** A variant as a new order line, or why it cannot be one. */
function newVariantItem(
  variant: CatalogLine | undefined,
  quantity: number,
  now: Date,
): OrderItem | string {
  // The stock is checked when it is taken, with the order's own hold.
  const [problem] = catalogLineProblems(
    variant && { ...variant, level: UNLIMITED },
    quantity,
  );
  if (problem) return problem;
  return (
    (variant && variantOrderItem(variant, quantity, now)) ??
    'The variant has no price'
  );
}

const UNLIMITED = {
  onHandQty: 0,
  reservedQty: 0,
  safetyStockQty: 0,
  lowStockThreshold: null,
  allowBackorder: true,
  backorderLimit: null,
};

/** @throws BadRequestException for a variant line that also names a product. */
function checkLines({ items }: AdminOrderItemsFormDto): void {
  const errors = items.flatMap((line, index) =>
    line.variantId !== undefined &&
    (line.productId !== undefined || (line.attributes?.length ?? 0) > 0)
      ? [`items[${index}]: give variantId without productId and attributes`]
      : [],
  );
  if (errors.length > 0) throw invalid(...errors);
}

function notEnoughStock(
  change: StockChange,
  items: readonly OrderItem[],
): ConflictException {
  const item = items.find(
    (candidate) =>
      candidate.productId === change.productId &&
      candidate.stockKey === change.stockKey,
  );
  return new ConflictException({
    message: NOT_ENOUGH_STOCK_MESSAGE,
    errors: [
      `${item ? itemLabel(item) : `Product ${change.productId}`}: not ${change.quantity} more in stock`,
    ],
  });
}

/** An order's shipping after an edit; `method` only when priced again. */
interface EditedShipping {
  orderShipping: number;
  method?: {
    shippingMethodId: number;
    shippingMethodName: string;
    shippingPriceVersion: number;
    shippingBaseCharge: number;
  };
}

/** @throws BadRequestException for both ways of changing shipping at once. */
function checkShippingChoice(form: EditForm): void {
  if (form.recalculateShipping && form.orderShipping !== undefined) {
    throw invalid('Give recalculateShipping or orderShipping, not both');
  }
}

function shippingChange(order: Order, shipping: EditedShipping): string[] {
  const changes: string[] = [];
  const name = shipping.method?.shippingMethodName;
  if (name !== undefined && name !== order.shippingMethodName) {
    changes.push(`shipping method ${order.shippingMethodName} → ${name}`);
  }
  if (shipping.orderShipping !== order.orderShipping) {
    changes.push(
      `shipping ${formatPrice(order.orderShipping)} → ${formatPrice(shipping.orderShipping)}`,
    );
  }
  return changes;
}

/** An address in one line, for the order's history. */
const describe = (address: OrderAddress): string =>
  [
    addressText(address).fullName,
    address.phone,
    addressText(address).streetAddress,
    address.cityName,
    address.districtName,
  ]
    .filter(Boolean)
    .join(', ');

/** The edit's note, then the administrator's own. */
function notes(form: EditForm, note: string, now: Date): OrderNote[] {
  return [
    { note, displayToCustomer: false, createdAt: now },
    ...(form.note
      ? [
          {
            note: form.note,
            displayToCustomer: form.displayNoteToCustomer ?? false,
            createdAt: now,
          },
        ]
      : []),
  ];
}
