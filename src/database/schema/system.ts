import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { DeviceType } from '../../modules/mobile-api/device-type.js';
import { timestamps, tstz } from './common.js';

export const activityLog = pgTable(
  'activity_log',
  {
    activityLogId: integer('activity_log_id').primaryKey(),
    customerId: integer('customer_id').notNull(),
    permission: text('permission').notNull(),
    summary: text('summary'),
    method: text('method').notNull(),
    route: text('route').notNull(),
    params: jsonb('params')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    query: jsonb('query').$type<Record<string, string>>(),
    ipAddress: text('ip_address'),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('activity_log_customer_idx').on(
      t.customerId,
      t.activityLogId.desc().nullsFirst(),
    ),
    index('activity_log_created_idx').on(t.createdAt),
  ],
);

export const revokedTokens = pgTable('revoked_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  expiresAt: tstz('expires_at').notNull(),
});

export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').primaryKey(),
    hits: integer('hits').notNull(),
    windowEndsAt: tstz('window_ends_at').notNull(),
    blockedUntil: tstz('blocked_until'),
    expiresAt: tstz('expires_at').notNull(),
  },
  (t) => [index('rate_limits_expires_idx').on(t.expiresAt)],
);

/** One row (`id = 'store'`); every setting is nullable and defaults in code. */
export const settings = pgTable('settings', {
  id: text('id').primaryKey(),
  values: jsonb('values')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  ...timestamps,
});

export const mobileDevices = pgTable(
  'mobile_devices',
  {
    mobileDeviceId: integer('mobile_device_id').primaryKey(),
    deviceId: text('device_id').notNull(),
    subscriptionId: text('subscription_id').notNull(),
    deviceType: smallint('device_type').$type<DeviceType>().notNull(),
    customerId: integer('customer_id'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('mobile_devices_device_uq').on(t.deviceId),
    uniqueIndex('mobile_devices_subscription_uq').on(t.subscriptionId),
    index('mobile_devices_customer_idx').on(t.customerId),
    index('mobile_devices_updated_idx').on(
      t.updatedAt.desc().nullsFirst(),
      t.mobileDeviceId.desc().nullsFirst(),
    ),
    index('mobile_devices_type_updated_idx').on(
      t.deviceType,
      t.updatedAt.desc().nullsFirst(),
      t.mobileDeviceId.desc().nullsFirst(),
    ),
  ],
);

/** One row (`id = 'firebase'`): the encrypted service-account key. */
export const firebaseServiceAccount = pgTable('firebase_service_account', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull(),
  clientEmail: text('client_email').notNull(),
  privateKeyId: text('private_key_id').notNull(),
  iv: text('iv').notNull(),
  authTag: text('auth_tag').notNull(),
  ciphertext: text('ciphertext').notNull(),
  uploadedByCustomerId: integer('uploaded_by_customer_id').notNull(),
  ...timestamps,
});

/** A saved campaign message an administrator can send again. */
export const pushTemplates = pgTable('push_templates', {
  templateId: integer('template_id').primaryKey(),
  name: text('name').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  /** A `NotificationType` value: what tapping the push opens in the app. */
  itemType: smallint('item_type').notNull().default(0),
  itemId: integer('item_id'),
  ...timestamps,
});

/** An administrator's wording of an order push; no row means the default. */
export const pushEventTemplates = pgTable('push_event_templates', {
  event: text('event').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  ...timestamps,
});

/** One push send (a campaign or an order event) and how it went. */
export const pushNotifications = pgTable(
  'push_notifications',
  {
    pushNotificationId: integer('push_notification_id').primaryKey(),
    /** `campaign` or `order`. */
    kind: text('kind').notNull(),
    /** `all`, `subscription`, `customer` or `order`. */
    target: text('target').notNull(),
    /** The customer id, or the start of the token; never a whole token. */
    targetValue: text('target_value'),
    /** The order event, for `order` pushes. */
    event: text('event'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    imageUrl: text('image_url'),
    itemType: smallint('item_type').notNull().default(0),
    itemId: integer('item_id'),
    /** `sending`, `sent`, `partial`, `failed` or `skipped`. */
    status: text('status').notNull(),
    sentCount: integer('sent_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    totalAudience: integer('total_audience').notNull().default(0),
    /** The last `mobileDeviceId` a campaign batch took. */
    cursor: integer('cursor').notNull().default(0),
    /** The first failure's code; never a token or a key. */
    error: text('error'),
    idempotencyKey: text('idempotency_key'),
    createdByCustomerId: integer('created_by_customer_id'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('push_notifications_idempotency_uq').on(t.idempotencyKey),
    index('push_notifications_created_idx').on(
      t.createdAt.desc().nullsFirst(),
      t.pushNotificationId.desc().nullsFirst(),
    ),
    index('push_notifications_status_idx').on(t.status),
  ],
);
