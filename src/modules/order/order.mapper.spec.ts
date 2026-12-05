import {
  notebookItem,
  placedOrder,
  sneakerItem,
} from '../../../test/fixtures/order.fixtures.js';
import { DiscountType } from '../discount/discount-type.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  toAdminOrderDto,
  toCustomOrderNumber,
  toOrderAddress,
  toOrderDetailsDto,
  toOrderSummaryDto,
} from './order.mapper.js';
import { OrderStatus } from './order-status.js';

describe('order mapper', () => {
  it('numbers orders RS- and six digits', () => {
    expect(toCustomOrderNumber(7)).toBe('RS-000007');
    expect(toCustomOrderNumber(1234567)).toBe('RS-1234567');
  });

  it('copies an address with the names of its district and city', () => {
    const names = {
      districts: new Map([[14, 'Dhaka']]),
      cities: new Map<number, string>(),
    };
    expect(
      toOrderAddress(
        {
          firstName: 'Jane',
          lastName: 'Doe',
          email: null,
          phone: '+8801700000000',
          districtId: 14,
          cityId: 6,
          area: null,
          streetAddress: 'House 12',
          zipPostalCode: null,
        },
        names,
      ),
    ).toMatchObject({ districtName: 'Dhaka', cityId: 6, cityName: null });
  });

  it('shows the customer only the notes meant for them', () => {
    const shown = new Date('2026-12-05T09:00:00Z');
    const order = placedOrder({
      notes: [
        ...placedOrder().notes,
        { note: 'With the courier', displayToCustomer: true, createdAt: shown },
      ],
    });

    expect(toOrderDetailsDto(order).Notes).toEqual([
      { Note: 'With the courier', CreatedOn: shown },
    ]);
    expect(toAdminOrderDto(order).notes).toHaveLength(2);
  });

  it("shows the order's discounts", () => {
    const order = placedOrder({
      items: [
        sneakerItem(),
        notebookItem({ unitPrice: 108, subTotal: 324, discount: 36 }),
      ],
      orderSubtotal: 3224,
      orderSubTotalDiscount: 100,
      orderTotal: 3184,
      discounts: [
        {
          discountId: 2,
          name: 'Welcome tk 100 off',
          discountType: DiscountType.AssignedToOrderSubTotal,
          couponCode: 'WELCOME100',
          amount: 100,
        },
      ],
    });
    expect(toOrderDetailsDto(order)).toMatchObject({
      Items: [
        { Discount: 0, FormattedDiscount: 'tk 0.00' },
        { UnitPrice: 108, Discount: 36, FormattedDiscount: 'tk 36.00' },
      ],
      SubTotal: 3224,
      SubTotalDiscount: 100,
      FormattedSubTotalDiscount: 'tk 100.00',
      OrderTotal: 3184,
      Discounts: [
        {
          Name: 'Welcome tk 100 off',
          CouponCode: 'WELCOME100',
          Amount: 100,
          FormattedAmount: 'tk 100.00',
        },
      ],
    });
    expect(toAdminOrderDto(order)).toMatchObject({
      orderSubTotalDiscount: 100,
      discounts: [{ discountId: 2, couponCode: 'WELCOME100', amount: 100 }],
    });
  });

  it('reads orders placed before discounts as without any', () => {
    const order = placedOrder({
      items: [{ ...sneakerItem(), discount: undefined }],
    });
    delete order.orderSubTotalDiscount;
    delete order.discounts;
    expect(toOrderDetailsDto(order)).toMatchObject({
      Items: [{ Discount: 0 }],
      SubTotalDiscount: 0,
      Discounts: [],
    });
    expect(toAdminOrderDto(order)).toMatchObject({
      items: [{ discount: 0 }],
      orderSubTotalDiscount: 0,
      discounts: [],
    });
  });

  it('offers cancelling only while the customer may', () => {
    expect(toOrderDetailsDto(placedOrder()).IsCancellable).toBe(true);
    expect(
      toOrderDetailsDto(placedOrder({ orderStatus: OrderStatus.Processing }))
        .IsCancellable,
    ).toBe(false);
    expect(
      toOrderDetailsDto(placedOrder({ paymentStatus: PaymentStatus.Paid }))
        .IsCancellable,
    ).toBe(false);
    // A guest has no order pages to cancel from.
    expect(
      toOrderDetailsDto(placedOrder({ customerId: null })).IsCancellable,
    ).toBe(false);
    expect(
      toOrderSummaryDto(placedOrder({ customerId: null })).IsCancellable,
    ).toBe(false);
  });
});
