/**
 * Report periods in the store's time zone. Dhaka has kept UTC+6 all year
 * since 2009 (no daylight saving time), so a fixed offset gives its days.
 * Weeks start on Saturday, the first working day in Bangladesh.
 */

/** The store's time zone, as PostgreSQL's `at time zone` names it. */
export const STORE_TIME_ZONE = 'Asia/Dhaka';

/** `$dateTrunc`'s `startOfWeek` for the store's weeks. */
export const STORE_WEEK_START = 'saturday';

const STORE_OFFSET_MS = 6 * 60 * 60 * 1000;

/** How long a report bucket is; the values are `$dateTrunc` units. */
export enum ReportPeriod {
  Day = 'day',
  Week = 'week',
  Month = 'month',
  Year = 'year',
}

/** The most buckets one over-time report has: a year of days. */
export const MAX_REPORT_BUCKETS = 366;

/** How many periods an over-time report covers when no range is given. */
export const DEFAULT_PERIOD_COUNT: Readonly<Record<ReportPeriod, number>> =
  Object.freeze({
    [ReportPeriod.Day]: 30,
    [ReportPeriod.Week]: 12,
    [ReportPeriod.Month]: 12,
    [ReportPeriod.Year]: 5,
  });

/** The windows of the order totals report, from today to all time. */
export const SALES_WINDOWS = [
  'today',
  'thisWeek',
  'thisMonth',
  'thisYear',
  'allTime',
] as const;

export type SalesWindow = (typeof SALES_WINDOWS)[number];

/** When each window starts; null for all time. */
export type SalesWindowStarts = Readonly<Record<SalesWindow, Date | null>>;

/** The calendar fields of an instant on a Dhaka wall clock. */
function inDhaka(date: Date) {
  const shifted = new Date(date.getTime() + STORE_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  };
}

/** The instant a Dhaka day starts. Out-of-range days and months roll over. */
function dhakaMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day) - STORE_OFFSET_MS);
}

/** When the period that `date` falls in starts, in Dhaka. */
export function periodStart(date: Date, period: ReportPeriod): Date {
  const { year, month, day, weekday } = inDhaka(date);
  switch (period) {
    case ReportPeriod.Day:
      return dhakaMidnight(year, month, day);
    case ReportPeriod.Week:
      // Saturday (6) is day 0 of the week, Friday (5) day 6.
      return dhakaMidnight(year, month, day - ((weekday + 1) % 7));
    case ReportPeriod.Month:
      return dhakaMidnight(year, month, 1);
    case ReportPeriod.Year:
      return dhakaMidnight(year, 0, 1);
  }
}

/** When the period after the one starting at `start` starts. */
export function nextPeriodStart(start: Date, period: ReportPeriod): Date {
  const { year, month, day } = inDhaka(start);
  switch (period) {
    case ReportPeriod.Day:
      return dhakaMidnight(year, month, day + 1);
    case ReportPeriod.Week:
      return dhakaMidnight(year, month, day + 7);
    case ReportPeriod.Month:
      return dhakaMidnight(year, month + 1, 1);
    case ReportPeriod.Year:
      return dhakaMidnight(year + 1, 0, 1);
  }
}

/**
 * When the period `count - 1` periods before the one `now` falls in starts:
 * the start of a range of `count` periods ending with the current one.
 */
export function periodsBack(
  now: Date,
  period: ReportPeriod,
  count: number,
): Date {
  let start = periodStart(now, period);
  for (let i = 1; i < count; i++) {
    start = periodStart(new Date(start.getTime() - 1), period);
  }
  return start;
}

/**
 * The start of every period from the one `from` falls in through the one
 * `to` falls in, oldest first; null when there are more than `limit`.
 */
export function periodStarts(
  from: Date,
  to: Date,
  period: ReportPeriod,
  limit = MAX_REPORT_BUCKETS,
): Date[] | null {
  const starts: Date[] = [];
  for (
    let start = periodStart(from, period);
    start.getTime() <= to.getTime();
    start = nextPeriodStart(start, period)
  ) {
    if (starts.length === limit) return null;
    starts.push(start);
  }
  return starts;
}

/**
 * A period's name: the Dhaka date it starts on (`2026-12-05`) for a day or a
 * week, `2026-12` for a month, `2026` for a year.
 */
export function periodLabel(start: Date, period: ReportPeriod): string {
  const date = new Date(start.getTime() + STORE_OFFSET_MS).toISOString();
  switch (period) {
    case ReportPeriod.Month:
      return date.slice(0, 7);
    case ReportPeriod.Year:
      return date.slice(0, 4);
    default:
      return date.slice(0, 10);
  }
}

/** When today, this week, this month and this year started, in Dhaka. */
export function salesWindowStarts(now: Date): SalesWindowStarts {
  return {
    today: periodStart(now, ReportPeriod.Day),
    thisWeek: periodStart(now, ReportPeriod.Week),
    thisMonth: periodStart(now, ReportPeriod.Month),
    thisYear: periodStart(now, ReportPeriod.Year),
    allTime: null,
  };
}
