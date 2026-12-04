/** The signed-in customer, available through `@CurrentUser()`. */
export interface AuthenticatedCustomer {
  customerId: number;
}

/** Claims of the customer JWT sent in the `Token` header. */
export interface CustomerTokenClaims {
  CustomerId: number;
  /** Expiry in seconds since the epoch; may be fractional. */
  exp: number;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthenticatedCustomer;
    session: CustomerTokenClaims;
  }
}
