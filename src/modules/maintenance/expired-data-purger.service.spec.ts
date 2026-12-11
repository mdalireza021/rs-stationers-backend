import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cartStates, shoppingCartItems } from '../../database/schema/cart.js';
import { queuedEmails } from '../../database/schema/email.js';
import {
  activityLog,
  pushNotifications,
  rateLimits,
} from '../../database/schema/system.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';
import { CouponRedemptionService } from '../coupon/coupon-redemption.service.js';
import { EmailTemplate } from '../email/email-message.js';
import { QueuedEmailRepository } from '../email/queued-email.repository.js';
import { RateLimitStorage } from '../rate-limit/rate-limit.storage.js';
import { ExpiredDataPurger } from './expired-data-purger.service.js';

const now = new Date('2026-12-09T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const day = (n: number) => new Date(now.getTime() + n * DAY);

describe('ExpiredDataPurger', () => {
  let testDb: TestDatabase;
  let purger: ExpiredDataPurger;
  const tokens = { deleteExpired: () => Promise.resolve(3) };

  beforeAll(async () => {
    testDb = await createTestDatabase();
    purger = new ExpiredDataPurger(
      testDb.db,
      new RateLimitStorage(testDb.db),
      tokens as never,
      new CouponRedemptionService(testDb.db),
    );
  });
  afterAll(() => testDb.close());
  beforeEach(async () => {
    await testDb.db.delete(shoppingCartItems);
    await testDb.db.delete(cartStates);
    await testDb.db.delete(activityLog);
    await testDb.db.delete(pushNotifications);
    await testDb.db.delete(queuedEmails);
    await testDb.db.delete(rateLimits);
  });

  it('deletes only what has expired, and counts it', async () => {
    const line = (owner: string, expiresAt: Date | null) => ({
      owner,
      shoppingCartType: 'ShoppingCart' as const,
      customerId: expiresAt ? null : 1,
      deviceId: 'd',
      productId: 1,
      attributes: [],
      attributesKey: '',
      quantity: 1,
      expiresAt,
    });
    await testDb.db
      .insert(shoppingCartItems)
      .values([
        line('guest:old', day(-1)),
        line('guest:fresh', day(5)),
        line('customer:1', null),
      ]);
    await testDb.db.insert(cartStates).values([
      {
        ownerKey: 'guest:old',
        customerId: null,
        expiresAt: day(-1),
      },
      {
        ownerKey: 'guest:fresh',
        customerId: null,
        expiresAt: day(5),
      },
      {
        ownerKey: 'customer:1',
        customerId: 1,
        expiresAt: null,
      },
    ]);
    await testDb.db.insert(activityLog).values([
      {
        activityLogId: 1,
        customerId: 1,
        permission: 'p',
        method: 'GET',
        route: '/',
        createdAt: day(-400),
      },
      {
        activityLogId: 2,
        customerId: 1,
        permission: 'p',
        method: 'GET',
        route: '/',
        createdAt: day(-10),
      },
    ]);
    const push = (id: number, createdAt: Date) => ({
      pushNotificationId: id,
      kind: 'order',
      target: 'order',
      title: 't',
      body: 'b',
      status: 'sent',
      createdAt,
    });
    await testDb.db
      .insert(pushNotifications)
      .values([push(1, day(-100)), push(2, day(-10))]);
    const repo = new QueuedEmailRepository(testDb.db);
    const email = (id: number) => ({
      queuedEmailId: id,
      template: EmailTemplate.OrderPlacedCustomer,
      to: 'a@example.com',
      toName: null,
      subject: 's',
      html: '<p>h</p>',
      text: 'h',
      orderId: null,
      customerId: null,
      nextAttemptAt: day(-50),
    });
    await repo.insertMany([email(1), email(2), email(3)]);
    await repo.markSent(1, day(-40));
    await repo.markSent(2, day(-5));
    await testDb.db.insert(rateLimits).values([
      {
        key: 'old',
        hits: 1,
        windowEndsAt: day(-1),
        blockedUntil: null,
        expiresAt: day(-1),
      },
      {
        key: 'live',
        hits: 1,
        windowEndsAt: day(1),
        blockedUntil: null,
        expiresAt: day(1),
      },
    ]);

    expect(await purger.purge(now)).toEqual({
      rateLimits: 1,
      revokedTokens: 3,
      guestCartLines: 1,
      guestCartStates: 1,
      activityLog: 1,
      sentEmails: 1,
      pushHistory: 1,
      couponReservations: 0,
    });
    expect(
      (await testDb.db.select().from(shoppingCartItems))
        .map((r) => r.owner)
        .sort(),
    ).toEqual(['customer:1', 'guest:fresh']);
    expect(await testDb.db.select().from(cartStates)).toHaveLength(2);
    expect(
      (await testDb.db.select().from(activityLog)).map((r) => r.activityLogId),
    ).toEqual([2]);
    expect(
      (await testDb.db.select().from(queuedEmails))
        .map((r) => r.queuedEmailId)
        .sort(),
    ).toEqual([2, 3]);
    expect(
      (await testDb.db.select().from(rateLimits)).map((r) => r.key),
    ).toEqual(['live']);
  });

  it('does nothing when nothing has expired', async () => {
    expect(await purger.purge(now)).toEqual({
      rateLimits: 0,
      revokedTokens: 3,
      guestCartLines: 0,
      guestCartStates: 0,
      activityLog: 0,
      sentEmails: 0,
      pushHistory: 0,
      couponReservations: 0,
    });
  });
});
