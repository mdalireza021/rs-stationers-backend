import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/**
 * The requests one caller made to one rate-limited route in the current
 * window. Kept in MongoDB, not in memory, so every serverless instance
 * counts against the same limit.
 */
@Schema({ collection: 'rate_limits', versionKey: false })
export class RateLimit {
  /** The throttler's key: a hash of the route, the throttler and the caller. */
  @Prop({ type: String, required: true })
  _id: string;

  /** Requests counted in the window. */
  @Prop({ type: Number, required: true })
  hits: number;

  /** When the window ends and counting starts again. */
  @Prop({ type: Date, required: true })
  windowEndsAt: Date;

  /** Requests are refused until then, once the limit was passed. */
  @Prop({ type: Date, default: null })
  blockedUntil: Date | null;

  /** The later of the two: the TTL index removes the record then. */
  @Prop({ type: Date, required: true })
  expiresAt: Date;
}

export type RateLimitDocument = HydratedDocument<RateLimit>;
export const RateLimitSchema = SchemaFactory.createForClass(RateLimit);

RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
