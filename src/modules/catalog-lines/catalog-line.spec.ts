import { variantOrderItem } from '../order/variant-order-item.js';
import { lineKey, planItems, repeatedLines } from '../order/order-edit.js';
import {
  type CatalogLine,
  catalogLineProblems,
  linePrice,
} from './catalog-line.js';

const at = new Date('2026-12-10T00:00:00Z');

const level = (
  onHandQty: number,
  more: Partial<NonNullable<CatalogLine['level']>> = {},
): NonNullable<CatalogLine['level']> => ({
  onHandQty,
  reservedQty: 0,
  safetyStockQty: 0,
  lowStockThreshold: null,
  allowBackorder: false,
  backorderLimit: null,
  ...more,
});

const variant = (more: Partial<CatalogLine> = {}): CatalogLine => ({
  variantRowId: 'row',
  variantId: 7,
  sku: 'TEE-RED',
  productId: 3,
  productName: 'Soft Tee',
  productSlug: 'soft-tee',
  title: 'Red',
  attributes: [{ name: 'Colour', value: 'Red' }],
  onSale: true,
  isFreeShipping: false,
  picture: null,
  price: {
    regularPrice: '300.00',
    salePrice: '250.00',
    saleStartAt: null,
    saleEndAt: new Date('2026-12-11T00:00:00Z'),
  },
  level: level(5),
  minQuantity: 1,
  maxQuantity: 10,
  ...more,
});

describe('catalog lines', () => {
  it('prices at the sale price only while the sale runs', () => {
    expect(linePrice(variant(), at)).toEqual({
      unitPrice: 250,
      regularPrice: 300,
    });
    expect(
      linePrice(variant(), new Date('2026-12-11T00:00:00Z'))?.unitPrice,
    ).toBe(300);
    expect(linePrice(variant({ price: null }), at)).toBeNull();
  });

  it('refuses a variant that is gone or not on sale', () => {
    const gone = ['This product is no longer available'];
    expect(catalogLineProblems(undefined, 1)).toEqual(gone);
    expect(catalogLineProblems(variant({ onSale: false }), 1)).toEqual(gone);
  });

  it('checks the limits and stock with what the cart already holds', () => {
    expect(catalogLineProblems(variant(), 5)).toEqual([]);
    expect(catalogLineProblems(variant(), 2, 4)).toEqual([
      'Only 5 left in stock (4 already in your cart)',
    ]);
    expect(catalogLineProblems(variant({ minQuantity: 2 }), 1)).toEqual([
      'The minimum quantity for this product is 2',
    ]);
    expect(
      catalogLineProblems(variant({ maxQuantity: 2, level: null }), 3),
    ).toEqual([
      'You can buy at most 2 of this product',
      'This product is out of stock',
    ]);
  });

  it('counts the backorder allowance', () => {
    const backorder = variant({
      level: level(1, { allowBackorder: true, backorderLimit: 2 }),
    });
    expect(catalogLineProblems(backorder, 3)).toEqual([]);
    expect(catalogLineProblems(backorder, 4)).toEqual(['Only 3 left in stock']);
  });

  it('copies what was bought into the order line', () => {
    const line = variant();
    const item = variantOrderItem(line, 2, at)!;
    line.attributes[0].value = 'Blue';

    expect(item).toMatchObject({
      productId: 0,
      variantId: 7,
      catalogProductId: 3,
      productName: 'Soft Tee',
      variantTitle: 'Red',
      sku: 'TEE-RED',
      selectedAttributes: [{ name: 'Colour', value: 'Red' }],
      unitPrice: 250,
      regularPrice: 300,
      quantity: 2,
      discount: 0,
      subTotal: 500,
    });
  });

  it('tells variant lines apart when an order is edited', () => {
    const item = variantOrderItem(variant(), 2, at)!;
    expect(lineKey(0, [], 7)).not.toBe(lineKey(0, [], 8));
    expect(
      repeatedLines([
        { productId: 0, variantId: 7, attributes: [], quantity: 1 },
        { productId: 0, variantId: 8, attributes: [], quantity: 1 },
      ]),
    ).toEqual([]);

    const plan = planItems(
      [item],
      [{ productId: 0, variantId: 7, attributes: [], quantity: 3 }],
      new Map(),
    );

    expect(plan.items[0]).toMatchObject({ quantity: 3, subTotal: 750 });
    // The order's reservation moves it, not the old product stock.
    expect(plan.stock).toEqual([]);
  });
});
