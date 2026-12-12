import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { CouponRepository } from '../coupon/coupon.repository.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import { CouponErrorCode, CouponException } from '../coupon/coupon.errors.js';
import { CartStateRepository } from '../shopping-cart/cart-state.repository.js';
import { cartOwner } from '../shopping-cart/cart-owner.js';
import {
  CART_EMPTY_MESSAGE,
  type CheckoutCaller,
  CheckoutService,
  type PricedCart,
} from './checkout.service.js';
import type {
  AvailableCouponListDto,
  CouponBreakdownDto,
  CouponFormDto,
} from './dto/storefront-coupon.dto.js';

const toBreakdown = ({
  items,
  coupon,
  shippingCharge,
  paymentFee,
  totals,
}: PricedCart): CouponBreakdownDto => ({
  Applied: coupon !== null,
  CouponCode: coupon?.code ?? null,
  Name: coupon?.name ?? null,
  Description: coupon?.description ?? null,
  DiscountType: coupon?.discountType ?? null,
  DiscountValue: coupon ? Number(coupon.discountValue) : null,
  ExpiresAt: coupon?.expiresAt ?? null,
  SubTotal: totals.subTotal,
  EligibleSubTotal: Number(coupon?.eligibleSubtotal ?? 0),
  DiscountAmount: Number(coupon?.discountAmount ?? 0),
  ShippingDiscount: Number(coupon?.shippingDiscountAmount ?? 0),
  ShippingCharge: shippingCharge,
  ShippingPending: shippingCharge === null,
  TaxAmount: 0,
  PaymentFee: paymentFee,
  PayableAmount: totals.total,
  // A coupon takes only variant lines, so its lines match these by position.
  Items: items.map((item, index) => ({
    VariantId: item.variantId ?? 0,
    ProductId: item.catalogProductId ?? 0,
    Quantity: item.quantity,
    LineSubTotal: item.subTotal,
    DiscountAmount: Number(coupon?.lines[index].discountAmount ?? 0),
    Eligible: coupon?.lines[index].eligible ?? false,
  })),
  CouponError: null,
});

/** The coupons of a signed-in customer in the storefront apps. */
@Injectable()
export class StorefrontCouponsService {
  constructor(
    private readonly sessions: CustomerSessionService,
    private readonly coupons: CouponRepository,
    private readonly checkout: CheckoutService,
    private readonly cartStates: CartStateRepository,
  ) {}

  /** What the code would take off the cart; saves nothing. */
  async validate(
    caller: CheckoutCaller,
    form: CouponFormDto,
  ): Promise<CouponBreakdownDto> {
    return toBreakdown(
      await this.checkout.priceCart(
        caller,
        form.CouponCode,
        form.ShippingAddressId,
      ),
    );
  }

  /** `validate`, and the code stays with the cart; checkout then uses it. */
  async apply(
    caller: CheckoutCaller,
    form: CouponFormDto,
  ): Promise<CouponBreakdownDto> {
    const breakdown = await this.validate(caller, form);
    await this.cartStates.saveCouponCode(
      await this.owner(caller),
      breakdown.CouponCode!,
    );
    return breakdown;
  }

  /**
   * The applied coupon checked again against the cart as it is now. One that
   * no longer works stays applied, named in `CouponError`, until removed.
   */
  async applied(
    caller: CheckoutCaller,
    addressId: number | undefined,
  ): Promise<CouponBreakdownDto> {
    const code = await this.cartStates.couponCode(await this.owner(caller));
    try {
      return toBreakdown(
        await this.checkout.priceCart(caller, code, addressId),
      );
    } catch (error) {
      const empty =
        error instanceof BadRequestException &&
        (error.getResponse() as { message: string }).message ===
          CART_EMPTY_MESSAGE;
      if (!(error instanceof CouponException) && !empty) throw error;
      const { code: errorCode, errors } = error.getResponse() as {
        code?: string;
        errors: string[];
      };
      return {
        ...toBreakdown(await this.checkout.priceCart(caller, null, addressId)),
        CouponCode: code,
        CouponError: {
          Code: errorCode ?? CouponErrorCode.NotApplicable,
          Message: errors[0],
        },
      };
    }
  }

  /**
   * Takes the coupon off the cart; fine when there is none. Returns the cart's
   * amounts without it, or null when the cart cannot be priced as it is.
   */
  async remove(
    caller: CheckoutCaller,
    addressId: number | undefined,
  ): Promise<CouponBreakdownDto | null> {
    await this.cartStates.clearCouponCode(await this.owner(caller));
    try {
      return toBreakdown(
        await this.checkout.priceCart(caller, null, addressId),
      );
    } catch (error) {
      if (error instanceof HttpException) return null;
      throw error;
    }
  }

  private async owner({ session, client }: CheckoutCaller) {
    const { customerId } = await this.sessions.load(session!);
    return cartOwner({ customerId }, client);
  }

  async available(
    session: CustomerTokenClaims,
    now: Date = new Date(),
  ): Promise<AvailableCouponListDto> {
    const { customerId } = await this.sessions.load(session);
    const coupons = await this.coupons.available(customerId, now);
    return {
      Items: coupons.map((coupon) => ({
        CouponCode: coupon.code,
        Name: coupon.name,
        Description: coupon.description,
        DiscountType: coupon.discountType,
        DiscountValue: Number(coupon.discountValue),
        MinimumOrderAmount: Number(coupon.minimumOrderAmount),
        MaximumDiscountAmount:
          coupon.maximumDiscountAmount === null
            ? null
            : Number(coupon.maximumDiscountAmount),
        ExpiresAt: coupon.expiresAt,
        FirstOrderOnly: coupon.firstOrderOnly,
        ApplicabilityScope: coupon.applicabilityScope,
      })),
    };
  }
}
