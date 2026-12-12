import { notebook, sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import type { Product } from '../catalog/schemas/product.schema.js';
import {
  attributeInfo,
  CART_DISABLED_WARNING,
  STORE_CLOSED_WARNING,
  type CartContext,
  toCartDto,
  toCartItemDto,
} from './cart.mapper.js';
import type { StoredCartLine } from './shopping-cart.repository.js';

const resolver = new ProductVariantResolver();
const open: CartContext = {
  shoppingCartEnabled: true,
  orderMinimumSubtotal: 0,
  freeShippingOverAmount: null,
  freeShippingProductIds: new Set(),
};
/** What a cart with no minimum and no free delivery offer says. */
const noOffers = {
  OrderMinimumSubTotal: 0,
  FormattedOrderMinimumSubTotal: null,
  AmountToOrderMinimum: 0,
  FormattedAmountToOrderMinimum: null,
  FreeShippingOverAmount: null,
  FormattedFreeShippingOverAmount: null,
  AmountToFreeShipping: null,
  FormattedAmountToFreeShipping: null,
  IsFreeShipping: false,
};

/** Three large red sneakers with gift wrap: tk 1,300 overridden + 50. */
const largeRedGiftWrapped: StoredCartLine = {
  id: 101,
  productId: 1001,
  attributes: [
    { attributeId: 1, valueIds: [12] },
    { attributeId: 2, valueIds: [21] },
    { attributeId: 3, valueIds: [31] },
  ],
  attributesKey: '1:12|2:21|3:31',
  quantity: 3,
};
const notebooks: StoredCartLine = {
  id: 102,
  productId: 1002,
  attributes: [{ attributeId: 1, valueIds: [11] }],
  attributesKey: '1:11',
  quantity: 2,
};

const itemOf = (line: StoredCartLine, product: Product | null) =>
  toCartItemDto(
    line,
    product,
    product ? resolver.resolve(product, line.attributes) : null,
  );

describe('attributeInfo', () => {
  it("lists the selected values in the product's display order", () => {
    expect(
      attributeInfo(sneaker(), [
        { attributeId: 3, valueIds: [32, 31] },
        { attributeId: 2, valueIds: [21] },
        { attributeId: 1, valueIds: [12] },
      ]),
    ).toBe('Size: L; Color: Red; Extras: Gift wrap, Spare laces');
  });

  it('leaves out values the product no longer has', () => {
    expect(
      attributeInfo(sneaker(), [
        { attributeId: 1, valueIds: [99] },
        { attributeId: 9, valueIds: [1] },
        { attributeId: 2, valueIds: [22] },
      ]),
    ).toBe('Color: Green');
    expect(attributeInfo(sneaker(), [])).toBe('');
  });
});

describe('toCartItemDto', () => {
  it("prices the line with the variant's price, SKU and picture", () => {
    expect(itemOf(largeRedGiftWrapped, sneaker())).toStrictEqual({
      Id: 101,
      ProductId: 1001,
      ProductName: 'Classic Canvas Sneaker',
      ProductSeName: 'classic-canvas-sneaker',
      Sku: 'SNK-12-21',
      Picture: {
        Id: 2,
        ImageUrl: 'https://cdn.test/red.jpg',
        ThumbImageUrl: 'https://cdn.test/red.jpg',
        FullSizeImageUrl: 'https://cdn.test/red-full.jpg',
        Title: 'red',
        AlternateText: null,
      },
      AttributeInfo: 'Size: L; Color: Red; Extras: Gift wrap',
      Attributes: [
        { AttributeId: 1, ValueIds: [12] },
        { AttributeId: 2, ValueIds: [21] },
        { AttributeId: 3, ValueIds: [31] },
      ],
      UnitPrice: 1350,
      FormattedUnitPrice: 'tk 1,350.00',
      SubTotal: 4050,
      FormattedSubTotal: 'tk 4,050.00',
      Quantity: 3,
      OrderMinimumQuantity: 1,
      OrderMaximumQuantity: 10,
      // 4 large red in stock.
      Warnings: [],
    });
  });

  it('has no picture when the product has none', () => {
    expect(itemOf(notebooks, notebook())).toMatchObject({
      Sku: 'NB-A5',
      Picture: null,
      UnitPrice: 120,
      SubTotal: 240,
    });
  });

  it('keeps a line whose product is no longer sold, unpriced', () => {
    expect(itemOf(notebooks, null)).toStrictEqual({
      Id: 102,
      ProductId: 1002,
      ProductName: null,
      ProductSeName: null,
      Sku: null,
      Picture: null,
      AttributeInfo: '',
      Attributes: [{ AttributeId: 1, ValueIds: [11] }],
      UnitPrice: null,
      FormattedUnitPrice: null,
      SubTotal: null,
      FormattedSubTotal: null,
      Quantity: 2,
      OrderMinimumQuantity: null,
      OrderMaximumQuantity: null,
      Warnings: ['This product is no longer available'],
    });
  });

  it("leaves a line unpriced when the product's options changed", () => {
    const line = {
      ...largeRedGiftWrapped,
      attributes: [{ attributeId: 1, valueIds: [99] }],
    };

    expect(itemOf(line, sneaker())).toMatchObject({
      ProductName: 'Classic Canvas Sneaker',
      Sku: 'SNK',
      // The product's main picture.
      Picture: { Id: 1 },
      AttributeInfo: '',
      UnitPrice: null,
      SubTotal: null,
      Warnings: ['Value 99 is not a Size option'],
    });
  });
});

describe('toCartDto', () => {
  const sneakers = itemOf(largeRedGiftWrapped, sneaker());
  const book = itemOf(notebooks, notebook());

  it('adds up the lines', () => {
    expect(toCartDto([sneakers, book], open)).toStrictEqual({
      Items: [sneakers, book],
      SubTotal: 4290,
      FormattedSubTotal: 'tk 4,290.00',
      ...noOffers,
      TotalBeforeShipping: 4290,
      FormattedTotalBeforeShipping: 'tk 4,290.00',
      TotalShoppingCartProducts: 5,
      Warnings: [],
      SignInRequiredToCheckOut: false,
      IsCheckoutAllowed: true,
    });
  });

  it('blocks checkout while a line has warnings, leaving it out of the subtotal', () => {
    const gone = itemOf(notebooks, null);

    expect(toCartDto([sneakers, gone], open)).toMatchObject({
      SubTotal: 4050,
      TotalShoppingCartProducts: 5,
      Warnings: [],
      IsCheckoutAllowed: false,
    });
  });

  it('warns about a subtotal below the minimum order', () => {
    expect(
      toCartDto([book], { ...open, orderMinimumSubtotal: 500 }),
    ).toMatchObject({
      Warnings: ['Minimum order sub-total amount is tk 500.00'],
      IsCheckoutAllowed: false,
    });
    // Exactly the minimum is enough.
    expect(
      toCartDto([book], { ...open, orderMinimumSubtotal: 240 }),
    ).toMatchObject({ Warnings: [], IsCheckoutAllowed: true });
  });

  it('does not warn about the minimum for an empty cart, which cannot be checked out', () => {
    expect(toCartDto([], { ...open, orderMinimumSubtotal: 500 })).toStrictEqual(
      {
        Items: [],
        SubTotal: 0,
        FormattedSubTotal: 'tk 0.00',
        ...noOffers,
        OrderMinimumSubTotal: 500,
        FormattedOrderMinimumSubTotal: 'tk 500.00',
        AmountToOrderMinimum: 500,
        FormattedAmountToOrderMinimum: 'tk 500.00',
        TotalBeforeShipping: 0,
        FormattedTotalBeforeShipping: 'tk 0.00',
        TotalShoppingCartProducts: 0,
        Warnings: [],
        SignInRequiredToCheckOut: false,
        IsCheckoutAllowed: false,
      },
    );
  });

  it('blocks checkout while the cart is disabled', () => {
    expect(
      toCartDto([book], { ...open, shoppingCartEnabled: false }),
    ).toMatchObject({
      Warnings: [CART_DISABLED_WARNING],
      IsCheckoutAllowed: false,
    });
  });
});

describe('toCartDto: store state', () => {
  const book = itemOf(notebooks, notebook());

  it('blocks checkout while the store is closed', () => {
    expect(toCartDto([book], { ...open, storeClosed: true })).toMatchObject({
      Warnings: [STORE_CLOSED_WARNING],
      IsCheckoutAllowed: false,
    });
  });

  it('tells a guest to sign in without blocking the cart itself', () => {
    expect(toCartDto([book], { ...open, signInRequired: true })).toMatchObject({
      SignInRequiredToCheckOut: true,
      Warnings: [],
      IsCheckoutAllowed: true,
    });
    expect(toCartDto([book], open).SignInRequiredToCheckOut).toBe(false);
  });
});

describe('toCartDto: minimum order and free delivery', () => {
  /** Two notebooks: tk 240. */
  const book = itemOf(notebooks, notebook());

  it('says what is still needed below both amounts', () => {
    expect(
      toCartDto([book], {
        ...open,
        orderMinimumSubtotal: 500,
        freeShippingOverAmount: 1000,
      }),
    ).toMatchObject({
      OrderMinimumSubTotal: 500,
      AmountToOrderMinimum: 260,
      FormattedAmountToOrderMinimum: 'tk 260.00',
      FreeShippingOverAmount: 1000,
      AmountToFreeShipping: 760,
      FormattedAmountToFreeShipping: 'tk 760.00',
      IsFreeShipping: false,
    });
  });

  it.each([240, 200])('needs nothing more at or above %i', (amount) => {
    expect(
      toCartDto([book], {
        ...open,
        orderMinimumSubtotal: amount,
        freeShippingOverAmount: amount,
      }),
    ).toMatchObject({
      AmountToOrderMinimum: 0,
      FormattedAmountToOrderMinimum: null,
      AmountToFreeShipping: 0,
      FormattedAmountToFreeShipping: null,
      IsFreeShipping: true,
    });
  });

  it('is free when every product ships free, whatever the offer', () => {
    expect(
      toCartDto([book], {
        ...open,
        freeShippingProductIds: new Set([notebooks.productId]),
      }),
    ).toMatchObject({
      FreeShippingOverAmount: null,
      AmountToFreeShipping: 0,
      IsFreeShipping: true,
    });
  });

  it('promises an empty cart nothing', () => {
    expect(
      toCartDto([], { ...open, freeShippingOverAmount: 1000 }),
    ).toMatchObject({ AmountToFreeShipping: 1000, IsFreeShipping: false });
  });
});
