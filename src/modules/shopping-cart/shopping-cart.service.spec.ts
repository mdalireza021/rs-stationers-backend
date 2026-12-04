import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import type { CartOwner } from './cart-owner.js';
import type { AddToCartFormDto } from './dto/add-to-cart.dto.js';
import {
  CartLineLimitError,
  ShoppingCartRepository,
} from './shopping-cart.repository.js';
import { ShoppingCartService } from './shopping-cart.service.js';

const guest: CartOwner = {
  key: 'guest:device-1',
  customerId: null,
  deviceId: 'device-1',
};
const now = new Date('2026-12-04T12:00:00Z');
const mediumRed = [
  { AttributeId: 1, ValueIds: [11] },
  { AttributeId: 2, ValueIds: [21] },
];

describe('ShoppingCartService', () => {
  let service: ShoppingCartService;
  const products = { findPublished: vi.fn() };
  const cart = {
    findLineQuantity: vi.fn(),
    addQuantity: vi.fn(),
    countProducts: vi.fn(),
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
    cart.findLineQuantity.mockResolvedValue(0);
    cart.addQuantity.mockImplementation(
      (_owner: CartOwner, _line: unknown, quantity: number) =>
        Promise.resolve(quantity),
    );
    cart.countProducts.mockResolvedValue(5);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ShoppingCartService,
        ProductVariantResolver,
        { provide: ProductRepository, useValue: products },
        { provide: ShoppingCartRepository, useValue: cart },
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
    expect(cart.findLineQuantity).toHaveBeenCalledWith(guest, line);
    expect(cart.addQuantity).toHaveBeenCalledWith(guest, line, 2, 10, now);
    expect(cart.countProducts).toHaveBeenCalledWith(guest);
  });

  it('adds a product without combinations, with null attributes meaning none selected', async () => {
    const product = notebook();
    product.attributes[0].isRequired = false;
    products.findPublished.mockResolvedValue(product);

    await add({ ProductId: 1002, Attributes: null });

    expect(cart.addQuantity).toHaveBeenCalledWith(
      guest,
      { productId: 1002, attributes: [], attributesKey: '' },
      2,
      100,
      now,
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

  it('applies the minimum quantity to the line, counting what is in the cart', async () => {
    products.findPublished.mockResolvedValue(notebook());
    const pages = [{ AttributeId: 1, ValueIds: [11] }];

    await expectCannotAdd(
      add({ ProductId: 1002, Quantity: 1, Attributes: pages }),
      ['The minimum quantity for this product is 2'],
    );

    cart.findLineQuantity.mockResolvedValue(1);
    await add({ ProductId: 1002, Quantity: 1, Attributes: pages });
    expect(cart.addQuantity).toHaveBeenCalledOnce();
  });

  it('applies the maximum quantity to the line, counting what is in the cart', async () => {
    cart.findLineQuantity.mockResolvedValue(9);

    await expectCannotAdd(add(), [
      'You can buy at most 10 of this product (9 already in your cart)',
    ]);
  });

  it('refuses more than the variant has in stock, counting what is in the cart', async () => {
    cart.findLineQuantity.mockResolvedValue(4);

    await expectCannotAdd(add(), [
      'Only 5 left in stock (4 already in your cart)',
    ]);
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
});
