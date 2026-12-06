import { EmailTemplate } from '../email-message.js';
import { templateErrors } from './template-rules.js';

describe('templateErrors', () => {
  it('accepts the tokens of the email, store tokens included', () => {
    expect(
      templateErrors(
        EmailTemplate.OrderShipped,
        'Order %Order.OrderNumber% from %Store.Name%',
        '<p>%Order.CustomerFirstName%</p>%Order.Products%',
      ),
    ).toEqual([]);
  });

  it('lists tokens the email does not have', () => {
    expect(
      templateErrors(
        EmailTemplate.OrderShipped,
        '%Customer.Email%',
        '<p>%Order.Nope% %Customer.PasswordRecoveryURL%</p>',
      ),
    ).toEqual([
      'subject: %Customer.Email% is not a token of ShipmentSent.CustomerNotification',
      'body: %Order.Nope% is not a token of ShipmentSent.CustomerNotification',
      'body: %Customer.PasswordRecoveryURL% is not a token of ShipmentSent.CustomerNotification',
    ]);
  });

  it('keeps tables and secrets out of the subject', () => {
    expect(
      templateErrors(
        EmailTemplate.PasswordRecovery,
        '%Customer.PasswordRecoveryURL%',
        '<a href="%Customer.PasswordRecoveryURL%">Reset</a>',
      ),
    ).toEqual([
      'subject: %Customer.PasswordRecoveryURL% may only be in the body',
    ]);
    expect(
      templateErrors(
        EmailTemplate.OrderShipped,
        '%Order.Products%',
        '<p>x</p>',
      ),
    ).toEqual(['subject: %Order.Products% may only be in the body']);
  });

  it('requires the recovery link in the body of the recovery email', () => {
    expect(
      templateErrors(EmailTemplate.PasswordRecovery, 'Reset', '<p>Hi</p>'),
    ).toEqual(['body: must show %Customer.PasswordRecoveryURL%']);
  });

  it('refuses an empty body', () => {
    expect(templateErrors(EmailTemplate.OrderShipped, 'x', '')).toEqual([
      'body: nothing is left once unsafe HTML is removed',
    ]);
  });
});
