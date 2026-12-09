import { OrderAction } from '../order/order-state.js';
import {
  DEFAULT_ORDER_MESSAGES,
  eventOfAction,
  isOrderPushEvent,
  ORDER_PUSH_EVENTS,
  OrderPushEvent,
  renderPush,
} from './order-push.js';

describe('renderPush', () => {
  it('fills the placeholders', () => {
    expect(
      renderPush('Hi {{customerName}}, order {{orderNumber}}', {
        customerName: 'Jane',
        orderNumber: 'RS-000007',
      }),
    ).toBe('Hi Jane, order RS-000007');
  });

  it('allows spaces inside the braces and repeats', () => {
    expect(renderPush('{{ a }} {{a}}', { a: 'x' })).toBe('x x');
  });

  it('leaves an unknown placeholder as written', () => {
    expect(renderPush('Order {{orderNumbr}}', { orderNumber: '1' })).toBe(
      'Order {{orderNumbr}}',
    );
  });
});

describe('order push events', () => {
  it('have a default wording each, none showing the total', () => {
    for (const event of ORDER_PUSH_EVENTS) {
      const message = DEFAULT_ORDER_MESSAGES[event];
      expect(message.title).not.toBe('');
      expect(message.body).toContain('{{orderNumber}}');
      expect(message.body).not.toContain('{{total}}');
    }
  });

  it('come from the order actions that change its life, but not marking paid', () => {
    expect(eventOfAction(OrderAction.Confirm)).toBe(OrderPushEvent.Confirmed);
    expect(eventOfAction(OrderAction.Process)).toBe(OrderPushEvent.Processing);
    expect(eventOfAction(OrderAction.Ship)).toBe(OrderPushEvent.Shipped);
    expect(eventOfAction(OrderAction.Deliver)).toBe(OrderPushEvent.Delivered);
    expect(eventOfAction(OrderAction.Cancel)).toBe(OrderPushEvent.Cancelled);
    expect(eventOfAction(OrderAction.Return)).toBe(OrderPushEvent.Returned);
    expect(eventOfAction(OrderAction.MarkPaid)).toBeNull();
  });

  it('are recognised by name', () => {
    expect(isOrderPushEvent('shipped')).toBe(true);
    expect(isOrderPushEvent('placed ')).toBe(false);
  });
});
