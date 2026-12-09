import { Injectable } from '@nestjs/common';
import {
  ADDRESS_SETTINGS,
  type AddressSettings,
  APP_LANDING_SETTINGS,
  type AppLandingSettings,
  pickGroup,
  PUSH_SETTINGS,
  type PushSettings,
  readGroup,
  type SettingGroup,
  STOREFRONT_SETTINGS,
  type StorefrontSettings,
} from './setting-groups.js';
import { SettingsRepository } from './settings.repository.js';
import {
  type AllSettings,
  STORE_SETTINGS,
  type StoreSettings,
} from './store-settings.js';

/** Reads and saves the settings groups. Never cached: see `StoreSettings`. */
@Injectable()
export class SettingsService {
  constructor(private readonly repository: SettingsRepository) {}

  /** Every group, from one read, with defaults for any setting never saved. */
  async getSettings(): Promise<AllSettings> {
    const stored = await this.repository.findSettings();
    return {
      store: readGroup(STORE_SETTINGS, stored),
      storefront: readGroup(STOREFRONT_SETTINGS, stored),
      appLanding: readGroup(APP_LANDING_SETTINGS, stored),
    };
  }

  /** The current store settings, with defaults for any never saved. */
  getStoreSettings(): Promise<StoreSettings> {
    return this.read(STORE_SETTINGS);
  }

  /** What the storefront offers, with defaults for any never saved. */
  getStorefrontSettings(): Promise<StorefrontSettings> {
    return this.read(STOREFRONT_SETTINGS);
  }

  /** The app's landing settings, with defaults for any never saved. */
  getAppLandingSettings(): Promise<AppLandingSettings> {
    return this.read(APP_LANDING_SETTINGS);
  }

  /** The address form settings, with defaults for any never saved. */
  getAddressSettings(): Promise<AddressSettings> {
    return this.read(ADDRESS_SETTINGS);
  }

  /** Whether push notifications are on, with the default for never saved. */
  getPushSettings(): Promise<PushSettings> {
    return this.read(PUSH_SETTINGS);
  }

  /** Replaces every push setting and returns what is now in effect. */
  updatePushSettings(values: PushSettings): Promise<PushSettings> {
    return this.save(PUSH_SETTINGS, values);
  }

  /** Replaces every address setting and returns what is now in effect. */
  updateAddressSettings(values: AddressSettings): Promise<AddressSettings> {
    return this.save(ADDRESS_SETTINGS, values);
  }

  /** Replaces every store setting and returns what is now in effect. */
  updateStoreSettings(values: StoreSettings): Promise<StoreSettings> {
    return this.save(STORE_SETTINGS, values);
  }

  /** Replaces every storefront setting and returns what is now in effect. */
  updateStorefrontSettings(
    values: StorefrontSettings,
  ): Promise<StorefrontSettings> {
    return this.save(STOREFRONT_SETTINGS, values);
  }

  /** Replaces every app landing setting and returns what is now in effect. */
  updateAppLandingSettings(
    values: AppLandingSettings,
  ): Promise<AppLandingSettings> {
    return this.save(APP_LANDING_SETTINGS, values);
  }

  private async read<T extends object>(group: SettingGroup<T>): Promise<T> {
    return readGroup(group, await this.repository.findSettings());
  }

  /** Saves only the group's own settings, so other groups stay as they are. */
  private async save<T extends object>(
    group: SettingGroup<T>,
    values: T,
  ): Promise<T> {
    const settings = pickGroup(group, values);
    await this.repository.saveSettings(settings);
    return settings;
  }
}
