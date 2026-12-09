import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { settings } from '../../database/schema/system.js';
import {
  type SettingValues,
  STORE_SETTINGS_ID,
  type StoreSettingsRecord,
} from './schemas/store-settings.schema.js';

/** PostgreSQL access for the settings row. */
@Injectable()
export class SettingsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** The stored settings of every group, or null when none was ever saved. */
  async findSettings(): Promise<StoreSettingsRecord | null> {
    const [row] = await this.db
      .select({ values: settings.values })
      .from(settings)
      .where(eq(settings.id, STORE_SETTINGS_ID));
    return row?.values ?? null;
  }

  /**
   * Sets the given settings and leaves every other stored setting as it is,
   * creating the row on first use. The merge happens in the database, so two
   * admins saving different groups at once do not undo each other.
   */
  async saveSettings(values: Partial<SettingValues>): Promise<void> {
    await this.db
      .insert(settings)
      .values({ id: STORE_SETTINGS_ID, values })
      .onConflictDoUpdate({
        target: settings.id,
        set: {
          values: sql`${settings.values} || ${JSON.stringify(values)}::jsonb`,
        },
      });
  }
}
