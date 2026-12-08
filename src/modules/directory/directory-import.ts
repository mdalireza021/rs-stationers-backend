import { CsvSyntaxError, parseCsv } from '../../common/csv/csv-parse.js';
import { MAX_PLACE_NAME_LENGTH } from './dto/admin-directory.dto.js';
import type { City } from './schemas/city.schema.js';
import type { District } from './schemas/district.schema.js';

export const MAX_IMPORT_BYTES = 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
/** Problems listed at most; a wrong file can have one on every row. */
export const MAX_IMPORT_ERRORS = 100;

/** The columns of the import and export files. */
export const PLACE_COLUMNS = ['District', 'Area'] as const;

/** One line of the file: a district, and maybe one of its areas. */
export interface PlaceRow {
  district: string;
  area: string | null;
}

export type PlaceFile =
  { ok: true; rows: PlaceRow[] } | { ok: false; errors: string[] };

/** What an import adds to the directory. */
export interface ImportPlan {
  newDistricts: string[];
  /** `district` is the district's `placeKey`. */
  newAreas: { district: string; name: string }[];
  /** Rows that add nothing: their places exist or came earlier in the file. */
  rowsSkipped: number;
}

/** Names that are the same place compare equal, as the unique indexes do. */
export const placeKey = (name: string): string =>
  name.normalize('NFC').toLocaleLowerCase('en');

const failed = (...errors: string[]): PlaceFile => ({ ok: false, errors });

/** A cell's name, without the `'` an export puts before a formula-like one. */
const nameIn = (cell: string | undefined): string =>
  (cell ?? '').trim().replace(/^'(?=[=+\-@])/, '');

/** Reads an uploaded CSV file; any problem refuses the whole file. */
export function readPlaceFile(content: Uint8Array): PlaceFile {
  let lines: string[][];
  try {
    lines = parseCsv(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        content,
      ),
    );
  } catch (error) {
    if (error instanceof CsvSyntaxError) return failed(error.message);
    if (error instanceof TypeError) {
      return failed(
        'The file is not UTF-8 text; in Excel, save it as "CSV UTF-8"',
      );
    }
    throw error;
  }

  const [header = [], ...body] = lines;
  const isHeader =
    PLACE_COLUMNS.every(
      (column, i) => placeKey(nameIn(header[i])) === placeKey(column),
    ) && header.slice(PLACE_COLUMNS.length).every((cell) => !cell.trim());
  if (!isHeader) {
    return failed(`Row 1 must be the headings ${PLACE_COLUMNS.join(',')}`);
  }

  const rows: PlaceRow[] = [];
  const errors: string[] = [];
  body.forEach((cells, index) => {
    if (cells.every((cell) => !cell.trim())) return;
    const district = nameIn(cells[0]);
    const area = nameIn(cells[1]);
    const problems = [
      district ? null : 'District is required',
      district.length > MAX_PLACE_NAME_LENGTH
        ? `District is longer than ${MAX_PLACE_NAME_LENGTH} characters`
        : null,
      area.length > MAX_PLACE_NAME_LENGTH
        ? `Area is longer than ${MAX_PLACE_NAME_LENGTH} characters`
        : null,
      cells.slice(PLACE_COLUMNS.length).some((cell) => cell.trim())
        ? 'has more than two columns'
        : null,
    ].filter((problem): problem is string => problem !== null);
    // The header is row 1.
    errors.push(...problems.map((problem) => `Row ${index + 2}: ${problem}`));
    rows.push({ district, area: area || null });
  });

  if (errors.length > 0) return failed(...errors.slice(0, MAX_IMPORT_ERRORS));
  if (rows.length === 0) return failed('The file has no rows to import');
  if (rows.length > MAX_IMPORT_ROWS) {
    return failed(
      `The file has more than ${MAX_IMPORT_ROWS.toLocaleString('en-US')} rows; split it`,
    );
  }
  return { ok: true, rows };
}

/** Works out which places of the file the directory does not have yet. */
export function planImport(
  rows: readonly PlaceRow[],
  districts: readonly District[],
  cities: readonly City[],
): ImportPlan {
  const districtKeys = new Map(
    districts.map((district) => [district.districtId, placeKey(district.name)]),
  );
  const knownDistricts = new Set(districtKeys.values());
  const areaKey = (district: string, area: string) =>
    JSON.stringify([district, placeKey(area)]);
  const knownAreas = new Set(
    cities.map((city) =>
      areaKey(districtKeys.get(city.districtId) ?? '', city.name),
    ),
  );

  const plan: ImportPlan = { newDistricts: [], newAreas: [], rowsSkipped: 0 };
  for (const row of rows) {
    const district = placeKey(row.district);
    let adds = false;
    if (!knownDistricts.has(district)) {
      knownDistricts.add(district);
      plan.newDistricts.push(row.district);
      adds = true;
    }
    if (row.area !== null) {
      const key = areaKey(district, row.area);
      if (!knownAreas.has(key)) {
        knownAreas.add(key);
        plan.newAreas.push({ district, name: row.area });
        adds = true;
      }
    }
    if (!adds) plan.rowsSkipped++;
  }
  return plan;
}
