import {
  janeAddress,
  placedOrder,
} from '../../../test/fixtures/order.fixtures.js';
import { EmailTemplate } from '../email/email-message.js';
import { PaymentStatus } from '../payment/payment-status.js';
import {
  addressLine,
  orderActionEmails,
  orderPlacedEmails,
} from './order-emails.js';
import { OrderAction } from './order-state.js';

const store = { name: 'Rs Stationers', websiteUrl: 'https://rs.example' };

describe('addressLine', () => {
  it('joins the parts that are set', () => {
    expect(addressLine(janeAddress())).toBe(
      'Jane Doe, House 12, Road 5, Mirpur 10, Mirpur, Dhaka 1216, +8801700000000',
    );
    expect(
      addressLine(
        janeAddress({
          area: null,
          cityName: null,
          zipPostalCode: null,
        }),
      ),
    ).toBe('Jane Doe, House 12, Road 5, Dhaka, +8801700000000');
  });
});

describe('orderPlacedEmails', () => {
  it('confirms the order to the customer, with the items and totals', () => {
    const [email, ...others] = orderPlacedEmails(placedOrder(), store, null);

    expect(others).toEqual([]);
    expect(email).toMatchObject({
      template: EmailTemplate.OrderPlacedCustomer,
      to: 'jane@example.com',
      toName: 'Jane Doe',
      subject: 'Order RS-000007 received',
      orderId: 7,
      customerId: 5,
    });
    expect(email.text).toContain(
      'Hi Jane Doe, we have received your order RS-000007.',
    );
    expect(email.text).toContain(
      '2 × Classic Canvas Sneaker (Color: Red; Size: M): tk 2,900.00',
    );
    expect(email.text).toContain('Shipping (Standard delivery): tk 60.00');
    expect(email.text).toContain('Total: tk 3,320.00');
    // No zero discounts or fees.
    expect(email.text).not.toContain('Discount');
    expect(email.text).not.toContain('fee');
  });

  it('shows discounts and fees that apply', () => {
    const [email] = orderPlacedEmails(
      placedOrder({
        orderSubTotalDiscount: 100,
        paymentMethodAdditionalFee: 20,
        orderDiscount: 50,
      }),
      store,
      null,
    );
    expect(email.text).toContain('Discount: -tk 100.00');
    expect(email.text).toContain('Cash on delivery fee: tk 20.00');
    expect(email.text).toContain('Order discount: -tk 50.00');
  });

  it("tells the store about it, with the customer's note", () => {
    const emails = orderPlacedEmails(
      placedOrder({ customerNote: 'Call <first>' }),
      store,
      'owner@rs.example',
    );

    expect(emails[1]).toMatchObject({
      template: EmailTemplate.OrderPlacedStoreOwner,
      to: 'owner@rs.example',
      toName: 'Rs Stationers',
      subject: 'New order RS-000007',
    });
    expect(emails[1].text).toContain(
      'Jane Doe (jane@example.com, +8801700000000) ordered for tk 3,320.00, paying by Cash on delivery.',
    );
    expect(emails[1].html).toContain('Customer&#39;s note: Call &lt;first&gt;');
  });

  it('falls back to the address email, and sends the customer nothing without one', () => {
    expect(
      orderPlacedEmails(placedOrder({ customerEmail: null }), store, null)[0]
        .to,
    ).toBe('jane@example.com');

    const noEmail = placedOrder({
      customerEmail: null,
      billingAddress: janeAddress({ email: null }),
      shippingAddress: janeAddress({ email: null }),
    });
    expect(orderPlacedEmails(noEmail, store, null)).toEqual([]);
    expect(
      orderPlacedEmails(noEmail, store, 'owner@rs.example').map(
        (e) => e.template,
      ),
    ).toEqual([EmailTemplate.OrderPlacedStoreOwner]);
  });
});

describe('orderActionEmails', () => {
  it('says the order shipped, and what to pay on delivery', () => {
    const [email] = orderActionEmails(placedOrder(), OrderAction.Ship, store);
    expect(email).toMatchObject({
      template: EmailTemplate.OrderShipped,
      subject: 'Order RS-000007 has shipped',
    });
    expect(email.text).toContain(
      'Please have tk 3,320.00 ready to pay on delivery.',
    );

    const [paid] = orderActionEmails(
      placedOrder({ paymentStatus: PaymentStatus.Paid }),
      OrderAction.Ship,
      store,
    );
    expect(paid.text).not.toContain('ready to pay');
  });

  it('says the order was delivered or cancelled', () => {
    expect(
      orderActionEmails(placedOrder(), OrderAction.Deliver, store)[0],
    ).toMatchObject({
      template: EmailTemplate.OrderDelivered,
      subject: 'Order RS-000007 has been delivered',
    });
    expect(
      orderActionEmails(placedOrder(), OrderAction.Cancel, store)[0],
    ).toMatchObject({
      template: EmailTemplate.OrderCancelled,
      subject: 'Order RS-000007 has been cancelled',
    });
  });

  it('tells the customer a refused order came back and they owe nothing', () => {
    const [email] = orderActionEmails(placedOrder(), OrderAction.Return, store);
    expect(email).toMatchObject({
      template: EmailTemplate.OrderReturned,
      subject: 'Order RS-000007 came back to us',
      orderId: 7,
    });
    expect(email.text).toContain(
      'was not accepted on delivery, so it came back to us and has been cancelled. You owe nothing for it.',
    );
  });

  it('sends nothing for processing or marking paid', () => {
    expect(
      orderActionEmails(placedOrder(), OrderAction.Process, store),
    ).toEqual([]);
    expect(
      orderActionEmails(placedOrder(), OrderAction.MarkPaid, store),
    ).toEqual([]);
  });
});
