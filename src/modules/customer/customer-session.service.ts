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
   * The customer the token belongs to. Rejects tokens of deleted customers,
   * and tokens issued before the account was created: those were issued for
   * an earlier account with the same `CustomerId` (e.g. after the id counter
   * was reset or a backup restored), so they must not reach this one.
   * @throws UnauthorizedException for such tokens.
   */
  load(session: CustomerTokenClaims): Promise<Customer> {
    return this.loadIssued(session.CustomerId, session.iat);
  }

  /**
   * Same as `load`, for code that has the `@CurrentUser()` rather than the
   * token claims, such as permission policies.
   * @throws UnauthorizedException for such tokens.
   */
  loadUser(user: AuthenticatedCustomer): Promise<Customer> {
    return this.loadIssued(user.customerId, user.issuedAt);
  }

  private async loadIssued(
    customerId: number,
    issuedAt: number | undefined,
  ): Promise<Customer> {
    const customer = await this.customers.findByCustomerId(customerId);
    // `iat` has whole seconds, so compare whole seconds.
    const createdAtSeconds = customer
      ? Math.floor(new Date(customer.createdAt).getTime() / 1000)
      : Number.POSITIVE_INFINITY;

    if (
      !customer ||
      typeof issuedAt !== 'number' ||
      issuedAt < createdAtSeconds
    ) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }
    return customer;
  }
}
