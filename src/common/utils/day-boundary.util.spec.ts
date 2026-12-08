import { plainToInstance } from 'class-transformer';
import { IsDate, IsOptional, validateSync } from 'class-validator';
import { DayBoundaryDate, parseDayBoundary } from './day-boundary.util.js';

const iso = (value: unknown): string | null =>
  value instanceof Date && !Number.isNaN(value.getTime())
    ? value.toISOString()
    : null;

describe('parseDayBoundary', () => {
  it('takes a date alone as the whole day in Dhaka', () => {
    expect(iso(parseDayBoundary('2026-12-31', 'start'))).toBe(
      '2026-12-30T18:00:00.000Z',
    );
    expect(iso(parseDayBoundary('2026-12-31', 'end'))).toBe(
      '2026-12-31T17:59:59.999Z',
    );
    expect(iso(parseDayBoundary(' 2028-02-29 ', 'end'))).toBe(
      '2028-02-29T17:59:59.999Z',
    );
  });

  it('keeps the offset of a date and time', () => {
    expect(iso(parseDayBoundary('2026-12-31T10:00:00Z', 'end'))).toBe(
      '2026-12-31T10:00:00.000Z',
    );
    expect(iso(parseDayBoundary('2026-12-31T10:00:00+06:00', 'start'))).toBe(
      '2026-12-31T04:00:00.000Z',
    );
  });

  it('leaves null and undefined, and refuses what is no date', () => {
    expect(parseDayBoundary(null, 'end')).toBeNull();
    expect(parseDayBoundary(undefined, 'start')).toBeUndefined();
    expect(iso(parseDayBoundary('2026-02-30', 'end'))).toBeNull();
    expect(iso(parseDayBoundary('2026-13-01', 'start'))).toBeNull();
    expect(iso(parseDayBoundary('soon', 'start'))).toBeNull();
    expect(iso(parseDayBoundary({ $gt: '' }, 'start'))).toBeNull();
  });
});

describe('DayBoundaryDate', () => {
  class Range {
    @IsOptional()
    @DayBoundaryDate('start')
    @IsDate()
    from?: Date;

    @IsOptional()
    @DayBoundaryDate('end')
    @IsDate()
    to?: Date | null;
  }

  const parse = (plain: object) => {
    const range = plainToInstance(Range, plain);
    return { range, errors: validateSync(range) };
  };

  it('turns the values into dates at either end of the day', () => {
    const { range, errors } = parse({ from: '2026-12-01', to: '2026-12-31' });
    expect(errors).toEqual([]);
    expect(iso(range.from)).toBe('2026-11-30T18:00:00.000Z');
    expect(iso(range.to)).toBe('2026-12-31T17:59:59.999Z');
    expect(parse({ to: null }).range.to).toBeNull();
  });

  it('fails validation for a day that does not exist', () => {
    const { errors } = parse({ to: '2026-02-30' });
    expect(errors.map((error) => error.property)).toEqual(['to']);
  });
});
