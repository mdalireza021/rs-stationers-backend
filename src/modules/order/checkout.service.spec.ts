import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import {
  discountOf,
  welcomeCoupon,
} from '../../../test/fixtures/discount.fixtures.js';
import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import { formatPrice } from '../catalog/price.formatter.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import type { CustomerAddressFormDto } from '../customer/dto/customer-address.dto.js';
import { DirectoryService } from '../directory/directory.service.js';
import { DiscountCalculator } from '../discount/discount-engine.js';
import { DiscountType } from '../discount/discount-type.js';
import { DiscountService } from '../discount/discount.service.js';
import { CashOnDeliveryPaymentMethod } from '../payment/cash-on-delivery.payment-method.js';
import { PaymentService } from '../payment/payment.service.js';
import {
  ADDRESS_SETTINGS,
  APP_LANDING_SETTINGS,
  STOREFRONT_SETTINGS,
  type StorefrontSettings,
} from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  DEFAULT_STORE_SETTINGS,
  type StoreSettings,
} from '../settings/store-settings.js';
import { ShippingResolverService } from '../shipping/shipping-resolver.service.js';
import { ShippingException } from '../shipping/shipping.errors.js';
import { ShippingQuoteService } from './shipping-quote.service.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import type { StoredCartLine } from '../shopping-cart/shopping-cart.repository.js';
import {
  CheckoutService,
  type CheckoutCaller,
  parseIdempotencyKey,
} from './checkout.service.js';
import type { CheckoutFormDto } from './dto/checkout.dto.js';
import { requestHashOf } from './idempotency.js';
import { OrderProcessingService } from './order-processing.service.js';
import { OrderRepository } from './order.repository.js';
import { noVariants } from '../../../test/fixtures/catalog-line.fixtures.js';

const now = new Date('2026-12-04T12:00:00Z');
const signedIn: CheckoutCaller = {
  session: { CustomerId: 5, exp: 2_000_000_000, iat: 1_700_000_000 },
  client: { deviceId: 'device-1' } as CheckoutCaller['client'],
};
const guest: CheckoutCaller = { session: null, client: signedIn.client };

const savedAddress = {
  addressId: 1,
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  phone: '+8801700000000',
  districtId: 14,
  cityId: 6,
  area: 'Mirpur 10',
  streetAddress: 'House 12, Road 5',
  zipPostalCode: '1216',
  createdAt: now,
};
const officeAddress = {
  ...savedAddress,
  addressId: 2,
  districtId: 10,
  cityId: null,
  area: null,
  streetAddress: 'Agrabad C/A',
};
const jane = {
  customerId: 5,
  email: 'jane@example.com',
  addresses: [savedAddress, officeAddress],
};

/** Two medium red sneakers and three 100-page notebooks: tk 3,260. */
const sneakerLine: StoredCartLine = {
  id: 301,
  productId: 1001,
  attributes: [
    { attributeId: 1, valueIds: [11] },
    { attributeId: 2, valueIds: [21] },
  ],
  attributesKey: '1:11|2:21',
  quantity: 2,
};
const notebookLine: StoredCartLine = {
  id: 302,
  productId: 1002,
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributesKey: '1:11',
  quantity: 3,
};

const insideDhaka = {
  shippingMethodId: 1,
  name: 'Standard delivery',
  description: null,
  charge: 60,
  priceVersion: 1,
};

const form = (change: Partial<CheckoutFormDto> = {}): CheckoutFormDto => ({
  ShippingAddressId: 1,
  ShippingMethodId: 1,
  PaymentMethod: 'Payments.CashOnDelivery',
  ...change,
});

const wholeAddress: CustomerAddressFormDto = {
  FullName: ' Rahim Uddin ',
  Phone: '+880 1800-000000',
  DistrictId: 10,
  StreetAddress: 'Road 3',
};

const errorOf = async (promise: Promise<unknown>) =>
  promise.catch((caught: unknown) => caught);

