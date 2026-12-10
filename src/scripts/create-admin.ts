import { parseArgs } from 'node:util';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { CustomerRepository } from '../modules/customer/customer.repository.js';
import { PasswordHasher } from '../modules/customer/password-hasher.js';
import { CustomerRole } from '../modules/security/permissions.js';

const MIN_PASSWORD_LENGTH = 8;

/** Reads a line from the terminal without echoing it. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Run this in a terminal: the password is typed there'));
      return;
    }
    process.stdout.write(question);
    let typed = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n' || char === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(typed);
          return;
        }
        if (char === '\u0003') {
          process.stdin.setRawMode(false);
          reject(new Error('Cancelled'));
          return;
        }
        if (char === '\u007f' || char === '\b') typed = typed.slice(0, -1);
        else typed += char;
      }
    };
    process.stdin.on('data', onData);
  });
}

/**
 * Creates a customer with the Administrators role, e.g. the first administrator
 * of a new database:
 * `npm run build && npm run admin:create -- --email jane@example.com --first Jane --last Doe --phone +8801700000000`.
 * The password is typed twice in the terminal and never appears in a command,
 * a log or a file. Fails if the email or phone is already registered (then use
 * `admin:grant`). Uses the database in the environment: for production run it
 * with `node --env-file=.env.production.local dist/scripts/create-admin.js ...`.
 */
async function createAdmin(): Promise<void> {
  const logger = new Logger('CreateAdmin');
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      first: { type: 'string' },
      last: { type: 'string' },
      phone: { type: 'string' },
    },
  });
  const email = values.email?.trim().toLowerCase();
  if (!email || !values.first || !values.last) {
    throw new Error(
      'Usage: admin:create -- --email <email> --first <first name> --last <last name> [--phone <phone>]',
    );
  }

  const password = await promptHidden('Password: ');
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `The password needs at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }
  if (password !== (await promptHidden('Repeat password: '))) {
    throw new Error('The passwords differ');
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const passwordHash = await app.get(PasswordHasher).hash(password);
    const customer = await app.get(CustomerRepository).create(
      {
        email,
        gender: null,
        firstName: values.first.trim(),
        lastName: values.last.trim(),
        dateOfBirth: null,
        streetAddress: null,
        zipPostalCode: null,
        area: null,
        districtId: null,
        cityId: null,
        phone: values.phone?.trim() || null,
        newsletter: null,
      },
      passwordHash,
      { roles: [CustomerRole.Registered, CustomerRole.Administrators] },
    );
    logger.log(
      `Created ${email} (customer ${customer.customerId}) as an administrator`,
    );
  } finally {
    await app.close();
  }
}

createAdmin().catch((error: unknown) => {
  new Logger('CreateAdmin').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
