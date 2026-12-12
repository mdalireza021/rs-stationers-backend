/** Most products one zone holds; keeps the storefront query and payload small. */
export const MAX_PRODUCTS_PER_ZONE = 100;

/** Most zones the store can have. */
export const MAX_ZONES = 50;

/** Longest `systemName`. */
export const MAX_SYSTEM_NAME_LENGTH = 64;

/** `featured-products`: lower-case words joined by single hyphens. */
export const SYSTEM_NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