describe('CheckoutService', () => {
  let service: CheckoutService;
  let settings: StoreSettings;
  let storefront: StorefrontSettings;
  const sessions = { load: vi.fn() };
  const cart = { findByOwner: vi.fn() };
  const products = { findPublishedByIds: vi.fn() };
  const directory = {
    addressChoices: vi.fn((districtId: number | null) =>
      Promise.resolve({
        districts: [
          { id: 10, name: 'Chattogram' },
          { id: 14, name: 'Dhaka' },
        ],
        cities: districtId === 14 ? [{ id: 6, name: 'Mirpur' }] : [],
      }),
    ),
    names: vi.fn(() =>
      Promise.resolve({
        districts: new Map([
          [10, 'Chattogram'],
          [14, 'Dhaka'],
        ]),
        cities: new Map([[6, 'Mirpur']]),
      }),
    ),
  };
  const shipping = { resolve: vi.fn(), assertPlace: vi.fn() };
  const quotes = new ShippingQuoteService({
    get: () => 'unit-test-secret-of-at-least-32-bytes',
  } as unknown as ConstructorParameters<typeof ShippingQuoteService>[0]);
  const orders = { findByIdempotencyKey: vi.fn() };
  const processing = { placeOrder: vi.fn() };
  const discounts = { forShopper: vi.fn() };

  /** The form with the quote a summary would have given it. */
  const quoted = (change: Partial<CheckoutFormDto> = {}) =>
    form({
      ShippingQuote: quotes.sign('customer:5', insideDhaka, now).token,
      ...change,
    });

  const summary = (caller: CheckoutCaller, change?: Partial<CheckoutFormDto>) =>
    service.summary(caller, { Data: form(change) });

  beforeEach(async () => {
    vi.clearAllMocks();
    settings = { ...DEFAULT_STORE_SETTINGS, codAdditionalFee: 20 };
    storefront = { ...STOREFRONT_SETTINGS.defaults };
    sessions.load.mockResolvedValue(jane);
    cart.findByOwner.mockResolvedValue([sneakerLine, notebookLine]);
    products.findPublishedByIds.mockResolvedValue([sneaker(), notebook()]);
    shipping.resolve.mockResolvedValue({ ...insideDhaka });
    orders.findByIdempotencyKey.mockResolvedValue(null);
    discounts.forShopper.mockResolvedValue({
      calculator: DiscountCalculator.NONE,
      coupons: [],
    });
    const moduleRef = await Test.createTestingModule({
      providers: [
        ...noVariants,
        CheckoutService,
        ProductVariantResolver,
        { provide: CustomerSessionService, useValue: sessions },
        {
          provide: SettingsService,
          useValue: {
            getAddressSettings: () =>
              Promise.resolve({ ...ADDRESS_SETTINGS.defaults }),
            getSettings: () =>
              Promise.resolve({
                store: settings,
                storefront,
                appLanding: APP_LANDING_SETTINGS.defaults,
              }),
          },
        },
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: ProductRepository, useValue: products },
        { provide: DirectoryService, useValue: directory },
        { provide: ShippingResolverService, useValue: shipping },
        { provide: ShippingQuoteService, useValue: quotes },
        {
          provide: PaymentService,
          useValue: new PaymentService([new CashOnDeliveryPaymentMethod()]),
        },
        { provide: DiscountService, useValue: discounts },
        { provide: OrderRepository, useValue: orders },
        { provide: OrderProcessingService, useValue: processing },
      ],
    }).compile();
    service = moduleRef.get(CheckoutService);
  });

  describe('summary', () => {
    it("prices the customer's cart with shipping to the address and the COD fee", async () => {
      const res = await summary(signedIn, { CustomerNote: '  Call first ' });

      expect(res.Data).toMatchObject({
        Items: [
          {
            ProductId: 1001,
            Sku: 'SNK-11-21',
            Quantity: 2,
            UnitPrice: 1450,
            SubTotal: 2900,
          },
          { ProductId: 1002, Quantity: 3, UnitPrice: 120, SubTotal: 360 },
        ],
        ShippingAddress: {
          FullName: 'Jane Doe',
          DistrictName: 'Dhaka',
          AreaName: 'Mirpur',
        },
        BillingAddress: { FullName: 'Jane Doe', AreaName: 'Mirpur' },
        ShippingMethodId: 1,
        ShippingMethodName: 'Standard delivery',
        IsFreeShipping: false,
        PaymentMethod: 'Payments.CashOnDelivery',
        PaymentMethodName: 'Cash on delivery',
        CustomerNote: 'Call first',
        SubTotal: 3260,
        Shipping: 60,
        PaymentMethodAdditionalFee: 20,
        SubTotalDiscount: 0,
        Discount: 0,
        OrderTotal: 3340,
        FormattedOrderTotal: 'tk 3,340.00',
        Discounts: [],
      });
      expect(discounts.forShopper).toHaveBeenCalledWith(
        {
          owner: { key: 'customer:5', customerId: 5, deviceId: 'device-1' },
          roles: ['Registered'],
        },
        expect.any(Date),
      );
      expect(shipping.resolve).toHaveBeenCalledWith(14, 6);
      expect(cart.findByOwner).toHaveBeenCalledWith(
        { key: 'customer:5', customerId: 5, deviceId: 'device-1' },
        'ShoppingCart',
      );
    });

    it('bills another address book address when asked', async () => {
      const res = await summary(signedIn, { BillingAddressId: 2 });

      expect(res.Data.BillingAddress).toMatchObject({
        StreetAddress: 'Agrabad C/A',
        DistrictName: 'Chattogram',
        AreaId: null,
      });
      // An old record: its typed area is kept on the street.
      expect(res.Data.ShippingAddress.StreetAddress).toBe(
        'House 12, Road 5, Mirpur 10',
      );
    });

    it('refuses to check out while the store is closed', async () => {
      storefront.storeClosed = true;

      const error = await errorOf(summary(signedIn));

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(error).toMatchObject({
        response: { message: 'The store is closed' },
      });
      expect(cart.findByOwner).not.toHaveBeenCalled();
    });

    it('asks guests to sign in while guest checkout is off', async () => {
      const error = await errorOf(summary(guest));

      expect(error).toBeInstanceOf(UnauthorizedException);
      expect(cart.findByOwner).not.toHaveBeenCalled();
    });

    it('lets guests check out with a whole address when the store allows it', async () => {
      settings.anonymousCheckoutAllowed = true;

      const res = await summary(guest, {
        ShippingAddressId: undefined,
        ShippingAddress: wholeAddress,
      });
      expect(res.Data.ShippingAddress).toMatchObject({
        FullName: 'Rahim Uddin',
        Phone: '+8801800000000',
        DistrictName: 'Chattogram',
        AreaId: null,
      });
      expect(cart.findByOwner).toHaveBeenCalledWith(
        { key: 'guest:device-1', customerId: null, deviceId: 'device-1' },
        'ShoppingCart',
      );
      expect(sessions.load).not.toHaveBeenCalled();
      expect(discounts.forShopper).toHaveBeenCalledWith(
        expect.objectContaining({ roles: [] }),
        expect.any(Date),
      );

      // The address book is for signed-in customers.
      await expect(summary(guest)).rejects.toMatchObject({
        status: 403,
        response: { code: 'ADDRESS_ACCESS_DENIED' },
      });
    });

    it('refuses an empty cart', async () => {
      cart.findByOwner.mockResolvedValue([]);

      const error = await errorOf(summary(signedIn));
      expect((error as BadRequestException).getResponse()).toEqual({
        message: 'Your shopping cart is empty',
        errors: ['Add products to your cart before checking out'],
      });
    });

    it('lists every problem with the form', async () => {
      const cases: [Partial<CheckoutFormDto>, string[]][] = [
        [
          { ShippingAddressId: null, PaymentMethod: 'Payments.Manual' },
          [
            'Data.ShippingAddressId or Data.ShippingAddress is required',
            'Data.PaymentMethod must be one of: Payments.CashOnDelivery',
          ],
        ],
        [
          { ShippingAddress: wholeAddress },
          ['Send Data.ShippingAddressId or Data.ShippingAddress, not both'],
        ],
        [
          {
            ShippingAddressId: undefined,
            ShippingAddress: {
              ...wholeAddress,
              FullName: ' ',
              DistrictId: 14,
            },
          },
          [
            'Data.ShippingAddress.FullName is required',
            'Data.ShippingAddress.AreaId is required',
          ],
        ],
      ];
      for (const [change, errors] of cases) {
        const error = await errorOf(summary(signedIn, change));
        expect((error as BadRequestException).getResponse()).toEqual({
          message: 'Validation failed',
          errors,
        });
      }
    });

    it('reports a delivery place that cannot be served by its code', async () => {
      shipping.assertPlace.mockRejectedValueOnce(
        new ShippingException('AREA_INACTIVE', 'Area Mirpur is closed'),
      );

      await expect(summary(signedIn)).rejects.toMatchObject({
        status: 422,
        response: { code: 'AREA_INACTIVE' },
      });
      expect(shipping.assertPlace).toHaveBeenCalledWith(14, 6);
    });

    it('answers 404 for an address that is not in the book', async () => {
      await expect(
        summary(signedIn, { ShippingAddressId: 9 }),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: 'ADDRESS_NOT_FOUND' },
      });
    });

    it("refuses a cart with lines that cannot be bought, as the cart's warnings say", async () => {
      cart.findByOwner.mockResolvedValue([
        { ...sneakerLine, quantity: 6 },
        { ...notebookLine, productId: 1009 },
      ]);

      const error = await errorOf(summary(signedIn));
      expect((error as BadRequestException).getResponse()).toEqual({
        message: 'Your cart cannot be checked out',
        errors: [
          'Classic Canvas Sneaker: Only 5 left in stock',
          'Product 1009: This product is no longer available',
        ],
      });
      expect(shipping.resolve).not.toHaveBeenCalled();
    });

    it("refuses a subtotal below the store's minimum", async () => {
      settings.orderMinimumSubtotal = 5000;

      const error = await errorOf(summary(signedIn));
      expect((error as BadRequestException).getResponse()).toEqual({
        message: 'Your cart cannot be checked out',
        errors: ['Minimum order sub-total amount is tk 5,000.00'],
      });
    });

    it('ignores a shipping method the client asks for', async () => {
      const res = await summary(signedIn, { ShippingMethodId: 2 });

      expect(res.Data).toMatchObject({ ShippingMethodId: 1, Shipping: 60 });
    });

    it('gives a quote for the shipping it shows', async () => {
      const res = await service.summary(signedIn, { Data: form() }, now);

      expect(res.Data.ShippingQuoteExpiresAt).toEqual(
        new Date(now.getTime() + 15 * 60 * 1000),
      );
      expect(() =>
        quotes.verify(res.Data.ShippingQuote, 'customer:5', insideDhaka, now),
      ).not.toThrow();
    });

    it("takes the shopper's discounts off the products, the subtotal, shipping and the total", async () => {
      discounts.forShopper.mockResolvedValue({
        calculator: new DiscountCalculator([
          discountOf({ categoryIds: [4] }),
          welcomeCoupon(),
          discountOf({
            discountId: 3,
            name: 'Half price delivery',
            discountType: DiscountType.AssignedToShipping,
            discountPercentage: 50,
            categoryIds: [],
          }),
          discountOf({
            discountId: 4,
            name: 'tk 50 off',
            discountType: DiscountType.AssignedToOrderTotal,
            usePercentage: false,
            discountAmount: 50,
            categoryIds: [],
          }),
        ]),
        coupons: [],
      });

      const res = await summary(signedIn);
      expect(res.Data).toMatchObject({
        Items: [
          { ProductId: 1001, UnitPrice: 1450, SubTotal: 2900, Discount: 0 },
          {
            ProductId: 1002,
            UnitPrice: 108,
            SubTotal: 324,
            Discount: 36,
            FormattedDiscount: 'tk 36.00',
          },
        ],
        SubTotal: 3224,
        SubTotalDiscount: 100,
        FormattedSubTotalDiscount: 'tk 100.00',
        Shipping: 30,
        PaymentMethodAdditionalFee: 20,
        Discount: 50,
        OrderTotal: 3124,
        Discounts: [
          {
            Name: '10% off notebooks',
            CouponCode: null,
            Amount: 36,
            FormattedAmount: 'tk 36.00',
          },
          {
            Name: 'Welcome tk 100 off',
            CouponCode: 'WELCOME100',
            Amount: 100,
            FormattedAmount: 'tk 100.00',
          },
          {
            Name: 'Half price delivery',
            CouponCode: null,
            Amount: 30,
            FormattedAmount: 'tk 30.00',
          },
          {
            Name: 'tk 50 off',
            CouponCode: null,
            Amount: 50,
            FormattedAmount: 'tk 50.00',
          },
        ],
      });
    });

    it('charges no shipping when the order ships free', async () => {
      settings.freeShippingOverAmount = 3000;

      const res = await summary(signedIn);
      expect(res.Data).toMatchObject({
        IsFreeShipping: true,
        Shipping: 0,
        OrderTotal: 3280,
      });
    });

    it('blocks checkout when the district has no method', async () => {
      shipping.resolve.mockRejectedValue(
        new ShippingException('SHIPPING_NOT_CONFIGURED', 'none'),
      );

      await expect(summary(signedIn)).rejects.toMatchObject({
        status: 422,
        response: { code: 'SHIPPING_NOT_CONFIGURED' },
      });
    });
  });

  describe('confirm', () => {
    it('places the order the summary shows, under the idempotency key', async () => {
      const order = placedOrder();
      processing.placeOrder.mockResolvedValue(order);

      const res = await service.confirm(
        signedIn,
        { Data: quoted() },
        'checkout-0001',
        now,
      );
      expect(res).toMatchObject({
        Data: {
          OrderId: 7,
          CustomOrderNumber: 'RS-000007',
          IsCancellable: true,
        },
        Message: 'Your order has been placed',
        ErrorList: [''],
      });
      expect(orders.findByIdempotencyKey).toHaveBeenCalledWith(
        'customer:5',
        'checkout-0001',
      );
      expect(processing.placeOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: { key: 'customer:5', customerId: 5, deviceId: 'device-1' },
          totals: expect.objectContaining({ total: 3340 }) as unknown,
        }),
        { idempotencyKey: 'checkout-0001', requestHash: requestHashOf(form()) },
        now,
      );
    });

    it('places the discounts the summary shows', async () => {
      processing.placeOrder.mockResolvedValue(placedOrder());
      discounts.forShopper.mockResolvedValue({
        calculator: new DiscountCalculator([welcomeCoupon()]),
        coupons: [],
      });

      await service.confirm(signedIn, { Data: quoted() }, 'checkout-0001', now);
      expect(discounts.forShopper).toHaveBeenCalledWith(expect.anything(), now);
      expect(processing.placeOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          totals: expect.objectContaining({
            subTotalDiscount: 100,
            total: 3240,
          }) as unknown,
          discounts: [
            {
              discountId: 2,
              name: 'Welcome tk 100 off',
              discountType: DiscountType.AssignedToOrderSubTotal,
              couponCode: 'WELCOME100',
              amount: 100,
            },
          ],
        }),
        { idempotencyKey: 'checkout-0001', requestHash: requestHashOf(form()) },
        now,
      );
    });

    it('returns the order a retry with the same key already placed, placing nothing', async () => {
      orders.findByIdempotencyKey.mockResolvedValue(
        placedOrder({ requestHash: requestHashOf(form()) }),
      );
      // The first attempt emptied the cart.
      cart.findByOwner.mockResolvedValue([]);

      const res = await service.confirm(
        signedIn,
        { Data: quoted() },
        'checkout-0001',
        now,
      );
      expect(res.Data.OrderId).toBe(7);
      expect(processing.placeOrder).not.toHaveBeenCalled();
    });

    it('refuses a key that placed an order with another body', async () => {
      orders.findByIdempotencyKey.mockResolvedValue(
        placedOrder({ requestHash: requestHashOf(form()) }),
      );

      const error = await errorOf(
        service.confirm(
          signedIn,
          { Data: { ...quoted(), ShippingMethodId: 2 } },
          'checkout-0001',
          now,
        ),
      );
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(processing.placeOrder).not.toHaveBeenCalled();
    });

    it('answers a retry racing the attempt that emptied the cart with its order', async () => {
      orders.findByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(
          placedOrder({ requestHash: requestHashOf(form()) }),
        );
      cart.findByOwner.mockResolvedValue([]);

      const res = await service.confirm(
        signedIn,
        { Data: quoted() },
        'checkout-0001',
        now,
      );
      expect(res.Data.OrderId).toBe(7);
      expect(orders.findByIdempotencyKey).toHaveBeenCalledTimes(2);
      expect(processing.placeOrder).not.toHaveBeenCalled();
    });

    it('still reports an empty cart when no attempt placed the order', async () => {
      cart.findByOwner.mockResolvedValue([]);

      const error = await errorOf(
        service.confirm(signedIn, { Data: quoted() }, 'checkout-0001', now),
      );
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: 'Your shopping cart is empty',
      });
      expect(orders.findByIdempotencyKey).toHaveBeenCalledTimes(2);
    });

    it('places the order only at the total the customer saw', async () => {
      processing.placeOrder.mockResolvedValue(placedOrder());

      const error = await errorOf(
        service.confirm(
          signedIn,
          { Data: { ...quoted(), ExpectedTotal: 3300 } },
          'checkout-0001',
          now,
        ),
      );
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        message: 'The order total has changed',
        errors: [
          `The total is now ${formatPrice(3340)}; review the order and confirm it again`,
        ],
        data: { OrderTotal: 3340 },
      });
      expect(processing.placeOrder).not.toHaveBeenCalled();

      await service.confirm(
        signedIn,
        { Data: { ...quoted(), ExpectedTotal: 3340 } },
        'checkout-0001',
        now,
      );
      expect(processing.placeOrder).toHaveBeenCalledTimes(1);
    });

    it.each([
      [undefined, {}, 400, 'SHIPPING_QUOTE_REQUIRED'],
      ['forged.token', {}, 400, 'SHIPPING_QUOTE_INVALID'],
      ['quote', { charge: 90, priceVersion: 2 }, 409, 'SHIPPING_PRICE_CHANGED'],
      ['quote', { shippingMethodId: 2 }, 409, 'SHIPPING_METHOD_CHANGED'],
    ])(
      'places nothing with the quote %s when shipping is %o',
      async (token, change, status, code) => {
        const ShippingQuote =
          token === 'quote' ? quoted().ShippingQuote : token;
        shipping.resolve.mockResolvedValue({ ...insideDhaka, ...change });

        await expect(
          service.confirm(
            signedIn,
            { Data: form({ ShippingQuote }) },
            'checkout-0001',
            now,
          ),
        ).rejects.toMatchObject({ status, response: { code } });
        expect(processing.placeOrder).not.toHaveBeenCalled();
      },
    );

    it('places nothing with an expired quote, and sends a new one', async () => {
      const later = new Date(now.getTime() + 15 * 60 * 1000);

      await expect(
        service.confirm(signedIn, { Data: quoted() }, 'checkout-0001', later),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          code: 'SHIPPING_QUOTE_EXPIRED',
          data: { ShippingQuote: expect.any(String) as unknown },
        },
      });
    });

    it('requires a well-formed idempotency key', async () => {
      const error = await errorOf(
        service.confirm(signedIn, { Data: quoted() }, undefined, now),
      );
      expect((error as BadRequestException).getResponse()).toEqual({
        message: 'Validation failed',
        errors: ['Idempotency-Key header is required'],
      });
      expect(orders.findByIdempotencyKey).not.toHaveBeenCalled();
    });
  });

  it('accepts idempotency keys of 8 to 100 safe characters', () => {
    expect(parseIdempotencyKey(' 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed ')).toBe(
      '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
    );
    for (const bad of ['short', 'has space inside', 'x'.repeat(101), '']) {
      expect(() => parseIdempotencyKey(bad)).toThrow(BadRequestException);
    }
  });
});
