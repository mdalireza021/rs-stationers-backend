import { PayloadTooLargeException, StreamableFile } from '@nestjs/common';
import { type CsvColumn, toCsv } from './csv.js';

/**
 * Admin exports are built in memory and sent whole. These limits keep a
 * response under Vercel's 4.5 MB body limit and a function's memory.
 */
export const EXPORT_MAX_ROWS = 10_000;
export const EXPORT_MAX_BYTES = 4 * 1024 * 1024;

/** Rows to read for an export: one more than allowed shows there are too many. */
export const EXPORT_READ_LIMIT = EXPORT_MAX_ROWS + 1;

/** The store's date, e.g. `2026-12-05`, for file names. */
const storeDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const tooLarge = (why: string): PayloadTooLargeException =>
  new PayloadTooLargeException({
    message: 'The export is too large',
    errors: [`The export ${why}; narrow the filters`],
  });

/**
 * `rows` as a CSV download named `<name>-<store date>.csv`.
 * @throws PayloadTooLargeException over EXPORT_MAX_ROWS rows or
 *   EXPORT_MAX_BYTES bytes.
 */
export function csvExport<T>(
  name: string,
  columns: readonly CsvColumn<T>[],
  rows: readonly T[],
  now: Date = new Date(),
): StreamableFile {
  if (rows.length > EXPORT_MAX_ROWS) {
    throw tooLarge(
      `has more than ${EXPORT_MAX_ROWS.toLocaleString('en-US')} rows`,
    );
  }
  const body = Buffer.from(toCsv(columns, rows), 'utf8');
  if (body.length > EXPORT_MAX_BYTES) {
    throw tooLarge(`is larger than ${EXPORT_MAX_BYTES / (1024 * 1024)} MB`);
  }
  return new StreamableFile(body, {
    type: 'text/csv; charset=utf-8',
    disposition: `attachment; filename="${name}-${storeDate.format(now)}.csv"`,
    length: body.length,
  });
}
