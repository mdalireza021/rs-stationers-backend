import { Injectable, type ExecutionContext } from '@nestjs/common';
import {
  AuthenticationError,
  AuthenticationProvider,
  AuthenticationRegistry,
  type AuthenticationResult,
} from '@nestjs/authentication';
import { JwtService } from '@nestjs/jwt';
import { CLIENT_HEADERS } from '../../shared/constants/app.constants.js';
import type {
  AuthenticatedCustomer,
  CustomerTokenClaims,
} from './interfaces/authenticated-customer.interface.js';

const INVALID_TOKEN_MESSAGE = 'Invalid or expired token';

/**
 * Authenticates customers from the `Token` header: an HS256 JWT signed with
 * `JWT_SECRET` that carries `CustomerId` and `exp`. No header means a guest;
 * a header that fails verification is a 401.
 */
@Injectable()
export class CustomerTokenProvider extends AuthenticationProvider<
  AuthenticatedCustomer,
  CustomerTokenClaims
> {
  constructor(
    private readonly jwt: JwtService,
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

    const { CustomerId, exp } = claims;
    if (
      typeof CustomerId !== 'number' ||
      !Number.isSafeInteger(CustomerId) ||
      CustomerId <= 0 ||
      typeof exp !== 'number'
    ) {
      throw this.invalidToken();
    }

    // TODO: load the customer from MongoDB once the customers module exists,
    // and reject tokens of deleted or disabled customers here.
    return {
      user: { customerId: CustomerId },
      session: { CustomerId, exp },
    };
  }

  private invalidToken(): AuthenticationError {
    return new AuthenticationError(INVALID_TOKEN_MESSAGE, {
      code: 'invalid_token',
    });
  }
}
