import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  type SettingValues,
  STORE_SETTINGS_ID,
  StoreSettingsRecord,
} from './schemas/store-settings.schema.js';

/** MongoDB access for the settings document. */
@Injectable()
export class SettingsRepository {
  constructor(
    @InjectModel(StoreSettingsRecord.name)
    private readonly settings: Model<StoreSettingsRecord>,
  ) {}

  /** The stored settings of every group, or null when none was ever saved. */
  findSettings(): Promise<StoreSettingsRecord | null> {
    return this.settings
      .findById(STORE_SETTINGS_ID)
      .lean<StoreSettingsRecord>()
      .exec();
  }

  /**
   * Sets the given settings and leaves every other stored setting as it is,
   * creating the document on first use.
   */
  async saveSettings(values: Partial<SettingValues>): Promise<void> {
    await this.settings
      .updateOne(
        { _id: STORE_SETTINGS_ID },
        { $set: values },
        { upsert: true, runValidators: true },
      )
      .exec();
  }
}
