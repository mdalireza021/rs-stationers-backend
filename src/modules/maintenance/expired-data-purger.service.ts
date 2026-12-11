import { Inject, Injectable } from '@nestjs/common';
import { and, isNotNull, lt } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { cartStates, shoppingCartItems } from '../../database/schema/cart.js';
import { queuedEmails } from '../../database/schema/email.js';
import {
  activityLog,
  pushNotifications,
} from '../../database/schema/system.js';
import { ACTIVITY_LOG_RETENTION_SECONDS } from '../activity-log/schemas/activity-log.schema.js';
import { CustomerTokenService } from '../auth/customer-token.service.js';
import { CouponRedemptionService } from '../coupon/coupon-redemption.service.js';
import { SENT_EMAIL_RETENTION_SECONDS } from '../email/schemas/queued-email.schema.js';
import { PUSH_HISTORY_RETENTION_SECONDS } from '../push/schemas/push.schema.js';
import { RateLimitStorage } from '../rate-limit/rate-limit.storage.js';

/** How many rows the purge deleted, by kind. */
export interface PurgeResult {
  rateLimits: number;
  revokedTokens: number;
  guestCartLines: number;
  guestCartStates: number;
  activityLog: number;
  sentEmails: number;
  pushHistory: number;
  /** Lapsed coupon reservations, marked `EXPIRED` rather than deleted. */
  couponReservations: number;
}

/**
 * Deletes what has outlived its use. PostgreSQL has no time-to-live indexes,
 * so the daily purge job does what MongoDB's TTL indexes did before the move to PostgreSQL. Readers
 * never depend on it: expired rate limits and cart lines are ignored or reset
 * when read, and a revoked token that has expired is invalid anyway.
 */
@Injectable()
export class ExpiredDataPurger {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly rateLimits: RateLimitStorage,
    private readonly tokens: CustomerTokenService,
    private readonly coupons: CouponRedemptionService,
  ) {}

  async purge(now: Date = new Date()): Promise<PurgeResult> {
    const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
    const count = async (deleted: Promise<unknown[]>) => (await deleted).length;
    return {
      couponReservations: await this.coupons.expireOverdue(now),
      rateLimits: await this.rateLimits.deleteExpired(now),
      revokedTokens: await this.tokens.deleteExpired(now),
      guestCartLines: await count(
        this.db
          .delete(shoppingCartItems)
          .where(
            and(
              isNotNull(shoppingCartItems.expiresAt),
              lt(shoppingCartItems.expiresAt, now),
            ),
          )
          .returning({ id: shoppingCartItems.id }),
      ),
      guestCartStates: await count(
        this.db
          .delete(cartStates)
          .where(
            and(isNotNull(cartStates.expiresAt), lt(cartStates.expiresAt, now)),
          )
          .returning({ id: cartStates.id }),
      ),
      activityLog: await count(
        this.db
          .delete(activityLog)
          .where(lt(activityLog.createdAt, ago(ACTIVITY_LOG_RETENTION_SECONDS)))
          .returning({ id: activityLog.activityLogId }),
      ),
      sentEmails: await count(
        this.db
          .delete(queuedEmails)
          .where(lt(queuedEmails.sentAt, ago(SENT_EMAIL_RETENTION_SECONDS)))
          .returning({ id: queuedEmails.queuedEmailId }),
      ),
      pushHistory: await count(
        this.db
          .delete(pushNotifications)
          .where(
            lt(
              pushNotifications.createdAt,
              ago(PUSH_HISTORY_RETENTION_SECONDS),
            ),
          )
          .returning({ id: pushNotifications.pushNotificationId }),
      ),
    };
  }
}
