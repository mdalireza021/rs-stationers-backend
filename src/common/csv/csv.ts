/**
 * CSV as RFC 4180 writes it: comma separated, CRLF line ends, quotes around
 * cells with a comma, quote or line break. The file starts with a BOM so
 * Excel reads it as UTF-8.
 */

/** A cell's value. null and undefined are empty; dates are ISO 8601 (UTC). */
export type CsvValue = string | number | boolean | Date | null | undefined;

/** A column of a CSV file: its header and how a row fills it. */
export interface CsvColumn<T> {
  header: string;
  value: (row: T) => CsvValue;
}

/** The byte order mark that tells Excel the file is UTF-8. */
export const CSV_BOM = '\uFEFF';

const LINE_END = '\r\n';

/** How a cell a spreadsheet would run as a formula starts. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** A number written as text, e.g. a phone `+8801712345678`: never a formula. */
const PLAIN_NUMBER = /^[+-]?\d+(\.\d+)?$/;

const NEEDS_QUOTES = /[",\r\n]/;

/**
 * One cell as CSV. Text that a spreadsheet would run as a formula
 * (`=HYPERLINK(...)`, `@SUM(...)`, `-2+3`) gets a leading `'`, so it is shown
 * as text; numbers are written as they are.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (
    typeof value === 'string' &&
    FORMULA_START.test(text) &&
    !PLAIN_NUMBER.test(text)
  ) {
    text = `'${text}`;
  }
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** A whole CSV file: the BOM, the header line, then a line per row. */
export function toCsv<T>(
  columns: readonly CsvColumn<T>[],
  rows: Iterable<T>,
): string {
  const lines = [columns.map((column) => csvCell(column.header)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(column.value(row))).join(','));
  }
  return `${CSV_BOM}${lines.join(LINE_END)}${LINE_END}`;
}

/** A list of values in one cell, e.g. ids `4;7`. */
export const csvList = (values: readonly (string | number)[] | undefined) =>
  (values ?? []).join(';');
