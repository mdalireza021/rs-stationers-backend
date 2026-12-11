import { STORE_COUNTRY } from '../directory/address.constants.js';
import { addressText } from '../directory/stored-address.js';
import { formatPrice } from '../catalog/price.formatter.js';
import type { CustomerAddressInput } from '../customer/schemas/customer-address.schema.js';
import type { DirectoryNames } from '../directory/interfaces/address-choices.interface.js';
import type { PaymentStatus } from '../payment/payment-status.js';
import type { OrderTotals } from '../pricing/order-totals.js';
import type { CheckoutPlan } from './checkout-plan.js';
import type {
  AdminOrderAddressDto,
  AdminOrderDto,
  AdminOrderListItemDto,
} from './dto/admin-order.dto.js';
import type { CheckoutSummaryDto } from './dto/checkout.dto.js';
import type {
  OrderAddressDto,
  OrderDetailsDto,
  OrderDiscountDto,
  OrderItemDto,
  OrderSummaryDto,
  OrderTotalsDto,
} from './dto/order.dto.js';
import {
  editability,
  isCancellableByCustomer,
  type OrderState,
} from './order-state.js';
import { OrderStatus, ShippingStatus } from './order-status.js';
import {
  CUSTOMER_STATUS_NAMES,
  type CustomerOrderStatus,
  customerStatusOf,
  statusHistoryOf,
} from './order-timeline.js';
import type { OrderInput } from './order.repository.js';
import type {
  Order,
  OrderAddress,
  OrderCoupon,
  OrderDiscount,
  OrderItem,
} from './schemas/order.schema.js';

/** The number customers see: `RS-` and the order id, e.g. `RS-000123`. */
export const toCustomOrderNumber = (orderId: number): string =>
  `RS-${String(orderId).padStart(6, '0')}`;

export const stateOf = (order: Order): OrderState => ({
  orderStatus: order.orderStatus,
  paymentStatus: order.paymentStatus,
  shippingStatus: order.shippingStatus,
});

/** An address as the order keeps it, with its district and city names. */
export function toOrderAddress(
  address: CustomerAddressInput,
  names: DirectoryNames,
): OrderAddress {
  return {
    addressType: address.addressType,
    fullName: address.fullName,
    email: address.email,
    phone: address.phone,
    districtId: address.districtId,
    districtName: names.districts.get(address.districtId) ?? null,
    cityId: address.cityId,
    cityName:
      address.cityId === null
        ? null
        : (names.cities.get(address.cityId) ?? null),
    streetAddress: address.streetAddress,
    zipPostalCode: address.zipPostalCode,
  };
}

/** The plan's coupon and what it took off each line, copied for the order. */
function couponSnapshot({ coupon, lines }: CheckoutPlan): OrderCoupon | null {
  if (!coupon) return null;
  return {
    couponId: coupon.couponId,
    code: coupon.code,
    name: coupon.name,
    discountType: coupon.discountType,
    discountValue: Number(coupon.discountValue),
    discountAmount: Number(coupon.discountAmount),
    shippingDiscountAmount: Number(coupon.shippingDiscountAmount),
    items: coupon.lines
      .filter((line) => line.eligible)
      .map((line) => {
        const { item } = lines[line.lineNumber];
        return {
          lineNumber: line.lineNumber,
          productId: item.catalogProductId ?? 0,
          variantId: item.variantId ?? 0,
          quantity: line.quantity,
          lineSubtotal: Number(line.lineSubtotal),
          discountAmount: Number(line.discountAmount),
        };
      }),
  };
}

