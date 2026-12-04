import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { parseArgs } from 'node:util';
import { AppModule } from '../app.module.js';
import { CustomerRepository } from '../modules/customer/customer.repository.js';
import {
  CustomerRole,
  isCustomerRole,
} from '../modules/security/permissions.js';

/**
 * Gives a registered customer a role, e.g. to create the first administrator:
 * `npm run build && npm run admin:grant -- --email jane@example.com --role Administrators`.
 * The customer keeps their other roles; the change applies on their next
 * request, with the Token they already have.
 */
async function grantRole(): Promise<void> {
  const logger = new Logger('GrantRole');
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      role: { type: 'string', default: CustomerRole.Administrators },
    },
  });

  const email = values.email?.trim().toLowerCase();
  const role = values.role;
  if (!email || !isCustomerRole(role)) {
    throw new Error(
      `Usage: npm run admin:grant -- --email <email> [--role ${Object.values(CustomerRole).join('|')}]`,
    );
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const found = await app.get(CustomerRepository).addRole(email, role);
    if (!found) throw new Error(`No customer is registered with ${email}`);
    logger.log(`${email} now has the ${role} role`);
  } finally {
    await app.close();
  }
}

grantRole().catch((error: unknown) => {
  new Logger('GrantRole').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
