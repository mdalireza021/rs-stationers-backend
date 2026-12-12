export const DEFAULT_SUCCESS_MESSAGE = 'Request completed successfully';
export const DEFAULT_ERROR_MESSAGE = 'Something went wrong';
export const INTERNAL_ERROR_MESSAGE = 'Internal server error';
export const VALIDATION_ERROR_MESSAGE = 'Validation failed';

/** Swagger tags, one per feature module. */
export const API_TAGS = {
  HEALTH: 'Health',
  HOME: 'Home',
  APP_START: 'App start',
  CUSTOMER: 'Customer',
  PRODUCT: 'Product',
  SHOPPING_CART: 'Shopping cart',
  WISHLIST: 'Wishlist',
  CHECKOUT: 'Checkout',
  ORDER: 'Order',
  DIRECTORY: 'Directory',
  CATALOG: 'Catalog',
  ADMIN_CATEGORIES: 'Admin - Categories',
  ADMIN_MANUFACTURERS: 'Admin - Manufacturers',
  ADMIN_PRODUCTS: 'Admin - Products',
  ADMIN_CUSTOMERS: 'Admin - Customers',
  ADMIN_SHIPPING: 'Admin - Shipping',
  ADMIN_ATTRIBUTES: 'Admin - Attributes',
  ADMIN_VARIANTS: 'Admin - Variants',
  ADMIN_VARIANT_PRICES: 'Admin - Variant prices',
  ADMIN_INVENTORY: 'Admin - Inventory',
  STOREFRONT: 'Storefront',
  ADMIN_BRANDS: 'Admin - Catalog brands',
  ADMIN_CATALOG_CATEGORIES: 'Admin - Catalog categories',
  ADMIN_CATALOG_PRODUCTS: 'Admin - Catalog products',
  ADMIN_ORDERS: 'Admin - Orders',
  ADMIN_SETTINGS: 'Admin - Settings',
  ADMIN_MESSAGE_QUEUE: 'Admin - Message queue',
  ADMIN_ACTIVITY_LOG: 'Admin - Activity log',
  ADMIN_PICTURES: 'Admin - Pictures',
  ADMIN_DIRECTORY: 'Admin - Directory',
  ADMIN_CURRENT_CARTS: 'Admin - Current carts',
  ADMIN_MAINTENANCE: 'Admin - Maintenance',
  ADMIN_REPORTS: 'Admin - Reports',
  ADMIN_TOPICS: 'Admin - Topics',
  ADMIN_HOME_SLIDERS: 'Admin - Home page sliders',
  ADMIN_MESSAGE_TEMPLATES: 'Admin - Message templates',
  ADMIN_MOBILE_API: 'Admin - Mobile API',
  ADMIN_PUSH: 'Admin - Push notifications',
  ADMIN_COUPONS: 'Admin - Coupons',
  ADMIN_WIDGET_ZONES: 'Admin - Widget zones',
  ADMIN_SYSTEM_BACKUPS: 'Admin - System: database backups',
  ADMIN_SYSTEM_RECOVERY: 'Admin - System: recovery points',
  ADMIN_SYSTEM_RESTORE: 'Admin - System: database restore',
  ADMIN_SYSTEM_JOBS: 'Admin - System: jobs',
  ADMIN_SYSTEM_APPLICATION: 'Admin - System: application',
  TOPICS: 'Topics',
  JOBS: 'Jobs',
} as const;

/**
 * Headers every client sends. Names are as clients send them; Node lowercases
 * incoming header names, so read them through the `*_KEY` values.
 */
export const CLIENT_HEADERS = {
  /** Required on every route except health checks. */
  DEVICE_ID: 'deviceId',
  DEVICE_ID_KEY: 'deviceid',
  /** Customer JWT, sent only when the customer is signed in. */
  TOKEN: 'Token',
  TOKEN_KEY: 'token',
} as const;

/** `User-Agent` prefix the Flutter app sends, e.g. `rsstationers.flutter/v1`. */
export const FLUTTER_APP_USER_AGENT_PREFIX = 'rsstationers.flutter/';

/** Names of the security schemes registered in Swagger. */
export const SECURITY_SCHEMES = {
  DEVICE_ID: 'deviceId',
  TOKEN: 'token',
  CRON_SECRET: 'cronSecret',
} as const;
