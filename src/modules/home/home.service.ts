import { Injectable } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import type { ProductOverviewListResponseDto } from '../catalog/dto/product-overview.dto.js';
import type {
  AppLandingSettingsDto,
  AppLandingSettingsResponseDto,
} from './dto/app-landing-settings.dto.js';
import { DEFAULT_APP_LANDING_SETTINGS } from './home.constants.js';

@Injectable()
export class HomeService {
  constructor(private readonly catalog: CatalogService) {}

  /** The featured products, as nopCommerce's home page products. */
  async getFeaturedProducts(): Promise<ProductOverviewListResponseDto> {
    return {
      Data: await this.catalog.featuredProducts(),
      Message: '',
      ErrorList: [''],
    };
  }

  /** Landing settings in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
  async getAppLandingSettings(): Promise<AppLandingSettingsResponseDto> {
    return {
      Data: await this.loadAppLandingSettings(),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Source of the settings. Returns the defaults for now; replace with a
   * MongoDB lookup (falling back to the defaults) once settings are stored.
   */
  private loadAppLandingSettings(): Promise<AppLandingSettingsDto> {
    return Promise.resolve(structuredClone(DEFAULT_APP_LANDING_SETTINGS));
  }
}
