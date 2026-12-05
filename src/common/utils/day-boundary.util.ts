import { Transform } from 'class-transformer';

/**
 * The store's offset from UTC: Asia/Dhaka, which has kept no daylight saving
 * time since 2009. Date-only values are days there.
 */
export const STORE_UTC_OFFSET = '+06:00';

/** Which end of a day a date-only value stands for. */
export type DayBoundary = 'start' | 'end';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const TIME_OF: Record<DayBoundary, string> = {
  start: '00:00:00.000',
  end: '23:59:59.999',
};

/** True for a calendar date that exists, e.g. not 2026-02-30. */
function isCalendarDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Parses a date for a filter or a date range. A date alone (`2026-12-31`) is
 * that whole day in the store's time zone: its first millisecond for a
 * `start` (a "from" filter, a start date), its last for an `end` (a "to"
 * filter, an end date), so a range ending on a day includes all of it. Other
 * text parses as `new Date()` does, so a date and time keeps its own offset.
 * Null and undefined stay as they are; a value that is no date becomes an
 * invalid `Date`, which `@IsDate()` refuses.
 */
export function parseDayBoundary(
  value: unknown,
  boundary: DayBoundary,
): unknown {
  if (value === null || value === undefined || value instanceof Date) {
    return value;
  }
  if (typeof value === 'number') return new Date(value);
  if (typeof value !== 'string') return new Date(Number.NaN);

  const text = value.trim();
  const dateOnly = DATE_ONLY.exec(text);
  if (!dateOnly) return new Date(text);
  const [, year, month, day] = dateOnly.map(Number);
  return isCalendarDate(year, month, day)
    ? new Date(`${text}T${TIME_OF[boundary]}${STORE_UTC_OFFSET}`)
    : new Date(Number.NaN);
}

/**
 * Turns a DTO property into a `Date` with `parseDayBoundary`, in place of
 * `@Type(() => Date)`. Pair it with `@IsDate()`.
 */
export const DayBoundaryDate = (boundary: DayBoundary): PropertyDecorator =>
  Transform(({ obj, key }) =>
    parseDayBoundary((obj as Record<string, unknown>)[key], boundary),
  );
