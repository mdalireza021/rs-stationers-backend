import { Catch } from '@nestjs/common';
import type { MobileErrorResponse } from '../interfaces/api-response.interface.js';
import {
  AllExceptionsFilter,
  type ErrorDetails,
} from './all-exceptions.filter.js';

/**
 * Formats errors in the mobile app's `Data` / `Message` / `ErrorList`
 * envelope, keeping the HTTP status. Bind it with `@UseFilters()` on
 * controllers whose successful responses use that envelope; it also catches
 * errors from guards and pipes (missing `deviceId`, invalid `Token`,
 * validation). `Data` is null, unless the exception carries `data` for the
 * client to recover with. Status mapping, logging and hiding 5xx details in
 * production are inherited from AllExceptionsFilter.
 */
@Catch()
export class MobileEnvelopeExceptionFilter extends AllExceptionsFilter {
  protected override buildBody(details: ErrorDetails): MobileErrorResponse {
    return {
      Data: details.data ?? null,
      Message: details.message,
      ErrorList: details.errors?.length ? details.errors : [details.message],
    };
  }
}
