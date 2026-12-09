import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { manufacturers } from '../../database/schema/catalog.js';
import { DuplicateSeNameError, isDuplicateKeyOn } from './catalog.errors.js';
import type { Manufacturer } from './schemas/manufacturer.schema.js';
import { seNameFamily } from './se-name.js';

/** What an administrator sets on a brand. */
export type ManufacturerInput = Omit<
  Manufacturer,
  'manufacturerId' | 'deleted' | 'createdAt' | 'updatedAt'
>;

const NOT_DELETED = eq(manufacturers.deleted, false);
const VISIBLE = and(eq(manufacturers.published, true), NOT_DELETED);
const DISPLAY_ORDER = [
  asc(manufacturers.displayOrder),
  asc(manufacturers.name),
  asc(manufacturers.manufacturerId),
];

/** Names the unique index on `se_name`, for duplicate detection. */
export const MANUFACTURER_SE_NAME_UNIQUE = 'manufacturers_se_name_uq';

const normalize = (input: ManufacturerInput): ManufacturerInput => ({
  ...input,
  name: input.name.trim(),
  seName: input.seName.trim().toLowerCase(),
});

/** PostgreSQL access for brands. Deleted brands are never returned. */
@Injectable()
export class ManufacturerRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly ids: IdSequenceService,
  ) {}

  /** The published brands, in display order. */
  async findPublished(): Promise<Manufacturer[]> {
    return this.db
      .select()
      .from(manufacturers)
      .where(VISIBLE)
      .orderBy(...DISPLAY_ORDER);
  }

  /** The brand with this id, or null when there is none or it is hidden. */
  async findPublishedById(
    manufacturerId: number,
  ): Promise<Manufacturer | null> {
    const [manufacturer] = await this.db
      .select()
      .from(manufacturers)
      .where(and(eq(manufacturers.manufacturerId, manufacturerId), VISIBLE));
    return manufacturer ?? null;
  }

  /** The published brands among these ids, in display order. */
  async findPublishedByIds(ids: readonly number[]): Promise<Manufacturer[]> {
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(manufacturers)
      .where(and(inArray(manufacturers.manufacturerId, [...ids]), VISIBLE))
      .orderBy(...DISPLAY_ORDER);
  }

  /** Every brand, published or not, in display order. */
  async findAll(): Promise<Manufacturer[]> {
    return this.db
      .select()
      .from(manufacturers)
      .where(NOT_DELETED)
      .orderBy(...DISPLAY_ORDER);
  }

  /**
   * The ids and seNames of the brands, deleted ones included (they keep
   * their seName), whose seName is `base` or `base-<n>`.
   */
  async findSeNameFamily(
    base: string,
  ): Promise<{ id: number; seName: string }[]> {
    return this.db
      .select({
        id: manufacturers.manufacturerId,
        seName: manufacturers.seName,
      })
      .from(manufacturers)
      .where(sql`${manufacturers.seName} ~ ${seNameFamily(base).source}`);
  }

  async findById(manufacturerId: number): Promise<Manufacturer | null> {
    const [manufacturer] = await this.db
      .select()
      .from(manufacturers)
      .where(
        and(eq(manufacturers.manufacturerId, manufacturerId), NOT_DELETED),
      );
    return manufacturer ?? null;
  }

  /** @throws DuplicateSeNameError when another brand uses the seName. */
  async create(input: ManufacturerInput): Promise<Manufacturer> {
    const manufacturerId = await this.ids.next(ID_SEQUENCES.MANUFACTURER);
    const values = normalize(input);
    try {
      const [created] = await this.db
        .insert(manufacturers)
        .values({ ...values, manufacturerId })
        .returning();
      return created;
    } catch (error) {
      throw this.duplicateOr(error, values.seName);
    }
  }

  /**
   * Replaces what an administrator sets; null when there is no such brand.
   * @throws DuplicateSeNameError when another brand uses the seName.
   */
  async update(
    manufacturerId: number,
    input: ManufacturerInput,
  ): Promise<Manufacturer | null> {
    const values = normalize(input);
    try {
      const [updated] = await this.db
        .update(manufacturers)
        .set(values)
        .where(
          and(eq(manufacturers.manufacturerId, manufacturerId), NOT_DELETED),
        )
        .returning();
      return updated ?? null;
    } catch (error) {
      throw this.duplicateOr(error, values.seName);
    }
  }

  /** Soft-deletes the brand; false when there is no such brand. */
  async softDelete(manufacturerId: number): Promise<boolean> {
    const updated = await this.db
      .update(manufacturers)
      .set({ deleted: true })
      .where(and(eq(manufacturers.manufacturerId, manufacturerId), NOT_DELETED))
      .returning({ id: manufacturers.manufacturerId });
    return updated.length > 0;
  }

  private duplicateOr(error: unknown, seName: string): unknown {
    return isDuplicateKeyOn(error, MANUFACTURER_SE_NAME_UNIQUE)
      ? new DuplicateSeNameError(seName)
      : error;
  }
}
