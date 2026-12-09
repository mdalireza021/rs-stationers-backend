import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq, lte } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { revokedTokens } from '../../database/schema/system.js';
import type { CustomerTokenClaims } from './interfaces/authenticated-customer.interface.js';

/** How long a customer `Token` stays valid: 30 days. */
export const CUSTOMER_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/**
 * Issues and revokes customer tokens in the format `CustomerTokenProvider`
 * accepts: an HS256 JWT signed with JWT_SECRET that carries `CustomerId`,
 * the customer's token version `pv`, `iat` and `exp`, plus a random `jti`.
 * Revocations live in PostgreSQL (not process memory), so they hold across
 * serverless instances.
 */
@Injectable()
export class CustomerTokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  /**
   * A new token for the customer. The random `jti` makes every token unique:
   * without it, two sign-ins in the same second would get the same token, and
   * signing out one device (or changing the password on it) would sign out
   * the other too, or revoke the token just issued.
   * @param tokenVersion the customer's `tokenVersion`: raising it later
   *   signs this token out.
   */
  sign(customerId: number, tokenVersion: number): Promise<string> {
    return this.jwt.signAsync(
      { CustomerId: customerId, pv: tokenVersion },
      {
        algorithm: 'HS256',
        expiresIn: CUSTOMER_TOKEN_TTL_SECONDS,
        jwtid: randomUUID(),
      },
    );
  }

  /**
   * Signs a token out until it expires. Returns false, and does nothing, for
   * a token that is invalid or already expired: there is nothing to revoke.
   */
  async revoke(token: string): Promise<boolean> {
    let claims: Partial<CustomerTokenClaims>;
    try {
      claims = await this.jwt.verifyAsync<Partial<CustomerTokenClaims>>(token);
    } catch {
      return false;
    }
    if (typeof claims.exp !== 'number') return false;

    const tokenHash = hashToken(token);
    // Upsert, so signing out twice is harmless.
    await this.db
      .insert(revokedTokens)
      .values({ tokenHash, expiresAt: new Date(claims.exp * 1000) })
      .onConflictDoNothing();
    return true;
  }

  async isRevoked(token: string): Promise<boolean> {
    const found = await this.db
      .select({ tokenHash: revokedTokens.tokenHash })
      .from(revokedTokens)
      .where(eq(revokedTokens.tokenHash, hashToken(token)))
      .limit(1);
    return found.length > 0;
  }

  /** Forgets revocations of tokens that have expired anyway; returns how many. */
  async deleteExpired(now: Date): Promise<number> {
    const deleted = await this.db
      .delete(revokedTokens)
      .where(lte(revokedTokens.expiresAt, now))
      .returning({ tokenHash: revokedTokens.tokenHash });
    return deleted.length;
  }
}
