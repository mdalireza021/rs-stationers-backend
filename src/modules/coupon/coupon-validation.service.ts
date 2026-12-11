import { Injectable } from '@nestjs/common';
import type { CouponDiscountType } from '../../database/schema/coupon.js';
import { formatPrice, roundMoney } from '../catalog/price.formatter.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import { effectivePrice } from '../variant-pricing/effective-price.js';
import { toMinor } from '../variant-pricing/money.js';
import {
  CouponCalculationService,
  fromMinor,
} from './coupon-calculation.service.js';
import { CouponEligibilityService } from './coupon-eligibility.service.js';
import { type Coupon, CouponRepository } from './coupon.repository.js';
import { CouponErrorCode, CouponException } from './coupon.errors.js';

const CURRENCY = 'BDT';

/** A cart to try codes on. It carries no price: those are read here. */
export interface CouponPreviewRequest {
  /** The codes the cart would carry; only one coupon applies to an order. */
  codes: readonly string[];
  /** The signed-in customer, from the session; null for a guest. */
  customerId: number | null;
  /** The cart's variant lines, by public `VariantId`, in cart order. */
  lines: readonly { variantId: number; quantity: number }[];
  /** Whether the cart also holds old-catalog items, which take no coupon. */
  hasUnsupportedLines: boolean;
  /**
   * The delivery charge the server worked out, free delivery already applied,
   * never a client's figure; null while there is no address.
   */
  shippingCharge: number | null;
  now?: Date;
}

/** One line and what the coupon takes off it, as redemption items keep it. */
export interface CouponPreviewLine {
  lineNumber: number;
  /** Row ids of the new catalog. */
  productId: string;
  variantId: string;
  quantity: number;
  lineSubtotal: string;
  discountAmount: string;
  eligible: boolean;
}

/** What the coupon would take off the cart now. Amounts are decimal text. */
export interface CouponPreview {
  couponId: string;
  code: string;
  name: string;
  description: string | null;
  expiresAt: Date | null;
  discountType: CouponDiscountType;
  discountValue: string;
  firstOrderOnly: boolean;
  /** To tell, when ordering, that the coupon is still as it was read. */
  couponUpdatedAt: Date;
  currency: string;
  subtotal: string;
  eligibleSubtotal: string;
  /** Off the items. */
  discountAmount: string;
  /** Off the delivery charge. */
  shippingDiscountAmount: string;
  /** A free-delivery coupon waiting for an address to price delivery. */
  shippingPending: boolean;
  lines: CouponPreviewLine[];
}

const refuse = (code: CouponErrorCode, detail: string) =>
  new CouponException(code, detail);

const price = (poisha: bigint): string =>
  formatPrice(Number(fromMinor(poisha)));

/**
 * Whether a coupon applies to a cart, and what it takes off. Only reads: it
 * takes no lock and reserves nothing, so a use can run out before the order
 * is placed, which the database then refuses (migration `0018`).
 */
@Injectable()
export class CouponValidationService {
  constructor(
    private readonly coupons: CouponRepository,
    private readonly eligibility: CouponEligibilityService,
    private readonly calculation: CouponCalculationService,
    private readonly catalog: CatalogLineRepository,
  ) {}

  /** @throws CouponException with the first rule the coupon or cart fails. */
  async preview(request: CouponPreviewRequest): Promise<CouponPreview> {
    const now = request.now ?? new Date();
    const coupon = await this.usableCoupon(request.codes, now);
    const customerId = await this.eligibility.assertCustomer(
      coupon,
      request.customerId,
    );
    await this.assertUsesLeft(coupon, customerId, now);

    const lines = await this.priced(request, now);
    const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0n);
    const minimum = toMinor(coupon.minimumOrderAmount);
    if (subtotal < minimum) {
      throw refuse(
        CouponErrorCode.MinimumOrderNotMet,
        `Add ${price(minimum - subtotal)} more to reach the ${price(minimum)} minimum`,
      );
    }

    const covered = await this.eligibility.eligibleProducts(coupon, [
      ...new Set(lines.map((line) => line.productId)),
    ]);
    const marked = lines.map((line) => ({
      ...line,
      eligible: covered.has(line.productId),
    }));
    if (!marked.some((line) => line.eligible)) {
      throw refuse(
        CouponErrorCode.ProductNotEligible,
        'This coupon covers other products',
      );
    }

    const freeShipping = coupon.discountType === 'FREE_SHIPPING';
    const shippingPending = freeShipping && request.shippingCharge === null;
    const amounts = this.calculation.calculate(
      coupon,
      marked,
      toMinor(roundMoney(request.shippingCharge ?? 0).toFixed(2)),
    );
    if (
      !shippingPending &&
      amounts.discount + amounts.shippingDiscount === 0n
    ) {
      throw refuse(
        CouponErrorCode.NotApplicable,
        freeShipping
          ? 'Delivery is already free'
          : 'The discount on this cart comes to nothing',
      );
    }

