import { EmailTemplate } from '../email/email-message.js';
import { emailChangedEmail } from './email-changed-email.js';

const store = { name: 'Rs Stationers', websiteUrl: 'https://rs.example' };
const changedAt = new Date('2026-12-05T12:30:00Z');

describe('emailChangedEmail', () => {
  it('tells the old address when, in Dhaka time, without a link or the new address', () => {
    const email = emailChangedEmail(
      {
        customerId: 5,
        firstName: 'Jane',
        lastName: 'Doe',
        previousEmail: 'jane@example.com',
      },
      store,
      changedAt,
    );

    expect(email).toMatchObject({
      template: EmailTemplate.EmailChanged,
      to: 'jane@example.com',
      toName: 'Jane Doe',
      subject: 'Your Rs Stationers sign-in email was changed',
      orderId: null,
      customerId: 5,
    });
    expect(email.text).toContain(
      'Hi Jane, the email you sign in to your Rs Stationers account with was changed from jane@example.com on 5 December 2026 at 18:30 (Dhaka time).',
    );
    expect(email.text).toContain('If you did not make this change');
    expect(email.html).not.toContain('href="https://rs.example/');
  });

  it('greets a customer without a name', () => {
    const email = emailChangedEmail(
      {
        customerId: 5,
        firstName: null,
        lastName: null,
        previousEmail: 'jane@example.com',
      },
      store,
      changedAt,
    );
    expect(email.toName).toBeNull();
    expect(email.text).toContain('Hi, the email');
  });
});
