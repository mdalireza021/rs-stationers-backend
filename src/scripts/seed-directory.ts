import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { inArray } from 'drizzle-orm';
import { AppModule } from '../app.module.js';
import { DATABASE } from '../database/database.constants.js';
import type { Database } from '../database/database.module.js';
import { isUniqueViolation } from '../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../database/id-sequence.service.js';
import { cities, districts } from '../database/schema/directory.js';
import { SEED_CITIES, SEED_DISTRICTS } from './data/bangladesh-directory.js';

/**
 * Inserts the starter districts and cities that are missing. Never changes or
 * removes existing ones, so it is safe against production and safe to re-run:
 * `npm run build && npm run db:seed:directory`.
 */
async function seedDirectory(): Promise<void> {
  const logger = new Logger('SeedDirectory');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const db = app.get<Database>(DATABASE, { strict: false });

    const districtResult = await insertMissing(
      db,
      districts,
      'districtId',
      SEED_DISTRICTS.map((d) => ({ ...d, published: true, displayOrder: 0 })),
    );
    const cityResult = await insertMissing(
      db,
      cities,
      'cityId',
      SEED_CITIES.map((c) => ({ ...c, published: true, displayOrder: 0 })),
    );

    // Ids handed out later must not collide with the seeded ones.
    const ids = app.get(IdSequenceService, { strict: false });
    await ids.ensureAtLeast(
      ID_SEQUENCES.DISTRICT,
      Math.max(...SEED_DISTRICTS.map((d) => d.districtId)),
    );
    await ids.ensureAtLeast(
      ID_SEQUENCES.CITY,
      Math.max(...SEED_CITIES.map((c) => c.cityId)),
    );

    logger.log(
      `Inserted ${districtResult.inserted} of ${SEED_DISTRICTS.length} districts and ${cityResult.inserted} of ${SEED_CITIES.length} cities; the rest already existed`,
    );
    const skipped = districtResult.nameTaken + cityResult.nameTaken;
    if (skipped > 0) {
      logger.warn(
        `Skipped ${districtResult.nameTaken} districts and ${cityResult.nameTaken} cities whose name an administrator already gave another place`,
      );
    }
  } finally {
    await app.close();
  }
}

type Place = typeof districts | typeof cities;

/**
 * Inserts the entries whose id is not there yet, leaving the existing rows as
 * they are. Entries whose name another place already has (one an
 * administrator added) are skipped and counted, and the others still go in.
 */
async function insertMissing(
  db: Database,
  table: Place,
  idField: 'districtId' | 'cityId',
  entries: readonly Record<string, unknown>[],
): Promise<{ inserted: number; nameTaken: number }> {
  const idColumn =
    idField === 'districtId' ? districts.districtId : cities.cityId;
  const existing = new Set(
    (
      await db
        .select({ id: idColumn })
        .from(table as typeof districts)
        .where(
          inArray(
            idColumn,
            entries.map((entry) => entry[idField] as number),
          ),
        )
    ).map((row) => row.id),
  );
  let inserted = 0;
  let nameTaken = 0;
  for (const entry of entries) {
    if (existing.has(entry[idField] as number)) continue;
    try {
      await db.insert(table).values(entry as never);
      inserted++;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      nameTaken++;
    }
  }
  return { inserted, nameTaken };
}

seedDirectory().catch((error: unknown) => {
  new Logger('SeedDirectory').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
