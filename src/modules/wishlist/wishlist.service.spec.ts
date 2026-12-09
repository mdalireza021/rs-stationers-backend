import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Transaction } from '../../database/transaction-runner.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import {
  eraser,
  notebook,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { discountOf } from '../../../test/fixtures/discount.fixtures.js';
import { DiscountCalculator } from '../discount/discount-engine.js';
import { DiscountType } from '../discount/discount-type.js';
import { DiscountService } from '../discount/discount.service.js';
import { STOREFRONT_SETTINGS } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CartOwner, Shopper } from '../shopping-cart/cart-owner.js';
import type { AddToCartFormDto } from '../shopping-cart/dto/add-to-cart.dto.js';
import {
  CartLineLimitError,
  ShoppingCartRepository,
  type StoredCartLine,
} from '../shopping-cart/shopping-cart.repository.js';
import { ShoppingCartService } from '../shopping-cart/shopping-cart.service.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import {
  CART_ITEM_MOVED_TO_WISHLIST_MESSAGE,
  PRODUCT_ADDED_TO_WISHLIST_MESSAGE,
  WISHLIST_ITEM_MOVED_MESSAGE,
  WISHLIST_ITEM_REMOVED_MESSAGE,
  WishlistService,
} from './wishlist.service.js';

const CART = ShoppingCartType.ShoppingCart;
const WISHLIST = ShoppingCartType.Wishlist;
const guest: CartOwner = {
  key: 'guest:device-1',
  customerId: null,
  deviceId: 'device-1',
};
const shopper: Shopper = { owner: guest, roles: [] };
const now = new Date('2026-12-04T12:00:00Z');

/** Sneaker, XL green: sold, but out of stock. */
const xlGreen: StoredCartLine = {
  id: 201,
  productId: 1001,
  attributes: [
    { attributeId: 1, valueIds: [13] },
    { attributeId: 2, valueIds: [22] },
  ],
  attributesKey: '1:13|2:22',
  quantity: 1,
};
const goneLine: StoredCartLine = {
  id: 202,
  productId: 404,
  attributes: [],
  attributesKey: '',
  quantity: 2,
};

