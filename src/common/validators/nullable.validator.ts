import { ValidateIf, type ValidationOptions } from 'class-validator';

/**
 * Runs the property's other validators only when its value is not null, so
 * the property accepts null but must still be present in the request
 * (nullable, not optional).
 */
export const unlessNull = (options?: ValidationOptions) =>
  ValidateIf((_object, value) => value !== null, options);
