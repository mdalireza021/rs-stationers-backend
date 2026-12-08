import { CsvSyntaxError, parseCsv } from './csv-parse.js';

describe('parseCsv', () => {
  it('reads rows with any line end, a BOM and no final line end', () => {
    expect(parseCsv('﻿a,b\r\nc,d\ne,f\rg,')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
      ['g', ''],
    ]);
  });

  it('reads quoted commas, quotes and line breaks', () => {
    expect(parseCsv('"a,b","say ""hi""","two\nlines"\r\n')).toEqual([
      ['a,b', 'say "hi"', 'two\nlines'],
    ]);
  });

  it('keeps blank lines, so row numbers match', () => {
    expect(parseCsv('a\n\nb\n')).toEqual([['a'], [''], ['b']]);
    expect(parseCsv('')).toEqual([]);
  });

  it('refuses a quote that never closes', () => {
    expect(() => parseCsv('a\n"b')).toThrow(new CsvSyntaxError(2));
  });
});