/** The order a plan places. */
export function toOrderInput(
  plan: CheckoutPlan,
  placement: {
    orderId: number;
    idempotencyKey: string;
    requestHash: string;
    paymentStatus: PaymentStatus;
    now: Date;
  },
): OrderInput {
  const { totals } = plan;
  return {
    orderId: placement.orderId,
    customOrderNumber: toCustomOrderNumber(placement.orderId),
    customerId: plan.customer?.customerId ?? null,
    customerEmail: plan.customer?.email ?? plan.shippingAddress.email,
    ownerKey: plan.owner.key,
    idempotencyKey: placement.idempotencyKey,
    requestHash: placement.requestHash,
    orderStatus: OrderStatus.Pending,
    paymentStatus: placement.paymentStatus,
    shippingStatus: ShippingStatus.NotYetShipped,
    paymentMethodSystemName: plan.paymentMethod.systemName,
    paymentMethodName: plan.paymentMethod.name,
    shippingMethodId: plan.shipping.shippingMethodId,
    shippingMethodName: plan.shipping.name,
    shippingPriceVersion: plan.shipping.priceVersion,
    shippingBaseCharge: plan.shipping.charge,
    shippingAddress: plan.shippingAddress,
    billingAddress: plan.billingAddress,
    items: plan.lines.map((line) => line.item),
    orderSubtotal: totals.subTotal,
    orderSubTotalDiscount: totals.subTotalDiscount,
    orderShipping: totals.shipping,
    paymentMethodAdditionalFee: totals.paymentFee,
    orderDiscount: totals.discount,
    orderTotal: totals.total,
    discounts: plan.discounts,
    coupon: couponSnapshot(plan),
    customerNote: plan.customerNote,
    notes: [
      {
        note: 'The order was placed',
        displayToCustomer: false,
        createdAt: placement.now,
      },
    ],
    confirmedAt: null,
    processingAt: null,
    paidAt: null,
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    returnedAt: null,
  };
}

/**
 * Whether the customer may cancel the order: a guest cannot, having no order
 * pages to do it from.
 */
const isCancellable = (order: Order): boolean =>
  order.customerId !== null && isCancellableByCustomer(stateOf(order));

/** Customers get an invoice for every order that is not cancelled. */
export const isInvoiceAvailable = (order: Order): boolean =>
  order.orderStatus !== OrderStatus.Cancelled;

export function toOrderAddressDto(address: OrderAddress): OrderAddressDto {
  const { addressType, fullName, streetAddress } = addressText(address);
  return {
    AddressType: addressType,
    FullName: fullName,
    Email: address.email,
    Phone: address.phone,
    CountryId: STORE_COUNTRY.id,
    CountryName: STORE_COUNTRY.name,
    DistrictId: address.districtId,
    DistrictName: address.districtName,
    AreaId: address.cityId,
    AreaName: address.cityName,
    StreetAddress: streetAddress,
    ZipPostalCode: address.zipPostalCode,
  };
}

export function toOrderItemDto(item: OrderItem): OrderItemDto {
  return {
    ProductId: item.productId,
    ...(item.variantId === undefined
      ? {}
      : {
          VariantId: item.variantId,
          CatalogProductId: item.catalogProductId,
          VariantTitle: item.variantTitle ?? null,
          SelectedAttributes: (item.selectedAttributes ?? []).map((a) => ({
            Name: a.name,
            Value: a.value,
          })),
          RegularPrice: item.regularPrice,
        }),
    ProductName: item.productName,
    ProductSeName: item.productSeName,
    Sku: item.sku,
    PictureUrl: item.pictureUrl,
    AttributeInfo: item.attributeInfo,
    Attributes: item.attributes.map((attribute) => ({
      AttributeId: attribute.attributeId,
      ValueIds: [...attribute.valueIds],
    })),
    Quantity: item.quantity,
    UnitPrice: item.unitPrice,
    FormattedUnitPrice: formatPrice(item.unitPrice),
    SubTotal: item.subTotal,
    FormattedSubTotal: formatPrice(item.subTotal),
    Discount: item.discount ?? 0,
    FormattedDiscount: formatPrice(item.discount ?? 0),
  };
}

const toOrderDiscountDto = (discount: OrderDiscount): OrderDiscountDto => ({
  Name: discount.name,
  CouponCode: discount.couponCode,
  Amount: discount.amount,
  FormattedAmount: formatPrice(discount.amount),
});

