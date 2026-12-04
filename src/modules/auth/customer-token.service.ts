import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { CustomerTokenClaims } from './interfaces/authenticated-customer.interface.js';
import { RevokedToken } from './schemas/revoked-token.schema.js';

/** How long a customer `Token` stays valid: 30 days. */
export const CUSTOMER_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/**
 * Issues and revokes customer tokens in the format `CustomerTokenProvider`
 * accepts: an HS256 JWT signed with JWT_SECRET that carries `CustomerId`,
 * `iat` and `exp`. Revocations live in MongoDB (not process memory), so they
 * hold across serverless instances.
 */
@Injectable()
export class CustomerTokenService {
  constructor(
    private readonly jwt: JwtService,
    @InjectModel(RevokedToken.name)
    private readonly revokedTokens: Model<RevokedToken>,
  ) {}

  sign(customerId: number): Promise<string> {
    return this.jwt.signAsync(
      { CustomerId: customerId },
      { algorithm: 'HS256', expiresIn: CUSTOMER_TOKEN_TTL_SECONDS },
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
    await this.revokedTokens
      .updateOne(
        { tokenHash },
        { $setOnInsert: { tokenHash, expiresAt: new Date(claims.exp * 1000) } },
        { upsert: true },
      )
      .exec();
    return true;
  }

  async isRevoked(token: string): Promise<boolean> {
    const found = await this.revokedTokens
      .exists({ tokenHash: hashToken(token) })
      .exec();
    return found !== null;
  }
}