describe('WishlistService', () => {
  let service: WishlistService;
  const products = { findPublished: vi.fn(), findPublishedByIds: vi.fn() };
  const lists = {
    findLineQuantity: vi.fn(),
    addQuantity: vi.fn(),
    countProducts: vi.fn(),
    findByOwner: vi.fn(),
    findLine: vi.fn(),
    deleteLine: vi.fn(),
    takeLine: vi.fn(),
  };
  const shoppingCart = {
    addProduct: vi.fn(),
    getCart: vi.fn(),
    assertCartEnabled: vi.fn().mockResolvedValue(undefined),
  };
  const session = { id: 'session-1' } as unknown as Transaction;
  const transactions = {
    run: vi.fn((work: (session: Transaction) => Promise<unknown>) =>
      work(session),
    ),
  };
  const discounts = { forShopper: vi.fn() };
  const settings = { getStorefrontSettings: vi.fn() };

  const add = (form: Partial<AddToCartFormDto>) =>
    service.addToWishlist(
      guest,
      { Data: { ProductId: 1001, Quantity: 1, Attributes: null, ...form } },
      now,
    );
  const expectRefused = async (result: Promise<unknown>, errors: string[]) => {
    await expect(result).rejects.toBeInstanceOf(BadRequestException);
    await expect(result).rejects.toMatchObject({
      response: {
        message: 'The product could not be added to the wishlist',
        errors,
      },
    });
    expect(lists.addQuantity).not.toHaveBeenCalled();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    products.findPublished.mockResolvedValue(sneaker());
    products.findPublishedByIds.mockResolvedValue([sneaker()]);
    lists.findLineQuantity.mockResolvedValue(0);
    lists.addQuantity.mockImplementation(
      (_owner: unknown, _type: unknown, _line: unknown, quantity: number) =>
        Promise.resolve(quantity),
    );
    lists.countProducts.mockResolvedValue(4);
    lists.findByOwner.mockResolvedValue([xlGreen, goneLine]);
    lists.deleteLine.mockResolvedValue(true);
    discounts.forShopper.mockResolvedValue({
      calculator: DiscountCalculator.NONE,
      coupons: [],
    });
    settings.getStorefrontSettings.mockResolvedValue({
      ...STOREFRONT_SETTINGS.defaults,
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        WishlistService,
        ProductVariantResolver,
        { provide: ProductRepository, useValue: products },
        { provide: ShoppingCartRepository, useValue: lists },
        { provide: ShoppingCartService, useValue: shoppingCart },
        { provide: DiscountService, useValue: discounts },
        { provide: TransactionRunner, useValue: transactions },
        { provide: SettingsService, useValue: settings },
      ],
    }).compile();
    service = moduleRef.get(WishlistService);
  });

  describe('addToWishlist', () => {
    it('refuses while the wishlist is off', async () => {
      settings.getStorefrontSettings.mockResolvedValue({
        ...STOREFRONT_SETTINGS.defaults,
        wishlistEnabled: false,
      });

      await expectRefused(add({}), ['The wishlist is disabled']);
      expect(products.findPublished).not.toHaveBeenCalled();
    });

    it('keeps a variant that is out of stock', async () => {
      const result = await add({
        Attributes: [
          { AttributeId: 2, ValueIds: [22] },
          { AttributeId: 1, ValueIds: [13] },
        ],
      });

      expect(result).toStrictEqual({
        Data: { ProductId: 1001, Quantity: 1, TotalWishlistProducts: 4 },
        Message: PRODUCT_ADDED_TO_WISHLIST_MESSAGE,
        ErrorList: [''],
      });
      expect(lists.addQuantity).toHaveBeenCalledWith(
        guest,
        WISHLIST,
        expect.objectContaining({
          productId: 1001,
          attributesKey: '1:13|2:22',
        }),
        1,
        10,
        now,
        // No session: outside a transaction.
        undefined,
      );
      expect(lists.countProducts).toHaveBeenCalledWith(guest, WISHLIST);
    });

    it('refuses an incomplete selection or a variant that is not sold', async () => {
      await expectRefused(add({ Attributes: [] }), [
        'Please select Size',
        'Please select Color',
      ]);
      await expectRefused(
        add({
          Attributes: [
            { AttributeId: 1, ValueIds: [13] },
            { AttributeId: 2, ValueIds: [23] },
          ],
        }),
        ['This combination of options is not available'],
      );
    });

    it("keeps the line within the product's minimum and maximum", async () => {
      products.findPublished.mockResolvedValue(notebook());
      const pages = [{ AttributeId: 1, ValueIds: [11] }];

      await expectRefused(add({ ProductId: 1002, Attributes: pages }), [
        'The minimum quantity for this product is 2',
      ]);

      lists.findLineQuantity.mockResolvedValue(95);
      await expectRefused(
        add({ ProductId: 1002, Quantity: 10, Attributes: pages }),
        [
          'You can buy at most 100 of this product (95 already in your wishlist)',
        ],
      );
    });

    it('turns a concurrent add past the maximum into a 400', async () => {
      products.findPublished.mockResolvedValue(eraser());
      lists.addQuantity.mockRejectedValue(new CartLineLimitError(50));

      await expect(add({ ProductId: 1003 })).rejects.toMatchObject({
        status: 400,
        response: { errors: ['You can buy at most 50 of this product'] },
      });
    });

    it('returns 404 for a missing or unpublished product', async () => {
      products.findPublished.mockResolvedValue(null);

      await expect(add({ ProductId: 9 })).rejects.toMatchObject({
        status: 404,
        response: {
          message: 'Product not found',
          errors: ['There is no product with id 9'],
        },
      });
    });
  });

  it("prices the wishlist with the shopper's discounts", async () => {
    discounts.forShopper.mockResolvedValue({
      calculator: new DiscountCalculator([
        discountOf({
          discountType: DiscountType.AssignedToSkus,
          categoryIds: [],
          productIds: [1001],
        }),
      ]),
      coupons: [],
    });

    const { Data } = await service.getWishlist(shopper);
    expect(discounts.forShopper).toHaveBeenCalledWith(shopper);
    expect(Data.Items[0]).toMatchObject({
      UnitPrice: 1395,
      SubTotal: 1395,
      Discount: 155,
      FormattedDiscount: 'tk 155.00',
    });
  });

  it("lists the wishlist at today's prices, with stock and warnings per line", async () => {
    const result = await service.getWishlist(shopper);

    expect(lists.findByOwner).toHaveBeenCalledWith(guest, WISHLIST);
    expect(lists.countProducts).toHaveBeenCalledWith(guest, CART);
    expect(products.findPublishedByIds).toHaveBeenCalledWith([1001, 404]);
    expect(result).toMatchObject({
      Data: {
        Items: [
          {
            Id: xlGreen.id,
            ProductName: 'Classic Canvas Sneaker',
            AttributeInfo: 'Size: XL; Color: Green',
            UnitPrice: 1550,
            Quantity: 1,
            InStock: false,
            Warnings: [],
          },
          {
            Id: goneLine.id,
            ProductName: null,
            UnitPrice: null,
            InStock: false,
            Warnings: ['This product is no longer available'],
          },
        ],
        TotalWishlistProducts: 3,
        TotalShoppingCartProducts: 4,
      },
      Message: '',
    });
  });

  describe('removeItem', () => {
    it('removes the line and returns the wishlist', async () => {
      const result = await service.removeItem(shopper, goneLine.id, now);

      expect(lists.deleteLine).toHaveBeenCalledWith(
        guest,
        WISHLIST,
        goneLine.id,
        now,
      );
      expect(result.Message).toBe(WISHLIST_ITEM_REMOVED_MESSAGE);
    });

    it('returns 404 for a line not in the wishlist', async () => {
      lists.deleteLine.mockResolvedValue(false);

      await expect(
        service.removeItem(shopper, goneLine.id),
      ).rejects.toMatchObject({
        status: 404,
        response: {
          message: 'Wishlist item not found',
          errors: [`There is no item ${goneLine.id} in your wishlist`],
        },
      });
    });
  });

  describe('moveToCart', () => {
    it('adds the line to the cart with the cart checks, then takes it from the wishlist, in one transaction', async () => {
      lists.findLine.mockResolvedValue(xlGreen);
      lists.takeLine.mockResolvedValue(xlGreen);
      shoppingCart.addProduct.mockResolvedValue({});

      const result = await service.moveToCart(shopper, xlGreen.id, now);

      expect(transactions.run).toHaveBeenCalledOnce();
      expect(lists.findLine).toHaveBeenCalledWith(
        guest,
        WISHLIST,
        xlGreen.id,
        session,
      );
      expect(shoppingCart.addProduct).toHaveBeenCalledWith(
        guest,
        expect.objectContaining({ productId: 1001 }),
        1,
        xlGreen.attributes,
        now,
        session,
      );
      expect(lists.takeLine).toHaveBeenCalledWith(
        guest,
        WISHLIST,
        xlGreen.id,
        session,
      );
      expect(result.Message).toBe(WISHLIST_ITEM_MOVED_MESSAGE);
    });

    it('answers 404, undoing the add, when a concurrent request took the line first', async () => {
      lists.findLine.mockResolvedValue(xlGreen);
      lists.takeLine.mockResolvedValue(null);
      shoppingCart.addProduct.mockResolvedValue({});

      await expect(
        service.moveToCart(shopper, xlGreen.id),
      ).rejects.toMatchObject({
        status: 404,
        response: {
          errors: [`There is no item ${xlGreen.id} in your wishlist`],
        },
      });
    });

    it('keeps the line when the cart refuses it', async () => {
      lists.findLine.mockResolvedValue(xlGreen);
      const refusal = new BadRequestException({
        message: 'The product could not be added to the cart',
        errors: ['This product is out of stock'],
      });
      shoppingCart.addProduct.mockRejectedValue(refusal);

      await expect(service.moveToCart(shopper, xlGreen.id)).rejects.toBe(
        refusal,
      );
      expect(lists.takeLine).not.toHaveBeenCalled();
    });

    it('refuses a line whose product is no longer sold', async () => {
      lists.findLine.mockResolvedValue(goneLine);
      products.findPublished.mockResolvedValue(null);

      await expect(
        service.moveToCart(shopper, goneLine.id),
      ).rejects.toMatchObject({
        status: 400,
        response: {
          message: 'The product could not be added to the cart',
          errors: ['This product is no longer available'],
        },
      });
      expect(shoppingCart.addProduct).not.toHaveBeenCalled();
      expect(lists.takeLine).not.toHaveBeenCalled();
    });

    it('returns 404 for a line not in the wishlist', async () => {
      lists.findLine.mockResolvedValue(null);

      await expect(
        service.moveToCart(shopper, xlGreen.id),
      ).rejects.toMatchObject({
        status: 404,
      });
    });
  });

  describe('moveFromCart', () => {
    const emptyCart = { Data: { Items: [] }, Message: '', ErrorList: [''] };

    beforeEach(() => {
      lists.findLine.mockResolvedValue(xlGreen);
      lists.takeLine.mockResolvedValue(xlGreen);
      shoppingCart.getCart.mockResolvedValue(emptyCart);
    });

    it('adds the line to the wishlist, then takes it from the cart, in one transaction', async () => {
      const result = await service.moveFromCart(shopper, xlGreen.id, now);

      expect(transactions.run).toHaveBeenCalledOnce();
      // Out of stock, which the wishlist keeps.
      expect(lists.addQuantity).toHaveBeenCalledWith(
        guest,
        WISHLIST,
        expect.objectContaining({ productId: 1001 }),
        1,
        sneaker().orderMaximumQuantity,
        now,
        session,
      );
      expect(lists.takeLine).toHaveBeenCalledWith(
        guest,
        CART,
        xlGreen.id,
        session,
      );
      expect(result).toEqual({
        ...emptyCart,
        Message: CART_ITEM_MOVED_TO_WISHLIST_MESSAGE,
      });
    });

    it('keeps the line while the wishlist is off', async () => {
      settings.getStorefrontSettings.mockResolvedValue({
        ...STOREFRONT_SETTINGS.defaults,
        wishlistEnabled: false,
      });

      await expectRefused(service.moveFromCart(shopper, xlGreen.id), [
        'The wishlist is disabled',
      ]);
      expect(lists.takeLine).not.toHaveBeenCalled();
    });

    it('keeps the line when the wishlist would hold more than the maximum', async () => {
      const maximum = sneaker().orderMaximumQuantity;
      lists.findLineQuantity.mockResolvedValue(maximum);

      await expectRefused(service.moveFromCart(shopper, xlGreen.id), [
        `You can buy at most ${maximum} of this product (${maximum} already in your wishlist)`,
      ]);
      expect(lists.takeLine).not.toHaveBeenCalled();
    });

    it('keeps a line whose product is no longer sold', async () => {
      products.findPublished.mockResolvedValue(null);

      await expectRefused(service.moveFromCart(shopper, xlGreen.id), [
        'This product is no longer available',
      ]);
      expect(lists.takeLine).not.toHaveBeenCalled();
    });

    it.each([
      ['is not in the cart', () => lists.findLine.mockResolvedValue(null)],
      ['was taken first', () => lists.takeLine.mockResolvedValue(null)],
    ])('answers 404 when the line %s', async (_case, arrange) => {
      arrange();

      await expect(
        service.moveFromCart(shopper, xlGreen.id),
      ).rejects.toMatchObject({
        status: 404,
        response: { errors: [`There is no item ${xlGreen.id} in your cart`] },
      });
    });
  });
});
