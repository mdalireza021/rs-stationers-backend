import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import { cartOwner, type CartOwner } from './cart-owner.js';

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
}
