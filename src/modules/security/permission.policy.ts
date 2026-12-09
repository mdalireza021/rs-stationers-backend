import { Policy } from '@nestjs/authorization';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import { hasPermission, type Permission, rolesOf } from './permissions.js';

/**
 * Admin access, checked on every call with the customer's current roles from
 * PostgreSQL (never from token claims), so granting or removing a role applies
 * on the next request. Used through `@RequirePermission()`.
 */
@Policy()
export class PermissionPolicy {
  constructor(private readonly sessions: CustomerSessionService) {}

  /**
   * Whether the signed-in customer's roles grant `permission`. Guests never.
   * @throws UnauthorizedException when the token no longer matches an account.
   */
  async granted(
    user: AuthenticatedCustomer | null,
    permission: Permission,
  ): Promise<boolean> {
    if (!user) return false;
    const customer = await this.sessions.loadUser(user);
    return hasPermission(rolesOf(customer), permission);
  }
}
