import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MAX_IMPORT_ERRORS,
  MAX_IMPORT_ROWS,
  planImport,
  readPlaceFile,
} from './directory-import.js';

const read = (text: string) => readPlaceFile(Buffer.from(text, 'utf8'));
const errorsOf = (text: string) => {
  const result = read(text);
  return result.ok ? [] : result.errors;
};
const place = { published: true, displayOrder: 0 };

describe('readPlaceFile', () => {
  it('reads districts with and without areas, skipping blank lines', () => {
    expect(read('﻿district,AREA,\r\n Dhaka , Mirpur ,\r\n,\r\nFeni,')).toEqual({
      ok: true,
      rows: [
        { district: 'Dhaka', area: 'Mirpur' },
        { district: 'Feni', area: null },
      ],
    });
  });

  it('names every bad row', () => {
    const long = 'x'.repeat(101);
    expect(
      errorsOf(`District,Area\n,Mirpur\nDhaka,${long}\nDhaka,a,b`),
    ).toEqual([
      'Row 2: District is required',
      'Row 3: Area is longer than 100 characters',
      'Row 4: has more than two columns',
    ]);
  });

  it('refuses a wrong heading, no rows, too many rows or too many errors', () => {
    expect(errorsOf('Name,Area\nDhaka,Mirpur')).toEqual([
      'Row 1 must be the headings District,Area',
    ]);
    expect(errorsOf('District,Area\n')).toEqual([
      'The file has no rows to import',
    ]);
    expect(
      errorsOf(`District,Area\n${'Dhaka,A\n'.repeat(MAX_IMPORT_ROWS + 1)}`),
    ).toEqual(['The file has more than 5,000 rows; split it']);
    expect(errorsOf(`District,Area\n${',A\n'.repeat(500)}`)).toHaveLength(
      MAX_IMPORT_ERRORS,
    );
  });

  it('refuses a file that is not UTF-8', () => {
    expect(readPlaceFile(Uint8Array.from([0xff, 0xfe, 0x00]))).toEqual({
      ok: false,
      errors: ['The file is not UTF-8 text; in Excel, save it as "CSV UTF-8"'],
    });
  });

  it('reads the Bangladesh upazila file', () => {
    const result = readPlaceFile(
      readFileSync(
        join(
          import.meta.dirname,
          '../../../docs/data/bangladesh-districts-upazilas.csv',
        ),
      ),
    );
    expect(result.ok && result.rows).toHaveLength(503);
  });
});

describe('planImport', () => {
  it('adds only what is missing, ignoring case and repeats', () => {
    const plan = planImport(
      [
        { district: 'DHAKA', area: 'mirpur' },
        { district: 'dhaka', area: 'Savar' },
        { district: 'Feni', area: 'Savar' },
        { district: 'FENI', area: 'savar' },
        { district: 'Bhola', area: null },
        { district: 'Dhaka', area: null },
      ],
      [{ districtId: 14, name: 'Dhaka', ...place }],
      [{ cityId: 6, districtId: 14, name: 'Mirpur', ...place }],
    );
    expect(plan).toEqual({
      newDistricts: ['Feni', 'Bhola'],
      newAreas: [
        { district: 'dhaka', name: 'Savar' },
        { district: 'feni', name: 'Savar' },
      ],
      rowsSkipped: 3,
    });
  });
});
