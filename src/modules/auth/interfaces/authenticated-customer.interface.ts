/** The signed-in customer, available through `@CurrentUser()`. */
export interface AuthenticatedCustomer {
  customerId: number;
  /**
   * The token's `iat`, in seconds since the epoch, so checks that only see
   * the user (such as permission policies) can reject tokens issued before
   * the account existed. Absent when the token has no `iat`.
   */
  issuedAt?: number;
}

/** Claims of the customer JWT sent in the `Token` header. */
export interface CustomerTokenClaims {
  CustomerId: number;
  /** Expiry in seconds since the epoch; may be fractional. */
  exp: number;
  /** Issue time in seconds since the epoch. Tokens this API signs have it. */
  iat?: number;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthenticatedCustomer;
    session: CustomerTokenClaims;
  }
}
