import { Injectable, UnauthorizedException } from '@nestjs/common';
import type {
  AuthenticatedCustomer,
  CustomerTokenClaims,
} from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerRepository } from './customer.repository.js';
import type { Customer } from './schemas/customer.schema.js';

export const INVALID_TOKEN_MESSAGE = 'Invalid or expired token';

/**
 * Checks that a valid `Token` still belongs to an account. The token itself
 * is verified by the authentication guard; this catches tokens that outlived
 * their account.
 */
@Injectable()
export class CustomerSessionService {
  constructor(private readonly customers: CustomerRepository) {}

  /**
   * The customer the token belongs to. Rejects tokens of deleted or
   * deactivated customers; tokens signed with an older token version
   * (`pv`), so a password change, a recovery or a deactivation signs out
   * every token at once; tokens issued before the account was created
   * (those were issued for an earlier account with the same `CustomerId`,
   * e.g. after the id counter was reset or a backup restored, so they must
   * not reach this one); and tokens without `pv` issued before the password
   * was last changed.
   * @throws UnauthorizedException for such tokens.
   */
  load(session: CustomerTokenClaims): Promise<Customer> {
    return this.loadIssued(session.CustomerId, session.iat, session.pv);
  }

  /**
   * Same as `load`, for code that has the `@CurrentUser()` rather than the
   * token claims, such as permission policies.
   * @throws UnauthorizedException for such tokens.
   */
  loadUser(user: AuthenticatedCustomer): Promise<Customer> {
    return this.loadIssued(user.customerId, user.issuedAt, user.tokenVersion);
  }

  private async loadIssued(
    customerId: number,
    issuedAt: number | undefined,
    tokenVersion: number | undefined,
  ): Promise<Customer> {
    const customer = await this.customers.findByCustomerId(customerId);
    if (
      !customer ||
      customer.active === false ||
      (tokenVersion ?? 0) !== (customer.tokenVersion ?? 0) ||
      typeof issuedAt !== 'number' ||
      issuedAt < validFromSeconds(customer)
    ) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }
    return customer;
  }
}

/**
 * The earliest `iat` still accepted: when the account was created or its
 * password last changed. `iat` has whole seconds, so this has too: a token
 * issued in the same second as a password change would still pass, which is
 * why the token version is checked as well.
 */
function validFromSeconds(customer: Customer): number {
  const times = [customer.createdAt, customer.passwordChangedAt].flatMap(
    (time) => (time ? [new Date(time).getTime()] : []),
  );
  return Math.floor(Math.max(...times) / 1000);
}
