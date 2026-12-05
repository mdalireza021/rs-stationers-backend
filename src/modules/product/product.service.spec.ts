import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  bata,
  notebook,
  sneaker,
} from '../../../test/fixtures/catalog.fixtures.js';
import { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { discountOf } from '../../../test/fixtures/discount.fixtures.js';
import { DiscountCalculator } from '../discount/discount-engine.js';
import { DiscountType } from '../discount/discount-type.js';
import { DiscountService } from '../discount/discount.service.js';
import { STOREFRONT_SETTINGS } from '../settings/setting-groups.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CartOwner, Shopper } from '../shopping-cart/cart-owner.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import { ProductService } from './product.service.js';

const guestOwner: CartOwner = {
  key: 'guest:device-1',
  customerId: null,
  deviceId: 'device-1',
};
const guest: Shopper = { owner: guestOwner, roles: [] };

const picture = (id: number, name: string) => ({
  Id: id,
  ImageUrl: `https://cdn.test/${name}.jpg`,
  ThumbImageUrl: `https://cdn.test/${name}.jpg`,
  FullSizeImageUrl: `https://cdn.test/${name}-full.jpg`,
  Title: name,
  AlternateText: null,
});
const value = (
  id: number,
  name: string,
  change: Record<string, unknown> = {},
) => ({
  Id: id,
  Name: name,
  ColorRgb: null,
  PriceAdjustment: 0,
  FormattedPriceAdjustment: null,
  IsPreSelected: false,
  PictureId: null,
  ...change,
});

describe('ProductService', () => {
  let service: ProductService;
  const products = { findPublished: vi.fn() };
  const manufacturers = { findPublishedByIds: vi.fn() };
  const cart = { countProducts: vi.fn(), hasProduct: vi.fn() };
  const config = { get: vi.fn() };
  const discounts = { forShopper: vi.fn() };
  const settings = { getStorefrontSettings: vi.fn() };
  const discountedBy = (...list: Parameters<typeof discountOf>[0][]) =>
    discounts.forShopper.mockResolvedValue({
      calculator: new DiscountCalculator(list.map((d) => discountOf(d))),
      coupons: [],
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    products.findPublished.mockResolvedValue(sneaker());
    manufacturers.findPublishedByIds.mockResolvedValue([bata]);
    cart.countProducts.mockResolvedValue(3);
    cart.hasProduct.mockResolvedValue(true);
    config.get.mockReturnValue('https://rs.test');
    settings.getStorefrontSettings.mockResolvedValue({
      ...STOREFRONT_SETTINGS.defaults,
    });
    discountedBy();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProductService,
        ProductVariantResolver,
        { provide: ProductRepository, useValue: products },
        { provide: ManufacturerRepository, useValue: manufacturers },
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: ConfigService, useValue: config },
        { provide: DiscountService, useValue: discounts },
        { provide: SettingsService, useValue: settings },
      ],
    }).compile();

    service = moduleRef.get(ProductService);
  });

  describe('getDetails', () => {
    it('returns the whole product page, priced for the pre-selected values', async () => {
      await expect(service.getDetails(1001, guest)).resolves.toEqual({
        Data: {
          Id: 1001,
          Name: 'Classic Canvas Sneaker',
          SeName: 'classic-canvas-sneaker',
          ShareUrl: 'https://rs.test/classic-canvas-sneaker',
          ShortDescription: 'Lightweight everyday sneaker',
          FullDescription: '<p>Canvas upper.</p>',
          PictureModels: [
            picture(1, 'white'),
            picture(2, 'red'),
            picture(3, 'green'),
          ],
          ProductId: 1001,
          Sku: 'SNK-11-23',
          Price: 1450,
          FormattedPrice: 'tk 1,450.00',
          OldPrice: 1800,
          FormattedOldPrice: 'tk 1,800.00',
          Discount: 19,
          DiscountValue: 350,
          FormattedDiscountValue: 'tk 350.00',
          InStock: true,
          StockQuantity: 7,
          StockAvailability: '7 in stock',
          DefaultPictureModel: picture(1, 'white'),
          IsSelectionComplete: true,
          MissingAttributeIds: [],
          IsFreeShipping: true,
          DeliveryDate: '2-3 days',
          ReturnPolicy: '7-day easy return',
          Manufacturers: [
            { Id: 5, Name: 'Bata', SeName: 'bata', PictureUrl: null },
          ],
          Specifications: [
            { Name: 'Material', Value: 'Canvas' },
            { Name: 'Sole', Value: 'Rubber' },
          ],
          ProductTags: [
            { Name: 'casual', SeName: 'casual' },
            { Name: 'Back to School', SeName: 'back-to-school' },
          ],
          Attributes: [
            {
              Id: 1,
              Name: 'Size',
              ControlType: 'RadioList',
              IsRequired: true,
              Values: [
                value(11, 'M', { IsPreSelected: true }),
                value(12, 'L'),
                value(13, 'XL', {
                  PriceAdjustment: 100,
                  FormattedPriceAdjustment: '+tk 100.00',
                }),
              ],
            },
            {
              Id: 2,
              Name: 'Color',
              ControlType: 'ColorSquares',
              IsRequired: true,
              Values: [
                value(21, 'Red', { ColorRgb: '#ff0000', PictureId: 2 }),
                value(22, 'Green', { ColorRgb: '#00ff00', PictureId: 3 }),
                value(23, 'White', {
                  ColorRgb: '#ffffff',
                  PictureId: 1,
                  IsPreSelected: true,
                }),
              ],
            },
            {
              Id: 3,
              Name: 'Extras',
              ControlType: 'Checkboxes',
              IsRequired: false,
              Values: [
                value(31, 'Gift wrap', {
                  PriceAdjustment: 50,
                  FormattedPriceAdjustment: '+tk 50.00',
                }),
                value(32, 'Spare laces', {
                  PriceAdjustment: 30,
                  FormattedPriceAdjustment: '+tk 30.00',
                }),
              ],
            },
          ],
          OrderMinimumQuantity: 1,
          OrderMaximumQuantity: 10,
          IsInWishlist: true,
          WishlistEnabled: true,
          ShoppingCartEnabled: true,
          DisableBuyButton: false,
          TotalShoppingCartProducts: 3,
          CustomProperties: {},
        },
        Message: '',
        ErrorList: [''],
      });

      expect(products.findPublished).toHaveBeenCalledWith(1001);
      expect(manufacturers.findPublishedByIds).toHaveBeenCalledWith([5]);
      expect(cart.countProducts).toHaveBeenCalledWith(
        guestOwner,
        'ShoppingCart',
      );
      expect(cart.hasProduct).toHaveBeenCalledWith(
        guestOwner,
        'Wishlist',
        1001,
      );
      expect(discounts.forShopper).toHaveBeenCalledWith(guest);
      expect(config.get).toHaveBeenCalledWith('store.websiteUrl', {
        infer: true,
      });
    });

    it('has no share link without a website URL, and shows a disabled buy button', async () => {
      config.get.mockReturnValue(null);
      products.findPublished.mockResolvedValue(
        notebook({ disableBuyButton: true }),
      );
      manufacturers.findPublishedByIds.mockResolvedValue([]);

      const { Data } = await service.getDetails(1002, guest);

      expect(Data).toMatchObject({
        ShareUrl: null,
        PictureModels: [],
        DefaultPictureModel: null,
        Manufacturers: [],
        Price: 120,
        OldPrice: null,
        Discount: 0,
        Sku: 'NB-A5',
        StockAvailability: '250 in stock',
        DisableBuyButton: true,
      });
    });

    it('follows the storefront settings for the cart, wishlist and return policy', async () => {
      settings.getStorefrontSettings.mockResolvedValue({
        ...STOREFRONT_SETTINGS.defaults,
        shoppingCartEnabled: false,
        wishlistEnabled: false,
        returnPolicy: null,
      });

      const { Data } = await service.getDetails(1001, guest);

      expect(Data).toMatchObject({
        ShoppingCartEnabled: false,
        DisableBuyButton: true,
        WishlistEnabled: false,
        IsInWishlist: false,
        ReturnPolicy: null,
      });
    });

    it("takes the shopper's product discount off the price", async () => {
      products.findPublished.mockResolvedValue(notebook());
      discountedBy({ categoryIds: [4] });

      const { Data } = await service.getDetails(1002, guest);

      expect(Data).toMatchObject({
        Price: 108,
        FormattedPrice: 'tk 108.00',
        OldPrice: 120,
        Discount: 10,
        DiscountValue: 12,
        FormattedDiscountValue: 'tk 12.00',
      });
    });

    it('asks to choose options when nothing is pre-selected', async () => {
      const product = sneaker();
      for (const attribute of product.attributes) {
        for (const option of attribute.values) option.isPreSelected = false;
      }
      products.findPublished.mockResolvedValue(product);

      const { Data } = await service.getDetails(1001, guest);

      expect(Data).toMatchObject({
        IsSelectionComplete: false,
        MissingAttributeIds: [1, 2],
        StockAvailability: 'Choose all required options',
        InStock: true,
      });
    });

    it('starts with nothing selected, instead of failing, when the stored pre-selection is inconsistent', async () => {
      const product = sneaker();
      // A second Size attribute with the same id: bad data written by hand.
      product.attributes.push({ ...product.attributes[1], displayOrder: 9 });
      products.findPublished.mockResolvedValue(product);

      const { Data } = await service.getDetails(1001, guest);

      expect(Data).toMatchObject({
        IsSelectionComplete: false,
        MissingAttributeIds: [1, 2],
      });
    });

    it('shows the main picture when a value points at a missing picture', async () => {
      const product = sneaker();
      product.attributes[0].values[2].pictureId = 99; // pre-selected white
      products.findPublished.mockResolvedValue(product);

      const { Data } = await service.getDetails(1001, guest);

      expect(Data?.DefaultPictureModel).toEqual(picture(1, 'white'));
    });

    it('returns 404 for a missing or unpublished product', async () => {
      products.findPublished.mockResolvedValue(null);

      const result = service.getDetails(404, guest);
      await expect(result).rejects.toBeInstanceOf(NotFoundException);
      await expect(result).rejects.toMatchObject({
        message: 'Product not found',
      });
    });
  });

  describe('changeAttributes', () => {
    const change = (
      Attributes: { AttributeId: number; ValueIds: number[] }[] | null,
    ) => service.changeAttributes(1001, { Data: { Attributes } }, guest);

    it('returns the price block for the selection', async () => {
      await expect(
        change([
          { AttributeId: 1, ValueIds: [13] },
          { AttributeId: 2, ValueIds: [21] },
        ]),
      ).resolves.toEqual({
        Data: {
          ProductId: 1001,
          Sku: 'SNK-13-21',
          Price: 1550,
          FormattedPrice: 'tk 1,550.00',
          OldPrice: 1900,
          FormattedOldPrice: 'tk 1,900.00',
          Discount: 18,
          DiscountValue: 350,
          FormattedDiscountValue: 'tk 350.00',
          InStock: true,
          StockQuantity: 8,
          StockAvailability: '8 in stock',
          DefaultPictureModel: picture(2, 'red'),
          IsSelectionComplete: true,
          MissingAttributeIds: [],
          CustomProperties: {},
        },
        Message: '',
        ErrorList: [''],
      });
    });

    it("prices the selection with the shopper's discount", async () => {
      discountedBy({
        discountType: DiscountType.AssignedToManufacturers,
        usePercentage: false,
        discountAmount: 100,
        categoryIds: [],
        manufacturerIds: [5],
      });

      const { Data } = await change([
        { AttributeId: 1, ValueIds: [13] },
        { AttributeId: 2, ValueIds: [21] },
      ]);
      // The old price stays the higher one, so the saving counts both.
      expect(Data).toMatchObject({
        Price: 1450,
        OldPrice: 1900,
        Discount: 23,
        DiscountValue: 450,
      });
      expect(discounts.forShopper).toHaveBeenCalledWith(guest);
    });

    it('describes sold-out and unavailable selections', async () => {
      const soldOut = await change([
        { AttributeId: 1, ValueIds: [13] },
        { AttributeId: 2, ValueIds: [22] },
      ]);
      expect(soldOut.Data).toMatchObject({
        InStock: false,
        StockAvailability: 'Out of stock',
      });

      const unavailable = await change([
        { AttributeId: 1, ValueIds: [13] },
        { AttributeId: 2, ValueIds: [23] },
      ]);
      expect(unavailable.Data).toMatchObject({
        InStock: false,
        StockAvailability: 'This combination of options is not available',
      });
    });

    it('accepts a partial or empty selection', async () => {
      const { Data } = await change(null);

      expect(Data).toMatchObject({
        IsSelectionComplete: false,
        MissingAttributeIds: [1, 2],
        StockAvailability: 'Choose all required options',
      });
    });

    it('returns 400 listing every invalid attribute or value', async () => {
      const result = change([
        { AttributeId: 9, ValueIds: [1] },
        { AttributeId: 1, ValueIds: [11, 12] },
      ]);

      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: {
          message: 'Invalid product attributes',
          errors: [
            'Attribute 9 does not belong to this product',
            'Choose only one Size',
          ],
        },
      });
    });

    it('returns 404 for a missing product', async () => {
      products.findPublished.mockResolvedValue(null);

      await expect(change([])).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
