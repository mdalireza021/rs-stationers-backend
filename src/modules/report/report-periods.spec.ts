import {
  nextPeriodStart,
  periodLabel,
  periodStart,
  periodStarts,
  periodsBack,
  ReportPeriod,
  salesWindowStarts,
} from './report-periods.js';

const at = (iso: string) => new Date(iso);

describe('report periods', () => {
  // 2026-12-05 is a Saturday.
  describe('periodStart', () => {
    it('starts the day at Dhaka midnight, 18:00 UTC the day before', () => {
      expect(periodStart(at('2026-12-04T23:30:00Z'), ReportPeriod.Day)).toEqual(
        at('2026-12-04T18:00:00Z'),
      );
      expect(
        periodStart(at('2026-12-04T17:59:59.999Z'), ReportPeriod.Day),
      ).toEqual(at('2026-12-03T18:00:00Z'));
    });

    it('starts the week on Saturday', () => {
      // Saturday 05:30 in Dhaka.
      expect(
        periodStart(at('2026-12-04T23:30:00Z'), ReportPeriod.Week),
      ).toEqual(at('2026-12-04T18:00:00Z'));
      // Friday 23:59 in Dhaka: still the week that began on Saturday 28 November.
      expect(
        periodStart(at('2026-12-04T17:59:00Z'), ReportPeriod.Week),
      ).toEqual(at('2026-11-27T18:00:00Z'));
      // Sunday.
      expect(
        periodStart(at('2026-12-06T06:00:00Z'), ReportPeriod.Week),
      ).toEqual(at('2026-12-04T18:00:00Z'));
    });

    it('starts the month and the year on their first Dhaka day', () => {
      expect(
        periodStart(at('2026-11-30T18:00:00Z'), ReportPeriod.Month),
      ).toEqual(at('2026-11-30T18:00:00Z'));
      expect(
        periodStart(at('2026-11-30T17:59:59Z'), ReportPeriod.Month),
      ).toEqual(at('2026-10-31T18:00:00Z'));
      expect(
        periodStart(at('2026-12-31T18:30:00Z'), ReportPeriod.Year),
      ).toEqual(at('2026-12-31T18:00:00Z'));
    });
  });

  it('moves to the next period across months and years', () => {
    expect(
      nextPeriodStart(at('2026-12-30T18:00:00Z'), ReportPeriod.Day),
    ).toEqual(at('2026-12-31T18:00:00Z'));
    expect(
      nextPeriodStart(at('2026-12-25T18:00:00Z'), ReportPeriod.Week),
    ).toEqual(at('2027-01-01T18:00:00Z'));
    expect(
      nextPeriodStart(at('2026-11-30T18:00:00Z'), ReportPeriod.Month),
    ).toEqual(at('2026-12-31T18:00:00Z'));
    expect(
      nextPeriodStart(at('2025-12-31T18:00:00Z'), ReportPeriod.Year),
    ).toEqual(at('2026-12-31T18:00:00Z'));
  });

  it('names periods by their first Dhaka day', () => {
    const start = at('2026-11-30T18:00:00Z');
    expect(periodLabel(start, ReportPeriod.Day)).toBe('2026-12-01');
    expect(periodLabel(start, ReportPeriod.Week)).toBe('2026-12-01');
    expect(periodLabel(start, ReportPeriod.Month)).toBe('2026-12');
    expect(periodLabel(start, ReportPeriod.Year)).toBe('2026');
  });

  it('lists the periods of a range, including both ends', () => {
    const starts = periodStarts(
      at('2026-12-01T10:00:00+06:00'),
      at('2026-12-05T00:00:00+06:00'),
      ReportPeriod.Day,
    );

    expect(starts?.map((s) => periodLabel(s, ReportPeriod.Day))).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
  });

  it('refuses a range of more periods than the limit', () => {
    const from = at('2026-12-01T00:00:00+06:00');
    const to = at('2026-12-05T00:00:00+06:00');

    expect(periodStarts(from, to, ReportPeriod.Day, 5)).toHaveLength(5);
    expect(periodStarts(from, to, ReportPeriod.Day, 4)).toBeNull();
  });

  it('goes back a number of periods, the current one included', () => {
    const now = at('2026-12-05T10:00:00+06:00');

    expect(periodsBack(now, ReportPeriod.Day, 30)).toEqual(
      at('2026-11-06T00:00:00+06:00'),
    );
    expect(periodsBack(now, ReportPeriod.Week, 2)).toEqual(
      at('2026-11-28T00:00:00+06:00'),
    );
    expect(periodsBack(now, ReportPeriod.Month, 12)).toEqual(
      at('2026-01-01T00:00:00+06:00'),
    );
    expect(periodsBack(now, ReportPeriod.Year, 1)).toEqual(
      at('2026-01-01T00:00:00+06:00'),
    );
  });

  it('gives the starts of the sales windows', () => {
    // Friday 4 December, 23:30 in Dhaka.
    expect(salesWindowStarts(at('2026-12-04T17:30:00Z'))).toEqual({
      today: at('2026-12-04T00:00:00+06:00'),
      thisWeek: at('2026-11-28T00:00:00+06:00'),
      thisMonth: at('2026-12-01T00:00:00+06:00'),
      thisYear: at('2026-01-01T00:00:00+06:00'),
      allTime: null,
    });
  });
});
