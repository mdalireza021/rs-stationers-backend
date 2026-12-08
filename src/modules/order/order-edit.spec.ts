import {
  notebookItem,
  placedOrder,
  sneakerItem,
} from '../../../test/fixtures/order.fixtures.js';
import {
  editedTotals,
  editNote,
  lineKey,
  planItems,
  repeatedLines,
} from './order-edit.js';

const SNEAKER = [
  { attributeId: 2, valueIds: [21] },
  { attributeId: 1, valueIds: [11] },
];
const NOTEBOOK = [{ attributeId: 1, valueIds: [11] }];

describe('order edit', () => {
  it('keys a line by product and attribute values, in any order', () => {
    expect(lineKey(1001, SNEAKER)).toBe('1001#1:11|2:21');
    expect(lineKey(1001, [...SNEAKER].reverse())).toBe('1001#1:11|2:21');
    expect(lineKey(1003, [])).toBe('1003#');
  });

  it('finds lines that repeat an earlier one', () => {
    expect(
      repeatedLines([
        { productId: 1001, attributes: SNEAKER, quantity: 1 },
        { productId: 1002, attributes: NOTEBOOK, quantity: 1 },
        { productId: 1001, attributes: [...SNEAKER].reverse(), quantity: 2 },
      ]),
    ).toEqual([
      'items[2] has the product and attributes of items[0]; give their total quantity in one line',
    ]);
  });

  describe('planItems', () => {
    it('keeps the unit price and discount per unit at the new quantity', () => {
      const sneaker = sneakerItem({
        unitPrice: 1400,
        subTotal: 2800,
        discount: 100,
      });

      const edit = planItems(
        [sneaker, notebookItem()],
        [{ productId: 1001, attributes: SNEAKER, quantity: 3 }],
        new Map(),
      );

      expect(edit.items).toEqual([
        { ...sneaker, quantity: 3, subTotal: 4200, discount: 150 },
      ]);
      expect(edit.stock).toEqual([
        { productId: 1001, stockKey: '1:11|2:21', quantity: 1 },
        { productId: 1002, stockKey: null, quantity: -3 },
      ]);
      expect(edit.changes).toEqual([
        'Classic Canvas Sneaker (Color: Red; Size: M): quantity 2 → 3',
        'A5 Spiral Notebook (Pages: 100 pages): removed 3',
      ]);
    });

    it('adds new lines priced now, and replaces a price without a discount', () => {
      const eraser = {
        ...notebookItem(),
        productId: 1003,
        productName: 'Dust-Free Eraser',
        productSeName: 'dust-free-eraser',
        sku: 'ER-DF',
        attributes: [],
        attributeInfo: '',
        quantity: 1,
        unitPrice: 15,
        subTotal: 15,
      };

      const edit = planItems(
        [sneakerItem({ discount: 100 })],
        [
          {
            productId: 1001,
            attributes: SNEAKER,
            quantity: 2,
            unitPrice: 1300,
          },
          { productId: 1003, attributes: [], quantity: 4 },
        ],
        new Map([['1003#', eraser]]),
      );

      expect(edit.items).toEqual([
        expect.objectContaining({
          unitPrice: 1300,
          subTotal: 2600,
          discount: 0,
        }),
        expect.objectContaining({ productId: 1003, quantity: 4, subTotal: 60 }),
      ]);
      expect(edit.stock).toEqual([
        { productId: 1003, stockKey: null, quantity: 4 },
      ]);
      expect(edit.changes).toEqual([
        'Classic Canvas Sneaker (Color: Red; Size: M): unit price tk 1,450.00 → tk 1,300.00',
        'Dust-Free Eraser: added 4 at tk 15.00',
      ]);
    });

    it('counts the stock of lines that share it together', () => {
      // 100 and 200 pages both come from the notebook's own stock.
      const pages200 = notebookItem({
        attributes: [{ attributeId: 1, valueIds: [12] }],
        attributeInfo: 'Pages: 200 pages',
        unitPrice: 160,
        subTotal: 480,
      });

      const edit = planItems(
        [notebookItem(), pages200],
        [
          { productId: 1002, attributes: NOTEBOOK, quantity: 2 },
          {
            productId: 1002,
            attributes: [{ attributeId: 1, valueIds: [12] }],
            quantity: 4,
          },
        ],
        new Map(),
      );

      expect(edit.stock).toEqual([]);
      expect(edit.items.map((item) => item.subTotal)).toEqual([240, 640]);
    });

    it('needs every new line priced', () => {
      expect(() =>
        planItems(
          [],
          [{ productId: 1003, attributes: [], quantity: 1 }],
          new Map(),
        ),
      ).toThrow('No price for the new line 1003#');
    });
  });

  it('keeps the placed discounts, never more than what they come off', () => {
    const order = placedOrder({
      orderSubTotalDiscount: 500,
      orderDiscount: 1000,
      paymentMethodAdditionalFee: 20,
    });

    expect(editedTotals(order, [notebookItem()], 60)).toEqual({
      subTotal: 360,
      subTotalDiscount: 360,
      shipping: 60,
      paymentFee: 20,
      discount: 80,
      total: 0,
    });
    expect(
      editedTotals(
        { ...order, orderSubTotalDiscount: 10, orderDiscount: 5 },
        [notebookItem()],
        60,
      ),
    ).toMatchObject({ subTotalDiscount: 10, discount: 5, total: 425 });
  });

  it('writes what changed in the note', () => {
    expect(editNote(['A: quantity 1 → 2'], 100, 150)).toBe(
      'The order was edited: A: quantity 1 → 2. Total tk 100.00 → tk 150.00',
    );
    expect(editNote([], 100, 100)).toBe(
      'The order was edited; nothing changed',
    );
  });
});
