import { applyDecorators } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiProduces,
} from '@nestjs/swagger';
import { SkipResponseWrap } from '../decorators/response.decorators.js';
import { ApiErrorResponseDto } from '../dto/api-response.dto.js';
import { EXPORT_MAX_BYTES, EXPORT_MAX_ROWS } from './csv-export.js';

/** The note export routes add to their description. */
export const CSV_EXPORT_NOTE = `A UTF-8 CSV file (with a BOM, for Excel) of everything that passes the filters, as an attachment. Text a spreadsheet would run as a formula starts with \`'\`. At most ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows and ${EXPORT_MAX_BYTES / (1024 * 1024)} MB: narrow the filters for more. Each export is written to the activity log with its filters.`;

/**
 * A route that answers with a file from `csvExport`: not wrapped in the
 * envelope, and documented as `text/csv`. Errors still answer JSON.
 */
export const CsvExportRoute = (): MethodDecorator =>
  applyDecorators(
    SkipResponseWrap(),
    ApiProduces('text/csv', 'application/json'),
    ApiOkResponse({
      description: 'The CSV file.',
      content: {
        'text/csv': { schema: { type: 'string', format: 'binary' } },
      },
    }),
    ApiPayloadTooLargeResponse({
      description: 'More rows or bytes than an export allows.',
      type: ApiErrorResponseDto,
    }),
  );