function toTotalsDto(
  totals: OrderTotals,
  discounts: readonly OrderDiscount[],
): OrderTotalsDto {
  return {
    SubTotal: totals.subTotal,
    FormattedSubTotal: formatPrice(totals.subTotal),
    SubTotalDiscount: totals.subTotalDiscount,
    FormattedSubTotalDiscount: formatPrice(totals.subTotalDiscount),
    Shipping: totals.shipping,
    FormattedShipping: formatPrice(totals.shipping),
    PaymentMethodAdditionalFee: totals.paymentFee,
    FormattedPaymentMethodAdditionalFee: formatPrice(totals.paymentFee),
    Discount: totals.discount,
    FormattedDiscount: formatPrice(totals.discount),
    OrderTotal: totals.total,
    FormattedOrderTotal: formatPrice(totals.total),
    Discounts: discounts.map(toOrderDiscountDto),
  };
}

const totalsOf = (order: Order): OrderTotals => ({
  subTotal: order.orderSubtotal,
  subTotalDiscount: order.orderSubTotalDiscount ?? 0,
  shipping: order.orderShipping,
  paymentFee: order.paymentMethodAdditionalFee,
  discount: order.orderDiscount,
  total: order.orderTotal,
});

const itemCount = (order: Order): number =>
  order.items.reduce((count, item) => count + item.quantity, 0);

export function toCheckoutSummaryDto(
  plan: CheckoutPlan,
): Omit<CheckoutSummaryDto, 'ShippingQuote' | 'ShippingQuoteExpiresAt'> {
  return {
    Items: plan.lines.map((line) => toOrderItemDto(line.item)),
    ShippingAddress: toOrderAddressDto(plan.shippingAddress),
    BillingAddress: toOrderAddressDto(plan.billingAddress),
    ShippingMethodId: plan.shipping.shippingMethodId,
    ShippingMethodName: plan.shipping.name,
    IsFreeShipping: plan.freeShipping,
    PaymentMethod: plan.paymentMethod.systemName,
    PaymentMethodName: plan.paymentMethod.name,
    CustomerNote: plan.customerNote,
    ...toTotalsDto(plan.totals, plan.discounts),
  };
}

const toStatusDto = (status: CustomerOrderStatus) => ({
  Status: status,
  StatusName: CUSTOMER_STATUS_NAMES[status],
});

/** The order as its customer sees it: only notes meant for them. */
export function toOrderDetailsDto(order: Order): OrderDetailsDto {
  return {
    OrderId: order.orderId,
    CustomOrderNumber: order.customOrderNumber,
    CreatedOn: order.createdAt ?? new Date(0),
    OrderStatus: order.orderStatus,
    PaymentStatus: order.paymentStatus,
    ShippingStatus: order.shippingStatus,
    ...toStatusDto(customerStatusOf(order)),
    StatusHistory: statusHistoryOf(order).map((step) => ({
      ...toStatusDto(step.status),
      Date: step.date,
      IsCompleted: step.isCompleted,
    })),
    Items: order.items.map(toOrderItemDto),
    ShippingAddress: toOrderAddressDto(order.shippingAddress),
    BillingAddress: toOrderAddressDto(order.billingAddress),
    ShippingMethodName: order.shippingMethodName,
    PaymentMethod: order.paymentMethodSystemName,
    PaymentMethodName: order.paymentMethodName,
    CustomerNote: order.customerNote,
    Notes: order.notes
      .filter((note) => note.displayToCustomer)
      .map((note) => ({ Note: note.note, CreatedOn: note.createdAt })),
    IsCancellable: isCancellable(order),
    IsInvoiceAvailable: isInvoiceAvailable(order),
    ...toTotalsDto(totalsOf(order), order.discounts ?? []),
  };
}

