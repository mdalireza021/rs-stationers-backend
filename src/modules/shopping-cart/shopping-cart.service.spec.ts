import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Transaction } from '../../database/transaction-runner.js';
import {
  eraser,
  notebook,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { DEFAULT_STORE_SETTINGS } from '../settings/store-settings.js';
import {
  APP_LANDING_SETTINGS,
  STOREFRONT_SETTINGS,
} from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  discountOf,
  welcomeCoupon,
} from '../../../test/fixtures/discount.fixtures.js';
import { DiscountCalculator } from '../discount/discount-engine.js';
import { DiscountType } from '../discount/discount-type.js';
import { DiscountService } from '../discount/discount.service.js';
import type { CartOwner, Shopper } from './cart-owner.js';
import type { AddToCartFormDto } from './dto/add-to-cart.dto.js';
import {
  CartLineLimitError,
  ShoppingCartRepository,
  type StoredCartLine,
} from './shopping-cart.repository.js';
import {
  CART_CLEARED_MESSAGE,
  CART_ITEM_REMOVED_MESSAGE,
  CART_UPDATED_MESSAGE,
  COUPON_APPLIED_MESSAGE,
  COUPON_REMOVED_MESSAGE,
  ShoppingCartService,
} from './shopping-cart.service.js';
import { ShoppingCartType } from './shopping-cart-type.js';
import { noVariants } from '../../../test/fixtures/catalog-line.fixtures.js';

const CART = ShoppingCartType.ShoppingCart;

const guest: CartOwner = {
  key: 'guest:device-1',
  customerId: null,
  deviceId: 'device-1',
};
const shopper: Shopper = { owner: guest, roles: [] };
const now = new Date('2026-12-04T12:00:00Z');
const mediumRed = [
  { AttributeId: 1, ValueIds: [11] },
  { AttributeId: 2, ValueIds: [21] },
];
/** Two medium red sneakers (tk 1,450, 5 in stock) and three notebooks. */
const sneakerLine: StoredCartLine = {
  id: 101,
  productId: 1001,
  attributes: [
    { attributeId: 1, valueIds: [11] },
    { attributeId: 2, valueIds: [21] },
  ],
  attributesKey: '1:11|2:21',
  quantity: 2,
};
const notebookLine: StoredCartLine = {
  id: 102,
  productId: 1002,
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributesKey: '1:11',
  quantity: 3,
};

/** Another line of the cart, as `findProductLines` returns it. */
const otherLine = (
  productId: number,
  pairs: [number, number[]][],
  quantity: number,
): StoredCartLine => ({
  id: 103,
  productId,
  attributes: pairs.map(([attributeId, valueIds]) => ({
    attributeId,
    valueIds,
  })),
  attributesKey: pairs
    .map(([id, values]) => `${id}:${values.join(',')}`)
    .join('|'),
  quantity,
});

