import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, ilike, inArray, type SQL } from 'drizzle-orm';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { containsPattern } from '../../common/utils/like.util.js';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  isDuplicateKeyOn,
  isUniqueViolation,
} from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { cities, districts } from '../../database/schema/directory.js';
import type { Transaction } from '../../database/transaction-runner.js';
import type { City } from './schemas/city.schema.js';
import type { District } from './schemas/district.schema.js';

/** Names of the case-insensitive unique indexes on place names. */
export const DISTRICT_NAME_UNIQUE = 'districts_name_uq';
export const CITY_NAME_UNIQUE = 'cities_district_name_uq';

const DISTRICT_ORDER = [
  asc(districts.displayOrder),
  asc(districts.name),
  asc(districts.districtId),
];
const CITY_ORDER = [
  asc(cities.displayOrder),
  asc(cities.name),
  asc(cities.cityId),
];

/** What an administrator saves of a district or a city. */
export interface PlaceInput {
  name: string;
  published: boolean;
  displayOrder: number;
}

/** Filters of the admin district list. */
export interface DistrictQuery {
  /** Part of the name, any case. */
  text?: string;
  published?: boolean;
}

/** Another district, or another city of the district, has the name. */
export class DuplicatePlaceNameError extends Error {
  constructor(readonly name: string) {
    super(`The name ${name} is taken`);
  }
}

const trimmed = (input: PlaceInput): PlaceInput => ({
  ...input,
  name: input.name.trim(),
});

