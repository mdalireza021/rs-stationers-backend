import { EmailTemplate } from '../email/email-message.js';
import { passwordRecoveryEmail } from './password-recovery-email.js';

const store = { name: 'Rs Stationers', websiteUrl: 'https://rs.example' };
const link = 'https://rs.example/passwordrecovery/confirm?token=abc&x=<1>';

describe('passwordRecoveryEmail', () => {
  it('sends the link to the customer, saying how long it works', () => {
    const email = passwordRecoveryEmail(
      {
        customerId: 5,
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: 'Doe',
      },
      link,
      store,
      60 * 60 * 1000,
    );

    expect(email).toMatchObject({
      template: EmailTemplate.PasswordRecovery,
      to: 'jane@example.com',
      toName: 'Jane Doe',
      subject: 'Reset your Rs Stationers password',
      orderId: null,
      customerId: 5,
    });
    expect(email.text).toContain('Hi Jane, we received a request');
    expect(email.text).toContain('within 60 minutes');
    expect(email.text).toContain(`Reset password: ${link}`);
    // The link is escaped in the HTML button.
    expect(email.html).toContain(
      'href="https://rs.example/passwordrecovery/confirm?token=abc&amp;x=&lt;1&gt;"',
    );
  });

  it('greets a customer without a name', () => {
    const email = passwordRecoveryEmail(
      {
        customerId: 5,
        email: 'jane@example.com',
        firstName: null,
        lastName: null,
      },
      link,
      store,
      30 * 60 * 1000,
    );
    expect(email.toName).toBeNull();
    expect(email.text).toContain('Hi, we received a request');
    expect(email.text).toContain('within 30 minutes');
  });
});
