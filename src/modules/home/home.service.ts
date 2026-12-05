import { Injectable } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import type { ProductOverviewListResponseDto } from '../catalog/dto/product-overview.dto.js';
import { SettingsService } from '../settings/settings.service.js';
import type { AppLandingSettingsResponseDto } from './dto/app-landing-settings.dto.js';
import { toAppLandingSettings } from './home.constants.js';

@Injectable()
export class HomeService {
  constructor(
    private readonly catalog: CatalogService,
    private readonly settings: SettingsService,
  ) {}

  /** The featured products, as nopCommerce's home page products. */
  async getFeaturedProducts(): Promise<ProductOverviewListResponseDto> {
    return {
      Data: await this.catalog.featuredProducts(),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Landing settings in the mobile app's `Data` / `Message` / `ErrorList`
   * envelope, from the storefront and app landing settings an administrator
   * saved (defaults for any never saved).
   */
  async getAppLandingSettings(): Promise<AppLandingSettingsResponseDto> {
    const { storefront, appLanding } = await this.settings.getSettings();
    return {
      Data: toAppLandingSettings(storefront, appLanding),
      Message: '',
      ErrorList: [''],
    };
  }
}