/** PostgreSQL access for districts and cities. */
@Injectable()
export class DirectoryRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** Every published district, in display order, then by name. */
  findPublishedDistricts(): Promise<District[]> {
    return this.db
      .select()
      .from(districts)
      .where(eq(districts.published, true))
      .orderBy(...DISTRICT_ORDER);
  }

  async findPublishedDistrict(districtId: number): Promise<District | null> {
    const [district] = await this.db
      .select()
      .from(districts)
      .where(
        and(
          eq(districts.districtId, districtId),
          eq(districts.published, true),
        ),
      );
    return district ?? null;
  }

  /** The published cities among `cityIds`, in no particular order. */
  async findPublishedCitiesByIds(cityIds: readonly number[]): Promise<City[]> {
    if (cityIds.length === 0) return [];
    return this.db
      .select()
      .from(cities)
      .where(
        and(inArray(cities.cityId, [...cityIds]), eq(cities.published, true)),
      );
  }

  /** The published cities of a district, in display order, then by name. */
  findPublishedCities(districtId: number): Promise<City[]> {
    return this.db
      .select()
      .from(cities)
      .where(and(eq(cities.districtId, districtId), eq(cities.published, true)))
      .orderBy(...CITY_ORDER);
  }

  /** A page of districts, published or not, in display order. */
  async findDistrictPage(
    query: DistrictQuery,
    page: PageRequest,
  ): Promise<Page<District>> {
    const filters: SQL[] = [];
    if (query.text)
      filters.push(ilike(districts.name, containsPattern(query.text)));
    if (query.published !== undefined) {
      filters.push(eq(districts.published, query.published));
    }
    const where = and(...filters);
    const [items, [total]] = await Promise.all([
      this.db
        .select()
        .from(districts)
        .where(where)
        .orderBy(...DISTRICT_ORDER)
        .offset(skipOf(page))
        .limit(page.pageSize),
      this.db.select({ value: count() }).from(districts).where(where),
    ]);
    return { items, totalCount: total.value };
  }

  /** A district, published or not. */
  async findDistrict(districtId: number): Promise<District | null> {
    const [district] = await this.db
      .select()
      .from(districts)
      .where(eq(districts.districtId, districtId));
    return district ?? null;
  }

  /** How many cities each district has, published or not. */
  async countCitiesByDistrict(
    districtIds: readonly number[],
  ): Promise<Map<number, number>> {
    if (districtIds.length === 0) return new Map();
    const counts = await this.db
      .select({ districtId: cities.districtId, value: count() })
      .from(cities)
      .where(inArray(cities.districtId, [...districtIds]))
      .groupBy(cities.districtId);
    return new Map(counts.map(({ districtId, value }) => [districtId, value]));
  }

  /** Every city of a district, published or not, in display order. */
  findCities(districtId: number): Promise<City[]> {
    return this.db
      .select()
      .from(cities)
      .where(eq(cities.districtId, districtId))
      .orderBy(...CITY_ORDER);
  }

  /** A city, published or not. */
  async findCity(cityId: number): Promise<City | null> {
    const [city] = await this.db
      .select()
      .from(cities)
      .where(eq(cities.cityId, cityId));
    return city ?? null;
  }

  /** Every district, published or not, in display order. */
  findAllDistricts(): Promise<District[]> {
    return this.db
      .select()
      .from(districts)
      .orderBy(...DISTRICT_ORDER);
  }

  /** Every city of every district, published or not, in display order. */
  findAllCities(): Promise<City[]> {
    return this.db
      .select()
      .from(cities)
      .orderBy(...CITY_ORDER);
  }

  /**
   * Saves places whose ids are already reserved, within a transaction.
   * @throws DuplicatePlaceNameError when one of the names was taken meanwhile.
   */
  async insertPlaces(
    newDistricts: readonly District[],
    newCities: readonly City[],
    tx: Transaction,
  ): Promise<void> {
    try {
      if (newDistricts.length > 0) {
        await tx.insert(districts).values([...newDistricts]);
      }
      if (newCities.length > 0) {
        await tx.insert(cities).values([...newCities]);
      }
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DuplicatePlaceNameError('of an imported place');
      }
      throw error;
    }
  }

  /** @throws DuplicatePlaceNameError when another district has the name. */
  async createDistrict(input: PlaceInput): Promise<District> {
    const districtId = await this.ids.next(ID_SEQUENCES.DISTRICT);
    const values = trimmed(input);
    try {
      const [created] = await this.db
        .insert(districts)
        .values({ districtId, ...values })
        .returning();
      return created;
    } catch (error) {
      throw duplicateNameOr(error, DISTRICT_NAME_UNIQUE, values.name);
    }
  }

  /**
   * Replaces the district's name, publishing and display order. Returns
   * null when there is no such district.
   * @throws DuplicatePlaceNameError when another district has the name.
   */
  async updateDistrict(
    districtId: number,
    input: PlaceInput,
  ): Promise<District | null> {
    const values = trimmed(input);
    try {
      const [updated] = await this.db
        .update(districts)
        .set(values)
        .where(eq(districts.districtId, districtId))
        .returning();
      return updated ?? null;
    } catch (error) {
      throw duplicateNameOr(error, DISTRICT_NAME_UNIQUE, values.name);
    }
  }

  /**
   * Deletes the district only while it is unpublished, so a district
   * published again meanwhile stays. Returns whether one was deleted.
   */
  async deleteUnpublishedDistrict(districtId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(districts)
      .where(
        and(
          eq(districts.districtId, districtId),
          eq(districts.published, false),
        ),
      )
      .returning({ id: districts.districtId });
    return deleted.length > 0;
  }

  /** @throws DuplicatePlaceNameError when another city of the district has the name. */
  async createCity(districtId: number, input: PlaceInput): Promise<City> {
    const cityId = await this.ids.next(ID_SEQUENCES.CITY);
    const values = trimmed(input);
    try {
      const [created] = await this.db
        .insert(cities)
        .values({ cityId, districtId, ...values })
        .returning();
      return created;
    } catch (error) {
      throw duplicateNameOr(error, CITY_NAME_UNIQUE, values.name);
    }
  }

  /**
   * Replaces the city's name, publishing and display order; it stays in its
   * district. Returns null when there is no such city.
   * @throws DuplicatePlaceNameError when another city of the district has the name.
   */
  async updateCity(cityId: number, input: PlaceInput): Promise<City | null> {
    const values = trimmed(input);
    try {
      const [updated] = await this.db
        .update(cities)
        .set(values)
        .where(eq(cities.cityId, cityId))
        .returning();
      return updated ?? null;
    } catch (error) {
      throw duplicateNameOr(error, CITY_NAME_UNIQUE, values.name);
    }
  }

  /** As `deleteUnpublishedDistrict`, for a city. */
  async deleteUnpublishedCity(cityId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(cities)
      .where(and(eq(cities.cityId, cityId), eq(cities.published, false)))
      .returning({ id: cities.cityId });
    return deleted.length > 0;
  }
}

function duplicateNameOr(
  error: unknown,
  constraint: string,
  name: string,
): unknown {
  return isDuplicateKeyOn(error, constraint)
    ? new DuplicatePlaceNameError(name)
    : error;
}
