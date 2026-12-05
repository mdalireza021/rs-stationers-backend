import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AdminHomeSliderDto,
  HomeSliderFormDto,
} from './dto/admin-home-slider.dto.js';
import { sliderErrors, SliderLinkType } from './home-slider-link.js';
import {
  type HomeSliderInput,
  HomeSliderRepository,
} from './home-slider.repository.js';
import type { HomeSlider } from './schemas/home-slider.schema.js';
import { SliderLinkResolver } from './slider-link-resolver.js';

export const SLIDE_INVALID_MESSAGE = 'The slide is not valid';

const notFound = (sliderId: number): NotFoundException =>
  new NotFoundException({
    message: 'Slide not found',
    errors: [`There is no slide with id ${sliderId}`],
  });

const toInput = (form: HomeSliderFormDto): HomeSliderInput => ({
  pictureUrl: form.pictureUrl,
  mobilePictureUrl: form.mobilePictureUrl ?? null,
  title: form.title ?? null,
  linkType: form.linkType ?? SliderLinkType.None,
  entityId: form.entityId ?? null,
  url: form.url ?? null,
  displayOrder: form.displayOrder ?? 0,
  published: form.published ?? true,
  startDate: form.startDate ?? null,
  endDate: form.endDate ?? null,
});

export const toAdminHomeSliderDto = (
  slider: HomeSlider,
): AdminHomeSliderDto => ({
  sliderId: slider.sliderId,
  pictureUrl: slider.pictureUrl,
  // Fields a slide was saved without read as their defaults.
  mobilePictureUrl: slider.mobilePictureUrl ?? null,
  title: slider.title ?? null,
  linkType: slider.linkType ?? SliderLinkType.None,
  entityId: slider.entityId ?? null,
  url: slider.url ?? null,
  displayOrder: slider.displayOrder ?? 0,
  published: slider.published ?? true,
  startDate: slider.startDate ?? null,
  endDate: slider.endDate ?? null,
  updatedAt: slider.updatedAt ?? null,
});

/** The home page slides for administrators. */
@Injectable()
export class HomeSliderAdminService {
  constructor(
    private readonly sliders: HomeSliderRepository,
    private readonly links: SliderLinkResolver,
  ) {}

  /** Every slide, published or not, in display order. */
  async list(): Promise<AdminHomeSliderDto[]> {
    return (await this.sliders.findAll()).map(toAdminHomeSliderDto);
  }

  /** @throws NotFoundException when there is no such slide. */
  async get(sliderId: number): Promise<AdminHomeSliderDto> {
    const slider = await this.sliders.findById(sliderId);
    if (!slider) throw notFound(sliderId);
    return toAdminHomeSliderDto(slider);
  }

  /** @throws BadRequestException when the link or the dates do not fit. */
  async create(form: HomeSliderFormDto): Promise<AdminHomeSliderDto> {
    const input = await this.checked(form);
    return toAdminHomeSliderDto(await this.sliders.create(input));
  }

  /**
   * @throws NotFoundException when there is no such slide.
   * @throws BadRequestException when the link or the dates do not fit.
   */
  async update(
    sliderId: number,
    form: HomeSliderFormDto,
  ): Promise<AdminHomeSliderDto> {
    const input = await this.checked(form);
    const saved = await this.sliders.replace(sliderId, input);
    if (!saved) throw notFound(sliderId);
    return toAdminHomeSliderDto(saved);
  }

  /** @throws NotFoundException when there is no such slide. */
  async delete(sliderId: number): Promise<void> {
    if (!(await this.sliders.delete(sliderId))) throw notFound(sliderId);
  }

  /** The form as saved, once its link and dates fit and its item exists. */
  private async checked(form: HomeSliderFormDto): Promise<HomeSliderInput> {
    const input = toInput(form);
    const errors = sliderErrors(input, input);
    if (errors.length === 0) {
      const missing = await this.links.missingTarget(input);
      if (missing) errors.push(missing);
    }
    if (errors.length > 0) {
      throw new BadRequestException({ message: SLIDE_INVALID_MESSAGE, errors });
    }
    return input;
  }
}
