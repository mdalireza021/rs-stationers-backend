import {
  isScheduled,
  sliderErrors,
  SliderLinkType,
} from './home-slider-link.js';

const NO_DATES = { startDate: null, endDate: null };

describe('sliderErrors', () => {
  it.each([
    [SliderLinkType.None, null, null],
    [SliderLinkType.Product, 1001, null],
    [SliderLinkType.Topic, 3, null],
    [SliderLinkType.Url, null, 'https://example.com'],
  ])(
    'accepts a %s link with the fields it needs',
    (linkType, entityId, url) => {
      expect(sliderErrors({ linkType, entityId, url }, NO_DATES)).toEqual([]);
    },
  );

  it('lists every field that does not fit the link type', () => {
    expect(
      sliderErrors(
        {
          linkType: SliderLinkType.Category,
          entityId: null,
          url: 'https://x.test',
        },
        NO_DATES,
      ),
    ).toEqual([
      'entityId is required for a Category link',
      'url is only for a Url link',
    ]);
  });

  it('needs the end after the start', () => {
    const startDate = new Date('2026-12-05T00:00:00Z');
    const link = { linkType: SliderLinkType.None, entityId: null, url: null };
    expect(sliderErrors(link, { startDate, endDate: startDate })).toEqual([
      'endDate must be after startDate',
    ]);
    expect(sliderErrors(link, { startDate: null, endDate: startDate })).toEqual(
      [],
    );
  });
});

describe('isScheduled', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

  it('shows a slide from its start until its end', () => {
    expect(isScheduled(NO_DATES, now)).toBe(true);
    expect(isScheduled({ startDate: now, endDate: at(1) }, now)).toBe(true);
    expect(isScheduled({ startDate: at(1), endDate: null }, now)).toBe(false);
    expect(isScheduled({ startDate: null, endDate: now }, now)).toBe(false);
  });
});
