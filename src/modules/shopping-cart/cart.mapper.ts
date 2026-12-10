import {
  type CatalogLine,
  catalogLineProblems,
  lineAttributeInfo,
  linePrice,
} from '../catalog-lines/catalog-line.js';
import { byDisplayOrder } from '../catalog/display-order.js';
import { formatPrice, roundMoney } from '../catalog/price.formatter.js';
import type {
  AttributeSelection,
  VariantResolution,
} from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  DiscountCalculator,
  type DiscountedProduct,
  minimumSubTotalProblem,
  targetsProduct,
} from '../discount/discount-engine.js';
import { discountLine } from '../discount/discount-pricing.js';
import {
  DiscountType,
  isProductDiscountType,
} from '../discount/discount-type.js';
import type { AppliedCoupon } from '../discount/discount.service.js';
import { lineSubTotal, orderSubTotal } from '../pricing/order-totals.js';
import { toPictureModel } from '../product/product.mapper.js';
import { qualifiesForFreeShipping } from '../shipping/shipping-rates.js';
import { type CartQuantities, cartLineWarnings } from './cart-warnings.js';
import type { AppliedCouponDto, CartDto, CartItemDto } from './dto/cart.dto.js';
import type { StoredCartLine } from './shopping-cart.repository.js';

/** Store rules for the cart as a whole. */
export interface CartContext {
  shoppingCartEnabled: boolean;
  /** Orders below this subtotal cannot be placed; 0 means no minimum. */
  orderMinimumSubtotal: number;
  /** Delivery is free from this discounted subtotal on; null turns it off. */
  freeShippingOverAmount: number | null;
  /** The products in the cart that always ship free. */
  freeShippingProductIds: ReadonlySet<number>;
  /** The same for the cart's variant lines, by `VariantId`. */
  freeShippingVariantIds?: ReadonlySet<number>;
}

/** The shopper's discounts, and the products in the cart they may target. */
export interface CartDiscounts {
  calculator: DiscountCalculator;
  coupons: AppliedCoupon[];
  products: DiscountedProduct[];
}

export const NO_CART_DISCOUNTS: CartDiscounts = {
  calculator: DiscountCalculator.NONE,
  coupons: [],
  products: [],
};

/** How a cart line is priced and checked. */
export interface CartItemOptions {
  /** Default: the cart's warnings. */
  warnings?: string[];
  /**
   * What the cart's other lines hold of the line's product and stock, which
   * the cart's warnings count with the line. Default: nothing.
   */
  otherLines?: CartQuantities;
  /** Default: none. */
  discounts?: DiscountCalculator;
}

export const CART_DISABLED_WARNING = 'The shopping cart is disabled';
export const COUPON_DISCOUNTS_NOTHING =
  'It discounts none of the products in your cart';

/**
 * The selected values for display, e.g. `Size: L; Extras: Gift wrap, Card`,
 * in the product's display order. Values the product no longer has are left
 * out; the line's warnings say so.
 */
export function attributeInfo(
  product: Pick<Product, 'attributes'>,
  selections: readonly AttributeSelection[],
): string {
  return byDisplayOrder(product.attributes)
    .flatMap((attribute) => {
      const selected = selections.find(
        (selection) => selection.attributeId === attribute.attributeId,
      );
      const names = byDisplayOrder(attribute.values)
        .filter((value) => selected?.valueIds.includes(value.valueId))
        .map((value) => value.name);
      return names.length > 0 ? [`${attribute.name}: ${names.join(', ')}`] : [];
    })
    .join('; ');
}

/**
 * A cart line priced (with the product's discounts) and checked against the
 * product as it is now. `product` is null when it is no longer sold;
 * `resolution` is the line's selection resolved against it.
 */
