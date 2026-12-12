import { sql } from 'drizzle-orm';
import { TestApp } from './support/test-app.js';

/** Constraints the code relies on to refuse duplicates (see `docs/data-model.md`). */
const UNIQUE_INDEXES = [
  'cart_states_owner_key_uq',
  'shopping_cart_items_line_uq',
  'categories_se_name_uq',
  'manufacturers_se_name_uq',
  'products_se_name_uq',
  'product_combinations_key_uq',
  'topics_se_name_uq',
  'topics_system_name_uq',
  'customers_email_uq',
  'customers_phone_uq',
  'customers_recovery_token_uq',
  'districts_name_uq',
  'cities_district_name_uq',
  'shipping_rates_scope_uq',
  'shipping_methods_name_uq',
  'district_shipping_methods_pkey',
  'shipping_price_history_pk',
  'orders_custom_order_number_uq',
  'orders_owner_idempotency_uq',
  'mobile_devices_device_uq',
  'mobile_devices_subscription_uq',
  'coupons_normalized_code_uq',
  'coupon_redemptions_coupon_order_uq',
  'coupon_redemptions_idempotency_uq',
  'coupon_redemptions_active_order_uq',
  'coupon_redemption_items_line_uq',
];

/** The purge job (`ExpiredDataPurger`) finds expired rows through these. */
const EXPIRY_INDEXES = [
  'cart_states_expires_idx',
  'shopping_cart_items_expires_idx',
  'rate_limits_expires_idx',
  'activity_log_created_idx',
  'queued_emails_due_idx',
];

describe('PostgreSQL indexes', () => {
  let store: TestApp;

  beforeAll(async () => {
    store = await TestApp.start();
  });

  afterAll(async () => {
    await store.close();
  });

  const indexes = async (): Promise<Set<string>> => {
    const result = await store.db.execute(
      sql`select indexname from pg_indexes where schemaname = 'public'`,
    );
    const rows = (result as { rows: { indexname: string }[] }).rows;
    return new Set(rows.map((row) => row.indexname));
  };

  it.each(UNIQUE_INDEXES)('has the unique index %s', async (name) => {
    expect(await indexes()).toContain(name);
  });

  it.each(EXPIRY_INDEXES)('has the expiry index %s', async (name) => {
    expect(await indexes()).toContain(name);
  });
});
