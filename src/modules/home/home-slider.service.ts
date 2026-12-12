import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { Injectable } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service.js';
import type {
  HomeSlideDto,
  HomeSlidersResponseDto,
} from './dto/home-slider.dto.js';
import { ENTITY_LINK_TYPES, SliderLinkType } from './home-slider-link.js';
import { HomeSliderRepository } from './home-slider.repository.js';
import type { HomeSlider } from './schemas/home-slider.schema.js';
import { linkKey, SliderLinkResolver } from './slider-link-resolver.js';

/** The most slides the home page shows. */
export const MAX_SHOWN_SLIDES = 20;

/** The home page slider for the site and the apps. */
@Injectable()
export class HomeSliderService {
  constructor(
    private readonly sliders: HomeSliderRepository,
    private readonly links: SliderLinkResolver,
    private readonly settings: SettingsService,
  ) {}

  /**
   * The slider's settings and the slides showing at `now`, in the mobile
   * app's envelope. Slides leading to hidden items are left out; none show
   * while the slider is off.
   */
  async showing(now: Date = new Date()): Promise<HomeSlidersResponseDto> {
    const { appLanding } = await this.settings.getSettings();
    const enabled = appLanding.showHomepageSlider;
    return {
      Data: {
        IsEnabled: enabled,
        AutoPlay: appLanding.sliderAutoPlay,
        AutoPlayTimeout: appLanding.sliderAutoPlayTimeout,
        Sliders: enabled ? await this.slides(now) : [],
      },
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  private async slides(now: Date): Promise<HomeSlideDto[]> {
    // Some more than shown, as slides to hidden items are left out.
    const showing = await this.sliders.findShowing(now, MAX_SHOWN_SLIDES * 2);
    const seNames = await this.links.visibleSeNames(showing);
    return showing
      .flatMap((slide) => {
        if (!ENTITY_LINK_TYPES.has(slide.linkType)) {
          return [toSlideDto(slide, null)];
        }
        const seName = seNames.get(linkKey(slide.linkType, slide.entityId!));
        return seName === undefined ? [] : [toSlideDto(slide, seName)];
      })
      .slice(0, MAX_SHOWN_SLIDES);
  }
}

const toSlideDto = (
  slide: HomeSlider,
  seName: string | null,
): HomeSlideDto => ({
  Id: slide.sliderId,
  PictureUrl: slide.pictureUrl,
  MobilePictureUrl: slide.mobilePictureUrl ?? slide.pictureUrl,
  // Fields a slide was saved without read as their defaults.
  Title: slide.title ?? null,
  LinkType: slide.linkType ?? SliderLinkType.None,
  EntityId: slide.entityId ?? null,
  SeName: seName,
  Url: slide.linkType === SliderLinkType.Url ? (slide.url ?? null) : null,
});
