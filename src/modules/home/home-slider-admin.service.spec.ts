import { BadRequestException } from '@nestjs/common';
import { SliderLinkType } from './home-slider-link.js';
import { HomeSliderAdminService } from './home-slider-admin.service.js';
import type { HomeSliderRepository } from './home-slider.repository.js';
import type { SliderLinkResolver } from './slider-link-resolver.js';

describe('HomeSliderAdminService', () => {
  const sliders = { create: vi.fn(), replace: vi.fn() };
  const links = { missingTarget: vi.fn() };
  const service = new HomeSliderAdminService(
    sliders as unknown as HomeSliderRepository,
    links as unknown as SliderLinkResolver,
  );

  beforeEach(() => vi.resetAllMocks());

  it('checks the item exists only once the link fits its type', async () => {
    await expect(
      service.create({
        pictureUrl: 'https://cdn.test/a.jpg',
        linkType: SliderLinkType.Product,
      }),
    ).rejects.toMatchObject({
      response: { errors: ['entityId is required for a Product link'] },
    });
    expect(links.missingTarget).not.toHaveBeenCalled();

    links.missingTarget.mockResolvedValue('entityId: there is no product 9');
    await expect(
      service.create({
        pictureUrl: 'https://cdn.test/a.jpg',
        linkType: SliderLinkType.Product,
        entityId: 9,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(sliders.create).not.toHaveBeenCalled();
  });

  it('saves the form with its defaults', async () => {
    links.missingTarget.mockResolvedValue(null);
    sliders.create.mockImplementation((input: object) =>
      Promise.resolve({ ...input, sliderId: 3 }),
    );

    await service.create({ pictureUrl: 'https://cdn.test/a.jpg' });

    expect(sliders.create).toHaveBeenCalledWith({
      pictureUrl: 'https://cdn.test/a.jpg',
      mobilePictureUrl: null,
      title: null,
      linkType: SliderLinkType.None,
      entityId: null,
      url: null,
      displayOrder: 0,
      published: true,
      startDate: null,
      endDate: null,
    });
  });
});