export function toCartItemDto(
  line: StoredCartLine,
  product: Product | null,
  resolution: VariantResolution | null,
  options: CartItemOptions = {},
): CartItemDto {
  const warnings =
    options.warnings ??
    cartLineWarnings(product, resolution, line.quantity, options.otherLines);
  const variant = resolution?.ok ? resolution.variant : null;
  const priced =
    variant && product
      ? discountLine(
          options.discounts ?? DiscountCalculator.NONE,
          product,
          variant.price,
          line.quantity,
        )
      : null;
  const unitPrice = priced?.unitPrice ?? null;
  const subTotal = priced?.subTotal ?? null;
  const discount = priced?.discount ?? 0;
  // The variant's picture, else the product's main one.
  const picture = product
    ? (product.pictures.find(
        (candidate) => candidate.pictureId === variant?.pictureId,
      ) ?? byDisplayOrder(product.pictures)[0])
    : undefined;

  return {
    Id: line.id,
    ProductId: line.productId,
    ProductName: product?.name ?? null,
    ProductSeName: product?.seName ?? null,
    Sku: variant?.sku ?? product?.sku ?? null,
    Picture: picture ? toPictureModel(picture) : null,
    AttributeInfo: product ? attributeInfo(product, line.attributes) : '',
    Attributes: line.attributes.map((selection) => ({
      AttributeId: selection.attributeId,
      ValueIds: selection.valueIds,
    })),
    UnitPrice: unitPrice,
    FormattedUnitPrice: unitPrice === null ? null : formatPrice(unitPrice),
    SubTotal: subTotal,
    FormattedSubTotal: subTotal === null ? null : formatPrice(subTotal),
    Discount: discount,
    FormattedDiscount: discount > 0 ? formatPrice(discount) : null,
    Quantity: line.quantity,
    OrderMinimumQuantity: product?.orderMinimumQuantity ?? null,
    OrderMaximumQuantity: product?.orderMaximumQuantity ?? null,
    Warnings: warnings,
  };
}

/**
 * A cart line of a new-catalog variant, priced and checked against what the
 * database says now. `variant` is undefined when it is gone. `ProductId`, the
 * old catalog's id, is 0.
 */
export function toVariantCartItemDto(
  line: StoredCartLine,
  variant: CatalogLine | undefined,
  at: Date = new Date(),
  warnings: string[] = catalogLineProblems(variant, line.quantity),
): CartItemDto {
  const unitPrice = variant?.onSale
    ? (linePrice(variant, at)?.unitPrice ?? null)
    : null;
  const subTotal =
    unitPrice === null ? null : lineSubTotal(unitPrice, line.quantity);
  const picture = variant?.picture;
  return {
    Id: line.id,
    ProductId: 0,
    VariantId: variant?.variantId ?? 0,
    CatalogProductId: variant?.productId ?? 0,
    VariantTitle: variant?.title ?? null,
    ProductName: variant?.productName ?? null,
    ProductSeName: variant?.productSlug ?? null,
    Sku: variant?.sku ?? null,
    Picture: picture
      ? {
          Id: picture.id,
          ImageUrl: picture.url,
          ThumbImageUrl: picture.thumbUrl ?? picture.url,
          FullSizeImageUrl: picture.fullSizeUrl ?? picture.url,
          Title: picture.title,
          AlternateText: picture.altText,
        }
      : null,
    AttributeInfo: variant ? lineAttributeInfo(variant.attributes) : '',
    Attributes: [],
    UnitPrice: unitPrice,
    FormattedUnitPrice: unitPrice === null ? null : formatPrice(unitPrice),
    SubTotal: subTotal,
    FormattedSubTotal: subTotal === null ? null : formatPrice(subTotal),
    Discount: 0,
    FormattedDiscount: null,
    Quantity: line.quantity,
    OrderMinimumQuantity: variant?.minQuantity ?? null,
    OrderMaximumQuantity: variant?.maxQuantity ?? null,
    Warnings: warnings,
  };
}

/**
 * An applied coupon code, and whether its discount counts for this cart. A
 * shipping or order total discount checks its minimum against the subtotal
 * less `subTotalDiscount`, as checkout does; the others against `subTotal`.
 */
