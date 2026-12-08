import { CSV_BOM } from './csv.js';

/** A quoted cell that never closes. */
export class CsvSyntaxError extends Error {
  constructor(readonly row: number) {
    super(`The quote opened in row ${row} is never closed`);
  }
}

/**
 * Reads CSV as RFC 4180 and spreadsheets write it: comma separated, CRLF, LF
 * or CR line ends, quoted cells with doubled quotes, an optional BOM. Blank
 * lines are kept as `['']`, so row numbers match the spreadsheet's.
 * @throws CsvSyntaxError when a quoted cell is not closed.
 */
export function parseCsv(text: string): string[][] {
  const input = text.startsWith(CSV_BOM) ? text.slice(CSV_BOM.length) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (quoted) throw new CsvSyntaxError(rows.length + 1);
  // The last line, unless the file ended with a line end.
  if (cell !== '' || row.length > 0) rows.push([...row, cell]);
  return rows;
}
