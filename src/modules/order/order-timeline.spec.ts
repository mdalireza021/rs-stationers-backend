import { placedOrder } from '../../../test/fixtures/order.fixtures.js';
import { OrderStatus, ShippingStatus } from './order-status.js';
import { customerStatusOf, statusHistoryOf } from './order-timeline.js';

const at = (hour: number) => new Date(Date.UTC(2026, 11, 5, hour));
const placedAt = new Date('2026-12-04T12:00:00Z');

const steps = (order: ReturnType<typeof placedOrder>) =>
  statusHistoryOf(order).map(({ status, date, isCompleted }) => [
    status,
    date,
    isCompleted,
  ]);

describe('order timeline', () => {
  it.each([
    [OrderStatus.Pending, ShippingStatus.NotYetShipped, 'OrderPlaced'],
    [OrderStatus.Confirmed, ShippingStatus.NotYetShipped, 'Confirmed'],
    [OrderStatus.Processing, ShippingStatus.NotYetShipped, 'Processing'],
    [OrderStatus.Processing, ShippingStatus.Shipped, 'Delivering'],
    [OrderStatus.Processing, ShippingStatus.Delivered, 'Delivered'],
    [OrderStatus.Complete, ShippingStatus.Delivered, 'Delivered'],
    [OrderStatus.Cancelled, ShippingStatus.Shipped, 'Cancelled'],
  ])('shows %s and %s as %s', (orderStatus, shippingStatus, expected) => {
    expect(customerStatusOf(placedOrder({ orderStatus, shippingStatus }))).toBe(
      expected,
    );
  });

  it('lists every step of an active order, dated up to where it is', () => {
    const order = placedOrder({
      orderStatus: OrderStatus.Confirmed,
      confirmedAt: at(1),
    });
    expect(steps(order)).toEqual([
      ['OrderPlaced', placedAt, true],
      ['Confirmed', at(1), true],
      ['Processing', null, false],
      ['Delivering', null, false],
      ['Delivered', null, false],
    ]);
  });

  it('completes the steps of an older order that have no date', () => {
    const order = placedOrder({
      orderStatus: OrderStatus.Processing,
      shippingStatus: ShippingStatus.Shipped,
      shippedAt: at(3),
    });
    expect(steps(order).slice(1, 4)).toEqual([
      ['Confirmed', null, true],
      ['Processing', null, true],
      ['Delivering', at(3), true],
    ]);
  });

  it('ends a cancelled order after the steps it reached', () => {
    const order = placedOrder({
      orderStatus: OrderStatus.Cancelled,
      confirmedAt: at(1),
      cancelledAt: at(2),
    });
    expect(steps(order)).toEqual([
      ['OrderPlaced', placedAt, true],
      ['Confirmed', at(1), true],
      ['Cancelled', at(2), true],
    ]);
  });
});
