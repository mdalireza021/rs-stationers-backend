import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AppModule } from '../app.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../database/id-sequence.service.js';
import { City } from '../modules/directory/schemas/city.schema.js';
import { District } from '../modules/directory/schemas/district.schema.js';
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
    const model = <T>(name: string) =>
      app.get<Model<T>>(getModelToken(name), { strict: false });
    const districts = model<District>(District.name);
    const cities = model<City>(City.name);

    const insertedDistricts = await insertMissing(
      districts,
      SEED_DISTRICTS.map((d) => ({
        filter: { districtId: d.districtId },
        doc: { ...d, published: true, displayOrder: 0 },
      })),
    );
    const insertedCities = await insertMissing(
      cities,
      SEED_CITIES.map((c) => ({
        filter: { cityId: c.cityId },
        doc: { ...c, published: true, displayOrder: 0 },
      })),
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
      `Inserted ${insertedDistricts} of ${SEED_DISTRICTS.length} districts and ${insertedCities} of ${SEED_CITIES.length} cities; the rest already existed`,
    );
  } finally {
    await app.close();
  }
}

/** Upserts with `$setOnInsert` only, so existing documents stay as they are. */
async function insertMissing<T>(
  model: Model<T>,
  entries: { filter: object; doc: object }[],
): Promise<number> {
  const result = await model.bulkWrite(
    entries.map(({ filter, doc }) => ({
      updateOne: {
        filter,
        update: { $setOnInsert: doc },
        upsert: true,
      },
    })),
  );
  return result.upsertedCount;
}

seedDirectory().catch((error: unknown) => {
  new Logger('SeedDirectory').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