export function toOrderSummaryDto(order: Order): OrderSummaryDto {
  return {
    OrderId: order.orderId,
    CustomOrderNumber: order.customOrderNumber,
    CreatedOn: order.createdAt ?? new Date(0),
    OrderStatus: order.orderStatus,
    PaymentStatus: order.paymentStatus,
    ShippingStatus: order.shippingStatus,
    ...toStatusDto(customerStatusOf(order)),
    PaymentMethod: order.paymentMethodSystemName,
    PaymentMethodName: order.paymentMethodName,
    ItemCount: itemCount(order),
    OrderTotal: order.orderTotal,
    FormattedOrderTotal: formatPrice(order.orderTotal),
    IsCancellable: isCancellable(order),
  };
}

const toAdminAddressDto = (address: OrderAddress): AdminOrderAddressDto => ({
  ...addressText(address),
  email: address.email,
  phone: address.phone,
  districtId: address.districtId,
  districtName: address.districtName,
  cityId: address.cityId,
  cityName: address.cityName,
  zipPostalCode: address.zipPostalCode,
});

export function toAdminOrderDto(order: Order): AdminOrderDto {
  return {
    orderId: order.orderId,
    customOrderNumber: order.customOrderNumber,
    customerId: order.customerId,
    customerEmail: order.customerEmail,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    shippingStatus: order.shippingStatus,
    paymentMethodSystemName: order.paymentMethodSystemName,
    paymentMethodName: order.paymentMethodName,
    shippingMethodId: order.shippingMethodId,
    shippingMethodName: order.shippingMethodName,
    shippingAddress: toAdminAddressDto(order.shippingAddress),
    billingAddress: toAdminAddressDto(order.billingAddress),
    items: order.items.map((item) => ({
      productId: item.productId,
      ...(item.variantId === undefined
        ? {}
        : {
            variantId: item.variantId,
            variantTitle: item.variantTitle ?? null,
          }),
      productName: item.productName,
      sku: item.sku,
      attributeInfo: item.attributeInfo,
      attributes: item.attributes.map((attribute) => ({
        attributeId: attribute.attributeId,
        valueIds: [...attribute.valueIds],
      })),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subTotal: item.subTotal,
      discount: item.discount ?? 0,
    })),
    orderSubtotal: order.orderSubtotal,
    orderSubTotalDiscount: order.orderSubTotalDiscount ?? 0,
    orderShipping: order.orderShipping,
    paymentMethodAdditionalFee: order.paymentMethodAdditionalFee,
    orderDiscount: order.orderDiscount,
    orderTotal: order.orderTotal,
    discounts: (order.discounts ?? []).map((discount) => ({
      name: discount.name,
      couponCode: discount.couponCode,
      amount: discount.amount,
    })),
    customerNote: order.customerNote,
    notes: order.notes.map((note) => ({
      note: note.note,
      displayToCustomer: note.displayToCustomer,
      createdAt: note.createdAt,
    })),
    createdAt: order.createdAt ?? null,
    confirmedAt: order.confirmedAt ?? null,
    processingAt: order.processingAt ?? null,
    paidAt: order.paidAt,
    shippedAt: order.shippedAt,
    deliveredAt: order.deliveredAt,
    cancelledAt: order.cancelledAt,
    returnedAt: order.returnedAt ?? null,
    updatedAt: order.updatedAt ?? null,
    editable: editability(stateOf(order)).editable,
  };
}

export function toAdminOrderListItemDto(order: Order): AdminOrderListItemDto {
  const { shippingAddress } = order;
  return {
    orderId: order.orderId,
    customOrderNumber: order.customOrderNumber,
    customerId: order.customerId,
    customerName: addressText(shippingAddress).fullName,
    customerEmail: order.customerEmail,
    phone: shippingAddress.phone,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    shippingStatus: order.shippingStatus,
    itemCount: itemCount(order),
    orderTotal: order.orderTotal,
    createdAt: order.createdAt ?? null,
  };
}
