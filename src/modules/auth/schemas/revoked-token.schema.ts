import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/**
 * A signed-out customer token. Only a SHA-256 hash of the token is stored.
 * MongoDB deletes the entry once the token would have expired anyway.
 */
@Schema({ collection: 'revoked_tokens', versionKey: false })
export class RevokedToken {
  @Prop({ type: String, required: true, unique: true })
  tokenHash: string;

  /** The token's `exp`; the TTL index removes the entry after it. */
  @Prop({ type: Date, required: true, expires: 0 })
  expiresAt: Date;
}

export const RevokedTokenSchema = SchemaFactory.createForClass(RevokedToken);