export function toAppliedCouponDto(
  coupon: AppliedCoupon,
  subTotal: number,
  products: readonly DiscountedProduct[],
  subTotalDiscount = 0,
): AppliedCouponDto {
  const { couponCode, discount } = coupon;
  const afterSubTotalDiscount =
    discount?.discountType === DiscountType.AssignedToShipping ||
    discount?.discountType === DiscountType.AssignedToOrderTotal;
  const problem =
    coupon.problem ??
    (discount
      ? minimumSubTotalProblem(
          discount,
          afterSubTotalDiscount
            ? roundMoney(subTotal - subTotalDiscount)
            : subTotal,
        )
      : null);
  const discountsNothing =
    problem === null &&
    discount !== null &&
    isProductDiscountType(discount.discountType) &&
    !products.some((product) => targetsProduct(discount, product));
  return {
    CouponCode: couponCode,
    DiscountName: discount?.name ?? null,
    IsValid: problem === null,
    Message: problem ?? (discountsNothing ? COUPON_DISCOUNTS_NOTHING : null),
  };
}

/**
 * The whole cart from its lines, with the totals, the subtotal discount, the
 * coupon codes, how far the cart is from the minimum order and from free
 * delivery, and cart-wide warnings.
 */
export function toCartDto(
  items: CartItemDto[],
  context: CartContext,
  discounts: CartDiscounts = NO_CART_DISCOUNTS,
): CartDto {
  const subTotal = orderSubTotal(items.map((item) => item.SubTotal));
  const subTotalDiscount = discounts.calculator.forSubTotal(subTotal).amount;
  const total = roundMoney(subTotal - subTotalDiscount);
  const minimum = context.orderMinimumSubtotal;
  // As checkout: the minimum counts the subtotal before its discount.
  const toMinimum = roundMoney(Math.max(0, minimum - subTotal));
  const threshold = context.freeShippingOverAmount;
  // As checkout: the same rule, over the discounted subtotal.
  const isFreeShipping = qualifiesForFreeShipping(
    items
      .filter((item) => item.SubTotal !== null)
      .map((item) => ({
        isFreeShipping:
          item.VariantId === undefined
            ? context.freeShippingProductIds.has(item.ProductId)
            : (context.freeShippingVariantIds?.has(item.VariantId) ?? false),
      })),
    total,
    threshold,
  );
  const toFreeShipping = isFreeShipping
    ? 0
    : threshold === null
      ? null
      : roundMoney(Math.max(0, threshold - total));
  const warnings: string[] = [];

  if (!context.shoppingCartEnabled) {
    warnings.push(CART_DISABLED_WARNING);
  }
  if (items.length > 0 && subTotal < context.orderMinimumSubtotal) {
    warnings.push(
      `Minimum order sub-total amount is ${formatPrice(context.orderMinimumSubtotal)}`,
    );
  }

  return {
    Items: items,
    SubTotal: subTotal,
    FormattedSubTotal: formatPrice(subTotal),
    SubTotalDiscount: subTotalDiscount,
    FormattedSubTotalDiscount:
      subTotalDiscount > 0 ? formatPrice(subTotalDiscount) : null,
    AppliedCoupons: discounts.coupons.map((coupon) =>
      toAppliedCouponDto(
        coupon,
        subTotal,
        discounts.products,
        subTotalDiscount,
      ),
    ),
    TotalBeforeShipping: total,
    FormattedTotalBeforeShipping: formatPrice(total),
    OrderMinimumSubTotal: minimum,
    FormattedOrderMinimumSubTotal: minimum > 0 ? formatPrice(minimum) : null,
    AmountToOrderMinimum: toMinimum,
    FormattedAmountToOrderMinimum:
      toMinimum > 0 ? formatPrice(toMinimum) : null,
    FreeShippingOverAmount: threshold,
    FormattedFreeShippingOverAmount:
      threshold === null ? null : formatPrice(threshold),
    AmountToFreeShipping: toFreeShipping,
    FormattedAmountToFreeShipping: toFreeShipping
      ? formatPrice(toFreeShipping)
      : null,
    IsFreeShipping: isFreeShipping,
    TotalShoppingCartProducts: items.reduce(
      (total, item) => total + item.Quantity,
      0,
    ),
    Warnings: warnings,
    IsCheckoutAllowed:
      items.length > 0 &&
      warnings.length === 0 &&
      items.every((item) => item.Warnings.length === 0),
  };
}
