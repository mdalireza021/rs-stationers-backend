import { PayloadTooLargeException } from '@nestjs/common';
import { csvExport, EXPORT_MAX_BYTES, EXPORT_MAX_ROWS } from './csv-export.js';
import { CSV_BOM, csvCell, csvList, toCsv, type CsvColumn } from './csv.js';

interface Row {
  id: number;
  name: string | null;
}

const columns: CsvColumn<Row>[] = [
  { header: 'id', value: (row) => row.id },
  { header: 'name', value: (row) => row.name },
];

describe('csv', () => {
  it('writes a BOM, a header line and CRLF line ends', () => {
    expect(
      toCsv(columns, [
        { id: 1, name: 'Pen' },
        { id: 2, name: null },
      ]),
    ).toBe(`${CSV_BOM}id,name\r\n1,Pen\r\n2,\r\n`);
  });

  it.each([
    ['a, b', '"a, b"'],
    ['say "hi"', '"say ""hi"""'],
    ['two\nlines', '"two\nlines"'],
    ['plain', 'plain'],
  ])('quotes %j as RFC 4180 says', (value, cell) => {
    expect(csvCell(value)).toBe(cell);
  });

  it.each([
    ['=cmd|"/c calc"!A0', `"'=cmd|""/c calc""!A0"`],
    ['+SUM(A1)', "'+SUM(A1)"],
    ['-2+3', "'-2+3"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tx', "'\tx"],
    ['\rx', `"'\rx"`],
  ])('turns the formula %j into text', (value, cell) => {
    expect(csvCell(value)).toBe(cell);
  });

  it('writes numbers, signed number text, booleans and dates as they are', () => {
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('+8801712345678')).toBe('+8801712345678');
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell(true)).toBe('true');
    expect(csvCell(new Date('2026-12-05T06:00:00Z'))).toBe(
      '2026-12-05T06:00:00.000Z',
    );
    expect(csvCell(undefined)).toBe('');
  });

  it('joins a list in one cell', () => {
    expect(csvList([4, 7])).toBe('4;7');
    expect(csvList(undefined)).toBe('');
  });
});

describe('csvExport', () => {
  // 2026-12-05 19:00 UTC is already the 6th in Dhaka.
  const now = new Date('2026-12-05T19:00:00Z');

  it('sends the rows as a CSV file named by the store date', () => {
    const file = csvExport('orders', columns, [{ id: 1, name: 'Pen' }], now);
    const headers = file.getHeaders();

    expect(headers.type).toBe('text/csv; charset=utf-8');
    expect(headers.disposition).toBe(
      'attachment; filename="orders-2026-12-06.csv"',
    );
    expect(headers.length).toBe(
      Buffer.byteLength(`${CSV_BOM}id,name\r\n1,Pen\r\n`),
    );
  });

  it('refuses more rows than allowed', () => {
    const rows = Array.from({ length: EXPORT_MAX_ROWS + 1 }, (_, id) => ({
      id,
      name: null,
    }));
    expect(() => csvExport('orders', columns, rows, now)).toThrow(
      PayloadTooLargeException,
    );
  });

  it('refuses a file larger than allowed', () => {
    const rows = Array.from({ length: 5 }, (_, id) => ({
      id,
      name: 'x'.repeat(EXPORT_MAX_BYTES / 4),
    }));
    try {
      csvExport('orders', columns, rows, now);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(PayloadTooLargeException);
      expect((error as PayloadTooLargeException).getResponse()).toEqual({
        message: 'The export is too large',
        errors: ['The export is larger than 4 MB; narrow the filters'],
      });
    }
  });
});