    return {
      couponId: coupon.id,
      code: coupon.code,
      name: coupon.name,
      description: coupon.description,
      expiresAt: coupon.expiresAt,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      firstOrderOnly: coupon.firstOrderOnly,
      couponUpdatedAt: coupon.updatedAt,
      currency: coupon.currency,
      subtotal: fromMinor(subtotal),
      eligibleSubtotal: fromMinor(
        marked.reduce(
          (sum, line) => (line.eligible ? sum + line.subtotal : sum),
          0n,
        ),
      ),
      discountAmount: fromMinor(amounts.discount),
      shippingDiscountAmount: fromMinor(amounts.shippingDiscount),
      shippingPending,
      lines: marked.map((line, index) => ({
        lineNumber: index,
        productId: line.productId,
        variantId: line.variantId,
        quantity: line.quantity,
        lineSubtotal: fromMinor(line.subtotal),
        discountAmount: fromMinor(amounts.allocations[index]),
        eligible: line.eligible,
      })),
    };
  }

  /** The one coupon the codes name, if it can be used at `now`. */
  private async usableCoupon(
    codes: readonly string[],
    now: Date,
  ): Promise<Coupon> {
    const distinct = [
      ...new Set(codes.map((code) => code.trim().toUpperCase())),
    ];
    if (distinct.length > 1) {
      throw refuse(
        CouponErrorCode.NotApplicable,
        'Only one coupon can be used on an order',
      );
    }
    const coupon = distinct[0]
      ? await this.coupons.findByNormalizedCode(distinct[0])
      : null;
    // A draft or a deleted coupon is not to be revealed.
    if (!coupon || coupon.deletedAt || coupon.status === 'DRAFT') {
      throw refuse(CouponErrorCode.NotFound, 'Check the code and try again');
    }
    if (coupon.status !== 'ACTIVE') {
      throw refuse(CouponErrorCode.Inactive, 'It has been switched off');
    }
    if (coupon.startsAt && now < coupon.startsAt) {
      throw refuse(CouponErrorCode.NotStarted, 'Try again once it starts');
    }
    if (coupon.expiresAt && now >= coupon.expiresAt) {
      throw refuse(CouponErrorCode.Expired, 'Its time is over');
    }
    if (coupon.currency !== CURRENCY) {
      throw refuse(
        CouponErrorCode.NotApplicable,
        `This coupon is not in ${CURRENCY}`,
      );
    }
    return coupon;
  }

  private async assertUsesLeft(
    coupon: Coupon,
    customerId: number,
    now: Date,
  ): Promise<void> {
    const { totalUsageLimit, perCustomerUsageLimit } = coupon;
    if (totalUsageLimit === null && perCustomerUsageLimit === null) return;
    const uses = await this.coupons.uses(coupon.id, customerId, now);
    // The customer's own use is said first: it is the more useful answer.
    if (
      perCustomerUsageLimit !== null &&
      uses.customer >= perCustomerUsageLimit
    ) {
      throw perCustomerUsageLimit === 1
        ? refuse(CouponErrorCode.AlreadyUsed, 'It can be used once')
        : refuse(
            CouponErrorCode.CustomerUsageLimitReached,
            `It can be used ${perCustomerUsageLimit} times`,
          );
    }
    if (totalUsageLimit !== null && uses.total >= totalUsageLimit) {
      throw refuse(
        CouponErrorCode.UsageLimitReached,
        'All its uses have been taken',
      );
    }
  }

  /** The cart's lines at the prices checkout would charge now. */
  private async priced(
    { lines, hasUnsupportedLines }: CouponPreviewRequest,
    now: Date,
  ) {
    const unfit = (detail: string) =>
      refuse(CouponErrorCode.NotApplicable, detail);
    if (hasUnsupportedLines) {
      throw unfit('Your cart holds an item that takes no coupons');
    }
    if (lines.length === 0) throw unfit('Your cart is empty');

    const variants = new Map(
      (await this.catalog.byCodes(lines.map((line) => line.variantId))).map(
        (variant) => [variant.variantId, variant],
      ),
    );
    const productIds = await this.coupons.productRowIds([
      ...new Set([...variants.values()].map((v) => v.productId)),
    ]);
    return lines.map(({ variantId, quantity }) => {
      const variant = variants.get(variantId);
      const productId = variant && productIds.get(variant.productId);
      if (
        !variant?.onSale ||
        !variant.price ||
        !productId ||
        !Number.isInteger(quantity) ||
        quantity < 1
      ) {
        throw unfit('An item in your cart cannot be bought as it is');
      }
      const unit = effectivePrice(variant.price, { at: now }).effectivePrice;
      return {
        productId,
        variantId: variant.variantRowId,
        quantity,
        subtotal: toMinor(unit) * BigInt(quantity),
      };
    });
  }
}
