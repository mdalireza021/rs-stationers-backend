import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  toAdminOrderDto,
  toCustomOrderNumber,
  toOrderAddress,
  toOrderDetailsDto,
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
  });
});
