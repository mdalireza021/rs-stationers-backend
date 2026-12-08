import type { ApiPropertyOptions } from '@nestjs/swagger';

/** Free-form extension bag carried by every mobile-app settings object. */
export type CustomProperties = Record<string, unknown>;

/** Swagger options for a nullable `CustomProperties` object. */
export const CUSTOM_PROPERTIES_API_OPTIONS: ApiPropertyOptions = {
  type: 'object',
  additionalProperties: true,
  nullable: true,
  example: {},
  description: 'Free-form extension properties.',
};
