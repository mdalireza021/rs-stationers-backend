import type { orders } from '../../../database/schema/order.js';
import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { DiscountType } from '../../discount/discount-type.js';
import type { AddressType } from '../../directory/address.constants.js';

/**
 * An address as it was when the order was placed, with the names of its
 * district and city: later changes to the address book or the directory
 * never change an order.
 */
export interface OrderAddress {
  addressType?: AddressType;
  fullName?: string;

  /** Legacy, only on orders placed before `fullName`; see `addressText`. */
  firstName?: string;

  /** Legacy, as `firstName`. */
  lastName?: string;
  email: string | null;
  phone: string | null;
  districtId: number;
  districtName: string | null;
  cityId: number | null;
  cityName: string | null;

  /** Legacy typed area, as `firstName`. */
  area?: string | null;
  streetAddress: string | null;
  zipPostalCode: string | null;
}

export interface OrderItemAttribute {
  attributeId: number;
  valueIds: number[];
}

/** A product as it was bought: name, SKU, values and price are copies. */
export interface OrderItem {
  /** The old catalog's product id; 0 on a variant line. */
  productId: number;

  /** The new catalog's `VariantId`; only on a variant line, as the next four. */
  variantId?: number;
  catalogProductId?: number;
  variantTitle?: string | null;
  /** The variant's option names and values. */
  selectedAttributes?: { name: string; value: string }[];
  /** The unit price before a sale. */
  regularPrice?: number;
  productName: string;
  productSeName: string;
  sku: string | null;
  attributes: OrderItemAttribute[];

  /** The selected values for display, e.g. `Size: L; Color: Red`. */
  attributeInfo: string;

  /**
   * The combination the stock was taken from (its `attributesKey`), or null
   * for the product's own stock. Cancelling puts the stock back there.
   */
  stockKey: string | null;
  pictureUrl: string | null;
  quantity: number;

  /** After product discounts. */
  unitPrice: number;

  /** `unitPrice` × `quantity`. */
  subTotal: number;

  /**
   * What product discounts took off the line, in Taka. Missing on orders
   * placed before discounts, which had none.
   */
  discount?: number;
}

/**
 * A discount the order got, as it was when the order was placed, and what it
 * took off in all (from the products, the subtotal, shipping or the total).
 */
export interface OrderDiscount {
  discountId: number;
  name: string;
  discountType: DiscountType;

  /** The coupon code it needed, or null. */
  couponCode: string | null;
  amount: number;
}

/** A line in the order's history, as nopCommerce's order notes. */
export interface OrderNote {
  note: string;

  /** Shown on the customer's order page; otherwise only administrators see it. */
  displayToCustomer: boolean;
  createdAt: Date;
}

/** Fields orders placed before they existed lack. */
type LegacyOptional =
  | 'requestHash'
  | 'shippingPriceVersion'
  | 'shippingBaseCharge'
  | 'orderSubTotalDiscount'
  | 'discounts'
  | 'confirmedAt'
  | 'processingAt'
  | 'returnedAt';

type OrderRow = typeof orders.$inferSelect;

/**
 * A placed order (a row of `orders`). Everything about the purchase is copied
 * in when it is placed (items, prices, addresses, shipping and payment
 * method), so the order reads the same whatever happens to the catalog later.
 * The unique `(ownerKey, idempotencyKey)` index is what stops a retried
 * checkout from placing the order twice.
 */
export type Order = WithOptionalTimestamps<
  Omit<OrderRow, LegacyOptional> & Partial<Pick<OrderRow, LegacyOptional>>
>;