describe('ShoppingCartService', () => {
  let service: ShoppingCartService;
  const products = { findPublished: vi.fn(), findPublishedByIds: vi.fn() };
  const cart = {
    findProductLines: vi.fn(),
    addQuantity: vi.fn(),
    countProducts: vi.fn(),
    findByOwner: vi.fn(),
    findLine: vi.fn(),
    setQuantity: vi.fn(),
    deleteLine: vi.fn(),
    deleteByOwner: vi.fn(),
    setProductQuantity: vi.fn(),
    deleteProductLine: vi.fn(),
  };
  const settings = {
    getStoreSettings: vi.fn(),
    getStorefrontSettings: vi.fn(),
    getSettings: vi.fn(),
  };
  const discounts = {
    forShopper: vi.fn(),
    applyCoupon: vi.fn(),
    removeCoupon: vi.fn(),
  };

  const add = (change: Partial<AddToCartFormDto> = {}) =>
    service.addToCart(
      guest,
      {
        Data: {
          ProductId: 1001,
          Quantity: 2,
          Attributes: mediumRed,
          ...change,
        },
      },
      now,
    );
  const expectCannotAdd = async (
    result: Promise<unknown>,
    errors: string[],
  ) => {
    await expect(result).rejects.toBeInstanceOf(BadRequestException);
    await expect(result).rejects.toMatchObject({
      response: {
        message: 'The product could not be added to the cart',
        errors,
      },
    });
    expect(cart.addQuantity).not.toHaveBeenCalled();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    products.findPublished.mockResolvedValue(sneaker());
    cart.findProductLines.mockResolvedValue([]);
    cart.addQuantity.mockImplementation(
      (_owner: CartOwner, _type: unknown, _line: unknown, quantity: number) =>
        Promise.resolve(quantity),
    );
    cart.countProducts.mockResolvedValue(5);
    cart.findByOwner.mockResolvedValue([sneakerLine, notebookLine]);
    products.findPublishedByIds.mockResolvedValue([sneaker(), notebook()]);
    settings.getStoreSettings.mockResolvedValue({ ...DEFAULT_STORE_SETTINGS });
    settings.getStorefrontSettings.mockResolvedValue({
      ...STOREFRONT_SETTINGS.defaults,
    });
    settings.getSettings.mockImplementation(async () => ({
      store: (await settings.getStoreSettings()) as unknown,
      storefront: (await settings.getStorefrontSettings()) as unknown,
      appLanding: APP_LANDING_SETTINGS.defaults,
    }));
    discounts.forShopper.mockResolvedValue({
      calculator: DiscountCalculator.NONE,
      coupons: [],
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        ...noVariants,
        ShoppingCartService,
        ProductVariantResolver,
        { provide: ProductRepository, useValue: products },
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: SettingsService, useValue: settings },
        { provide: DiscountService, useValue: discounts },
      ],
    }).compile();

    service = moduleRef.get(ShoppingCartService);
  });

  it("adds the line to the owner's cart and returns the new totals", async () => {
    await expect(add()).resolves.toEqual({
      Data: { ProductId: 1001, Quantity: 2, TotalShoppingCartProducts: 5 },
      Message: 'The product has been added to your shopping cart',
      ErrorList: [''],
    });

    const line = {
      productId: 1001,
      attributes: [
        { attributeId: 1, valueIds: [11] },
        { attributeId: 2, valueIds: [21] },
      ],
      attributesKey: '1:11|2:21',
    };
    // No session: outside a transaction.
    expect(cart.findProductLines).toHaveBeenCalledWith(
      guest,
      CART,
      1001,
      undefined,
    );
    expect(cart.addQuantity).toHaveBeenCalledWith(
      guest,
      CART,
      line,
      2,
      10,
      now,
      undefined,
    );
    expect(cart.countProducts).toHaveBeenCalledWith(guest, CART, undefined);
  });

  it('adds a product without combinations, with null attributes meaning none selected', async () => {
    const product = notebook();
    product.attributes[0].isRequired = false;
    products.findPublished.mockResolvedValue(product);

    await add({ ProductId: 1002, Attributes: null });

    expect(cart.addQuantity).toHaveBeenCalledWith(
      guest,
      CART,
      { productId: 1002, attributes: [], attributesKey: '' },
      2,
      100,
      now,
      undefined,
    );
  });

  it('returns 404 for a missing or unpublished product', async () => {
    products.findPublished.mockResolvedValue(null);

    const result = add({ ProductId: 404 });
    await expect(result).rejects.toBeInstanceOf(NotFoundException);
    await expect(result).rejects.toMatchObject({
      response: {
        message: 'Product not found',
        errors: ['There is no product with id 404'],
      },
    });
  });

  it('refuses a product whose buy button is disabled', async () => {
    products.findPublished.mockResolvedValue(
      sneaker({ disableBuyButton: true }),
    );

    await expectCannotAdd(add(), [
      'Classic Canvas Sneaker cannot be bought at the moment',
    ]);
  });

  it('refuses invalid attributes', async () => {
    await expectCannotAdd(
      add({ Attributes: [{ AttributeId: 1, ValueIds: [99] }] }),
      ['Value 99 is not a Size option'],
    );
  });

  it('asks for every missing required attribute', async () => {
    await expectCannotAdd(add({ Attributes: [] }), [
      'Please select Size',
      'Please select Color',
    ]);
  });

  it('refuses a combination that is not sold', async () => {
    await expectCannotAdd(
      add({
        Attributes: [
          { AttributeId: 1, ValueIds: [13] },
          { AttributeId: 2, ValueIds: [23] },
        ],
      }),
      ['This combination of options is not available'],
    );
  });

  it('refuses a sold-out combination', async () => {
    await expectCannotAdd(
      add({
        Attributes: [
          { AttributeId: 1, ValueIds: [13] },
          { AttributeId: 2, ValueIds: [22] },
        ],
      }),
      ['This product is out of stock'],
    );
  });

  it('applies the minimum quantity to the product, counting every line of it in the cart', async () => {
    products.findPublished.mockResolvedValue(notebook());
    const pages = [{ AttributeId: 1, ValueIds: [11] }];

    await expectCannotAdd(
      add({ ProductId: 1002, Quantity: 1, Attributes: pages }),
      ['The minimum quantity for this product is 2'],
    );

    // One of 200 pages in the cart: one of 100 pages makes two.
    cart.findProductLines.mockResolvedValue([otherLine(1002, [[1, [12]]], 1)]);
    await add({ ProductId: 1002, Quantity: 1, Attributes: pages });
    expect(cart.addQuantity).toHaveBeenCalledOnce();
  });

  it('applies the maximum quantity to the product, counting every line of it in the cart', async () => {
    // Nine large red: two medium red make eleven.
    cart.findProductLines.mockResolvedValue([
      otherLine(
        1001,
        [
          [1, [12]],
          [2, [21]],
        ],
        9,
      ),
    ]);

    await expectCannotAdd(add(), [
      'You can buy at most 10 of this product (9 already in your cart)',
    ]);
  });

  it('refuses more than the variant has in stock, counting every line that takes from it', async () => {
    // Four gift-wrapped medium red take from the same 5.
    cart.findProductLines.mockResolvedValue([
      otherLine(
        1001,
        [
          [1, [11]],
          [2, [21]],
          [3, [31]],
        ],
        4,
      ),
    ]);

    await expectCannotAdd(add(), [
      'Only 5 left in stock (4 already in your cart)',
    ]);
  });

  it("reads and writes in the caller's transaction, when given one", async () => {
    const session = { id: 'session-1' } as unknown as Transaction;

    await service.addProduct(
      guest,
      sneaker(),
      1,
      sneakerLine.attributes,
      now,
      session,
    );
    expect(cart.findProductLines).toHaveBeenCalledWith(
      guest,
      CART,
      1001,
      session,
    );
    expect(cart.addQuantity).toHaveBeenCalledWith(
      guest,
      CART,
      expect.objectContaining({ productId: 1001 }),
      1,
      10,
      now,
      session,
    );
    expect(cart.countProducts).toHaveBeenCalledWith(guest, CART, session);
  });

  it('turns a concurrent add that went over the maximum into a 400', async () => {
    cart.addQuantity.mockRejectedValue(new CartLineLimitError(10));

    const result = add();
    await expect(result).rejects.toBeInstanceOf(BadRequestException);
    await expect(result).rejects.toMatchObject({
      response: { errors: ['You can buy at most 10 of this product'] },
    });
  });

  it('passes other storage errors on', async () => {
    const failure = new Error('connection lost');
    cart.addQuantity.mockRejectedValue(failure);

    await expect(add()).rejects.toBe(failure);
  });

  describe('getCart', () => {
    it("prices every line of the owner's cart with today's products", async () => {
      const result = await service.getCart(shopper);

      expect(cart.findByOwner).toHaveBeenCalledWith(guest, CART);
      expect(products.findPublishedByIds).toHaveBeenCalledWith([1001, 1002]);
      expect(result.Message).toBe('');
      expect(result.ErrorList).toEqual(['']);
      expect(
        result.Data.Items.map((item) => [
          item.Id,
          item.UnitPrice,
          item.SubTotal,
        ]),
      ).toEqual([
        [sneakerLine.id, 1450, 2900],
        [notebookLine.id, 120, 360],
      ]);
      expect(result.Data).toMatchObject({
        SubTotal: 3260,
        FormattedSubTotal: 'tk 3,260.00',
        TotalShoppingCartProducts: 5,
        Warnings: [],
        IsCheckoutAllowed: true,
      });
    });

    it('keeps a line whose product is no longer sold, with a warning', async () => {
      products.findPublishedByIds.mockResolvedValue([notebook()]);

      const { Data } = await service.getCart(shopper);
      expect(Data.Items[0]).toMatchObject({
        ProductName: null,
        UnitPrice: null,
        Warnings: ['This product is no longer available'],
      });
      expect(Data).toMatchObject({ SubTotal: 360, IsCheckoutAllowed: false });
    });

    it("warns about a subtotal below the store's minimum order", async () => {
      settings.getStoreSettings.mockResolvedValue({
        ...DEFAULT_STORE_SETTINGS,
        orderMinimumSubtotal: 5000,
      });

      const { Data } = await service.getCart(shopper);
      expect(Data.Warnings).toEqual([
        'Minimum order sub-total amount is tk 5,000.00',
      ]);
      expect(Data.IsCheckoutAllowed).toBe(false);
    });

    it('returns an empty cart that cannot be checked out', async () => {
      cart.findByOwner.mockResolvedValue([]);
      products.findPublishedByIds.mockResolvedValue([]);

      const { Data } = await service.getCart(shopper);
      expect(Data).toMatchObject({
        Items: [],
        SubTotal: 0,
        FormattedSubTotal: 'tk 0.00',
        SubTotalDiscount: 0,
        FormattedSubTotalDiscount: null,
        AppliedCoupons: [],
        TotalShoppingCartProducts: 0,
        Warnings: [],
        IsCheckoutAllowed: false,
      });
    });
  });

  describe('free delivery in the cart', () => {
    it('is free when every product in the cart ships free', async () => {
      products.findPublishedByIds.mockResolvedValue([
        { ...sneaker(), isFreeShipping: true },
        { ...notebook(), isFreeShipping: true },
      ]);

      const { Data } = await service.getCart(shopper);
      expect(Data).toMatchObject({ IsFreeShipping: true });
    });

    it("offers the store's amount", async () => {
      settings.getStoreSettings.mockResolvedValue({
        ...DEFAULT_STORE_SETTINGS,
        freeShippingOverAmount: 100000,
      });
      products.findPublishedByIds.mockResolvedValue([
        { ...sneaker(), isFreeShipping: false },
        { ...notebook(), isFreeShipping: false },
      ]);

      const { Data } = await service.getCart(shopper);
      expect(Data).toMatchObject({
        FreeShippingOverAmount: 100000,
        IsFreeShipping: false,
      });
    });
  });

  describe('updateItem', () => {
    const update = (quantity: number, itemId = sneakerLine.id) =>
      service.updateItem(
        shopper,
        itemId,
        { Data: { Quantity: quantity } },
        now,
      );
    const expectCannotUpdate = async (
      result: Promise<unknown>,
      errors: string[],
    ) => {
      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: { message: 'The cart item could not be updated', errors },
      });
      expect(cart.setQuantity).not.toHaveBeenCalled();
    };

    beforeEach(() => {
      cart.findLine.mockResolvedValue(sneakerLine);
      cart.setQuantity.mockResolvedValue(true);
    });

    it('sets the quantity of the line and returns the cart', async () => {
      const result = await update(4);

      expect(cart.findLine).toHaveBeenCalledWith(guest, CART, sneakerLine.id);
      expect(products.findPublished).toHaveBeenCalledWith(1001);
      expect(cart.setQuantity).toHaveBeenCalledWith(
        guest,
        CART,
        sneakerLine.id,
        4,
        now,
      );
      expect(result.Message).toBe(CART_UPDATED_MESSAGE);
      expect(result.Data.Items).toHaveLength(2);
    });

    it("returns 404 for a line that is not in the owner's cart", async () => {
      cart.findLine.mockResolvedValue(null);

      const result = update(4, 999);
      await expect(result).rejects.toBeInstanceOf(NotFoundException);
      await expect(result).rejects.toMatchObject({
        response: {
          message: 'Cart item not found',
          errors: ['There is no item 999 in your cart'],
        },
      });
      expect(cart.setQuantity).not.toHaveBeenCalled();
    });

    it('returns 404 when the line was removed while updating', async () => {
      cart.setQuantity.mockResolvedValue(false);

      await expect(update(4)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a quantity above the stock or the maximum', async () => {
      await expectCannotUpdate(update(6), ['Only 5 left in stock']);
      await expectCannotUpdate(update(11), [
        'You can buy at most 10 of this product',
        'Only 5 left in stock',
      ]);
    });

    it("counts the product's other lines, but not the line itself", async () => {
      cart.findProductLines.mockResolvedValue([
        sneakerLine,
        otherLine(
          1001,
          [
            [1, [11]],
            [2, [21]],
            [3, [31]],
          ],
          3,
        ),
      ]);

      await expectCannotUpdate(update(3), [
        'Only 5 left in stock (3 more in your cart with other options)',
      ]);
      expect(cart.findProductLines).toHaveBeenCalledWith(
        guest,
        CART,
        1001,
        undefined,
      );
      await update(2);
      expect(cart.setQuantity).toHaveBeenCalledOnce();
    });

    it('refuses a quantity below the minimum', async () => {
      cart.findLine.mockResolvedValue(notebookLine);
      products.findPublished.mockResolvedValue(notebook());

      await expectCannotUpdate(update(1, notebookLine.id), [
        'The minimum quantity for this product is 2',
      ]);
    });

    it('refuses to update a line whose product is no longer sold', async () => {
      products.findPublished.mockResolvedValue(null);

      await expectCannotUpdate(update(1), [
        'This product is no longer available',
      ]);
    });
  });

  describe('removeItem', () => {
    it('removes the line and returns the cart', async () => {
      cart.deleteLine.mockResolvedValue(true);
      cart.findByOwner.mockResolvedValue([notebookLine]);

      const result = await service.removeItem(shopper, sneakerLine.id, now);
      expect(cart.deleteLine).toHaveBeenCalledWith(
        guest,
        CART,
        sneakerLine.id,
        now,
      );
      expect(result.Message).toBe(CART_ITEM_REMOVED_MESSAGE);
      expect(result.Data.Items.map((item) => item.Id)).toEqual([
        notebookLine.id,
      ]);
    });

    it("returns 404 for a line that is not in the owner's cart", async () => {
      cart.deleteLine.mockResolvedValue(false);

      await expect(
        service.removeItem(shopper, sneakerLine.id, now),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  it('empties the cart, even when it is already empty', async () => {
    cart.deleteByOwner.mockResolvedValue(0);
    cart.findByOwner.mockResolvedValue([]);
    products.findPublishedByIds.mockResolvedValue([]);

    const result = await service.clearCart(shopper);
    expect(cart.deleteByOwner).toHaveBeenCalledWith(guest, CART);
    expect(result.Message).toBe(CART_CLEARED_MESSAGE);
    expect(result.Data.Items).toEqual([]);
  });

  describe('discounts', () => {
    const halfShipping = discountOf({
      discountId: 3,
      discountType: DiscountType.AssignedToShipping,
      discountPercentage: 50,
      categoryIds: [],
    });

    beforeEach(() => {
      discounts.forShopper.mockResolvedValue({
        calculator: new DiscountCalculator([
          discountOf({ categoryIds: [4] }),
          welcomeCoupon({ minimumSubTotal: 2000 }),
          halfShipping,
        ]),
        coupons: [
          {
            couponCode: 'WELCOME100',
            discount: welcomeCoupon(),
            problem: null,
          },
        ],
      });
    });

    it("prices the cart with the shopper's discounts", async () => {
      const { Data } = await service.getCart(shopper);
      expect(discounts.forShopper).toHaveBeenCalledWith(shopper);
      expect(
        Data.Items.map((item) => [
          item.UnitPrice,
          item.SubTotal,
          item.Discount,
        ]),
      ).toEqual([
        [1450, 2900, 0],
        [108, 324, 36],
      ]);
      expect(Data).toMatchObject({
        SubTotal: 3224,
        SubTotalDiscount: 100,
        AppliedCoupons: [{ CouponCode: 'WELCOME100', IsValid: true }],
      });
    });

    it('applies and removes coupon codes', async () => {
      await expect(
        service.applyCoupon(shopper, { Data: { CouponCode: 'welcome100' } }),
      ).resolves.toMatchObject({ Message: COUPON_APPLIED_MESSAGE });
      expect(discounts.applyCoupon).toHaveBeenCalledWith(shopper, 'welcome100');

      await expect(
        service.removeCoupon(shopper, 'WELCOME100'),
      ).resolves.toMatchObject({ Message: COUPON_REMOVED_MESSAGE });
      expect(discounts.removeCoupon).toHaveBeenCalledWith(guest, 'WELCOME100');
    });
  });

  describe('setting a quantity from a product card', () => {
    const set = (quantity: number) =>
      service.setProductQuantity(guest, 1003, quantity, now);
    const eraserLine = otherLine(1003, [], 2);

    beforeEach(() => {
      products.findPublished.mockResolvedValue(eraser());
    });

    it('sets the quantity and returns it with the badge count', async () => {
      cart.findProductLines
        .mockResolvedValueOnce([])
        .mockResolvedValue([eraserLine]);

      await expect(set(2)).resolves.toMatchObject({
        Data: {
          ProductId: 1003,
          Quantity: 2,
          RedirectToProductDetails: false,
          TotalShoppingCartProducts: 5,
        },
      });
      expect(cart.setProductQuantity).toHaveBeenCalledWith(
        guest,
        CART,
        1003,
        2,
        now,
      );
    });

    it('removes the product at 0, also one that is no longer sold', async () => {
      products.findPublished.mockResolvedValue(null);

      await expect(set(0)).resolves.toMatchObject({
        Data: { Quantity: 0 },
        Message: CART_ITEM_REMOVED_MESSAGE,
      });
      expect(cart.deleteProductLine).toHaveBeenCalledWith(
        guest,
        CART,
        1003,
        now,
      );
    });

    it.each([
      ['required', sneaker()],
      [
        'optional',
        sneaker({
          attributes: sneaker().attributes.map((attribute) => ({
            ...attribute,
            isRequired: false,
          })),
        }),
      ],
    ])(
      'sends a product with %s attributes to its details page',
      async (_kind, product) => {
        products.findPublished.mockResolvedValue(product);

        for (const quantity of [1, 0]) {
          await expect(set(quantity)).resolves.toMatchObject({
            Data: { RedirectToProductDetails: true },
          });
        }
        expect(cart.setProductQuantity).not.toHaveBeenCalled();
        expect(cart.deleteProductLine).not.toHaveBeenCalled();
      },
    );

    it('returns 404 when adding a product that is not sold', async () => {
      products.findPublished.mockResolvedValue(null);

      await expect(set(1)).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      [eraser(), 51, 'You can buy at most 50 of this product'],
      [
        eraser({ orderMinimumQuantity: 3 }),
        1,
        'The minimum quantity for this product is 3',
      ],
      [eraser({ stockQuantity: 4 }), 5, 'Only 4 left in stock'],
      [
        eraser({ disableBuyButton: true }),
        1,
        'Dust-Free Eraser cannot be bought at the moment',
      ],
    ])(
      'refuses what cannot be bought (%#)',
      async (product, quantity, error) => {
        products.findPublished.mockResolvedValue(product);

        await expect(set(quantity)).rejects.toMatchObject({
          response: { errors: [error] },
        });
        expect(cart.setProductQuantity).not.toHaveBeenCalled();
      },
    );

    it('lists each product once, with the quantity of all its lines', async () => {
      cart.findByOwner.mockResolvedValue([
        sneakerLine,
        otherLine(1001, [[1, [12]]], 1),
        eraserLine,
      ]);
      products.findPublishedByIds.mockResolvedValue([sneaker(), eraser()]);

      await expect(service.getProductQuantities(guest)).resolves.toMatchObject({
        Data: {
          Items: [
            { ProductId: 1001, Quantity: 3, RedirectToProductDetails: true },
            { ProductId: 1003, Quantity: 2, RedirectToProductDetails: false },
          ],
          TotalShoppingCartProducts: 5,
        },
      });
    });
  });
});
