import { Injectable } from '@nestjs/common';
import { SettingsRepository } from './settings.repository.js';
import {
  STORE_SETTING_KEYS,
  type StoreSettings,
  withDefaults,
} from './store-settings.js';

/** Reads and saves the store settings. Never cached: see `StoreSettings`. */
@Injectable()
export class SettingsService {
  constructor(private readonly repository: SettingsRepository) {}

  /** The current settings, with defaults for any never saved. */
  async getStoreSettings(): Promise<StoreSettings> {
    return withDefaults(await this.repository.findStoreSettings());
  }

  /** Replaces every store setting and returns what is now in effect. */
  async updateStoreSettings(values: StoreSettings): Promise<StoreSettings> {
    // Only the known settings, in a fixed order, whatever object was passed.
    const settings = Object.fromEntries(
      STORE_SETTING_KEYS.map((key) => [key, values[key]]),
    ) as unknown as StoreSettings;
    await this.repository.saveStoreSettings(settings);
    return settings;
  }
}
