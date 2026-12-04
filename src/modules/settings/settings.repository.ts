import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  STORE_SETTINGS_ID,
  StoreSettingsRecord,
} from './schemas/store-settings.schema.js';
import type { StoreSettings } from './store-settings.js';

/** MongoDB access for the store settings document. */
@Injectable()
export class SettingsRepository {
  constructor(
    @InjectModel(StoreSettingsRecord.name)
    private readonly settings: Model<StoreSettingsRecord>,
  ) {}

  /** The stored settings, or null when they were never saved. */
  findStoreSettings(): Promise<StoreSettingsRecord | null> {
    return this.settings
      .findById(STORE_SETTINGS_ID)
      .lean<StoreSettingsRecord>()
      .exec();
  }

  /** Saves every store setting, creating the document on first use. */
  async saveStoreSettings(values: StoreSettings): Promise<void> {
    await this.settings
      .updateOne(
        { _id: STORE_SETTINGS_ID },
        { $set: values },
        { upsert: true, runValidators: true },
      )
      .exec();
  }
}
