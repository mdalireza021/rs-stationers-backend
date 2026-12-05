import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import { rolesOf } from '../security/permissions.js';
import { cartOwner, type CartOwner, type Shopper } from './cart-owner.js';

/** Works out whose cart a request uses. */
@Injectable()
export class CartOwnerService {
  constructor(private readonly sessions: CustomerSessionService) {}

  /**
   * The signed-in customer's cart, or the guest cart of the `deviceId`. A
   * Token must still belong to its account, so a token that outlived its
   * account (or predates a reused id) never reaches another customer's cart.
   * @throws UnauthorizedException for such a token.
   */
  async forRequest(
    session: CustomerTokenClaims | null | undefined,
    client: ClientInfo | undefined,
  ): Promise<CartOwner> {
    if (!session) return cartOwner(null, client);
    const { customerId } = await this.sessions.load(session);
    return cartOwner({ customerId }, client);
  }

  /**
   * The cart's owner with the customer's roles, for pricing with
   * discounts. A guest has no roles.
   * @throws UnauthorizedException as `forRequest`.
   */
  async shopperFor(
    session: CustomerTokenClaims | null | undefined,
    client: ClientInfo | undefined,
  ): Promise<Shopper> {
    if (!session) return { owner: cartOwner(null, client), roles: [] };
    const customer = await this.sessions.load(session);
    return {
      owner: cartOwner({ customerId: customer.customerId }, client),
      roles: rolesOf(customer),
    };
  }
}
