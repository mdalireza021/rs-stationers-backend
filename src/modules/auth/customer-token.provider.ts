import { Injectable, type ExecutionContext } from '@nestjs/common';
import {
  AuthenticationError,
  AuthenticationProvider,
  AuthenticationRegistry,
  type AuthenticationResult,
} from '@nestjs/authentication';
import { JwtService } from '@nestjs/jwt';
import { CLIENT_HEADERS } from '../../shared/constants/app.constants.js';
import { CustomerTokenService } from './customer-token.service.js';
import type {
  AuthenticatedCustomer,
  CustomerTokenClaims,
} from './interfaces/authenticated-customer.interface.js';

const INVALID_TOKEN_MESSAGE = 'Invalid or expired token';

/**
 * Authenticates customers from the `Token` header: an HS256 JWT signed with
 * `JWT_SECRET` that carries `CustomerId` and `exp`. No header means a guest;
 * a header that fails verification, or a token signed out with logout, is a
 * 401.
 */
@Injectable()
export class CustomerTokenProvider extends AuthenticationProvider<
  AuthenticatedCustomer,
  CustomerTokenClaims
> {
  constructor(
    private readonly jwt: JwtService,
    private readonly tokens: CustomerTokenService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  async authenticate(
    context: ExecutionContext,
  ): Promise<AuthenticationResult<
    AuthenticatedCustomer,
    CustomerTokenClaims
  > | null> {
    const token = this.header(context, CLIENT_HEADERS.TOKEN_KEY)?.trim();
    if (!token) return null;

    let claims: Partial<CustomerTokenClaims>;
    try {
      // JwtModule restricts verification to HS256 and checks `exp`.
      claims = await this.jwt.verifyAsync<Partial<CustomerTokenClaims>>(token);
    } catch {
      throw this.invalidToken();
    }

    const { CustomerId, exp, iat, pv } = claims;
    if (
      typeof CustomerId !== 'number' ||
      !Number.isSafeInteger(CustomerId) ||
      CustomerId <= 0 ||
      typeof exp !== 'number' ||
      (pv !== undefined && !(Number.isSafeInteger(pv) && pv >= 0))
    ) {
      throw this.invalidToken();
    }

    if (await this.tokens.isRevoked(token)) throw this.invalidToken();

    // Whether the customer still exists, and the token version, are checked
    // by the routes that load the customer (CustomerSessionService), not on
    // every request.
    return {
      user: {
        customerId: CustomerId,
        ...(typeof iat === 'number' ? { issuedAt: iat } : {}),
        ...(pv !== undefined ? { tokenVersion: pv } : {}),
      },
      session: {
        CustomerId,
        exp,
        ...(typeof iat === 'number' ? { iat } : {}),
        ...(pv !== undefined ? { pv } : {}),
      },
    };
  }

  private invalidToken(): AuthenticationError {
    return new AuthenticationError(INVALID_TOKEN_MESSAGE, {
      code: 'invalid_token',
    });
  }
}
