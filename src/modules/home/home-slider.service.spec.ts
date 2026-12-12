import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import type { SettingsService } from '../settings/settings.service.js';
import { SliderLinkType } from './home-slider-link.js';
import type { HomeSliderRepository } from './home-slider.repository.js';
import { HomeSliderService, MAX_SHOWN_SLIDES } from './home-slider.service.js';
import type { HomeSlider } from './schemas/home-slider.schema.js';
import type { SliderLinkResolver } from './slider-link-resolver.js';

const slide = (
  sliderId: number,
  change: Partial<HomeSlider> = {},
): HomeSlider => ({
  sliderId,
  pictureUrl: `https://cdn.test/${sliderId}.jpg`,
  mobilePictureUrl: null,
  title: null,
  linkType: SliderLinkType.None,
  entityId: null,
  url: null,
  displayOrder: 0,
  published: true,
  startDate: null,
  endDate: null,
  ...change,
});

describe('HomeSliderService', () => {
  const sliders = { findShowing: vi.fn<HomeSliderRepository['findShowing']>() };
  const links = {
    visibleSeNames: vi.fn<SliderLinkResolver['visibleSeNames']>(),
  };
  const appLanding = {
    showHomepageSlider: true,
    sliderAutoPlay: false,
    sliderAutoPlayTimeout: 8,
  };
  const settings = { getSettings: vi.fn() };
  const service = new HomeSliderService(
    sliders as unknown as HomeSliderRepository,
    links as unknown as SliderLinkResolver,
    settings as unknown as SettingsService,
  );
  const now = new Date('2026-12-05T12:00:00Z');

  beforeEach(() => {
    vi.resetAllMocks();
    settings.getSettings.mockResolvedValue({ appLanding });
    links.visibleSeNames.mockResolvedValue(new Map());
  });

  it('shows no slides while the slider is off', async () => {
    settings.getSettings.mockResolvedValue({
      appLanding: { ...appLanding, showHomepageSlider: false },
    });

    await expect(service.showing(now)).resolves.toEqual({
      Data: {
        IsEnabled: false,
        AutoPlay: false,
        AutoPlayTimeout: 8,
        Sliders: [],
      },
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    });
    expect(sliders.findShowing).not.toHaveBeenCalled();
  });

  it('leaves out slides to hidden items, and shows at most 20', async () => {
    sliders.findShowing.mockResolvedValue([
      slide(1, { linkType: SliderLinkType.Product, entityId: 1001 }),
      slide(2, { linkType: SliderLinkType.Topic, entityId: 7 }),
      ...Array.from({ length: 30 }, (_, i) => slide(10 + i)),
    ]);
    links.visibleSeNames.mockResolvedValue(new Map([['Topic:7', 'about-us']]));

    const { Data } = await service.showing(now);

    expect(sliders.findShowing).toHaveBeenCalledWith(now, MAX_SHOWN_SLIDES * 2);
    expect(Data.Sliders).toHaveLength(MAX_SHOWN_SLIDES);
    expect(Data.Sliders[0]).toEqual({
      Id: 2,
      PictureUrl: 'https://cdn.test/2.jpg',
      MobilePictureUrl: 'https://cdn.test/2.jpg',
      Title: null,
      LinkType: SliderLinkType.Topic,
      EntityId: 7,
      SeName: 'about-us',
      Url: null,
    });
  });
});
