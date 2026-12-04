export const DEFAULT_SUCCESS_MESSAGE = 'Request completed successfully';
export const DEFAULT_ERROR_MESSAGE = 'Something went wrong';
export const INTERNAL_ERROR_MESSAGE = 'Internal server error';
export const VALIDATION_ERROR_MESSAGE = 'Validation failed';

/** Swagger tags, one per feature module. */
export const API_TAGS = {
  HEALTH: 'Health',
  HOME: 'Home',
} as const;

/** Name of the bearer security scheme registered in Swagger. */
export const BEARER_AUTH_NAME = 'bearer';
