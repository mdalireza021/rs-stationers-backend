import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { DuplicateSeNameError, isDuplicateKeyOn } from './catalog.errors.js';
import { Manufacturer } from './schemas/manufacturer.schema.js';
import { seNameFamily } from './se-name.js';

/** What an administrator sets on a brand. */
export type ManufacturerInput = Omit<
  Manufacturer,
  'manufacturerId' | 'deleted' | 'createdAt' | 'updatedAt'
>;

const NOT_DELETED = { deleted: { $ne: true } };
const VISIBLE = { published: true, ...NOT_DELETED };
const DISPLAY_ORDER = { displayOrder: 1, name: 1, manufacturerId: 1 } as const;

/**
 * MongoDB access for brands. Returns plain objects, not documents, with
 * schema defaults filled in (see ProductRepository). Deleted brands are never
 * returned.
 */
@Injectable()
export class ManufacturerRepository {
  constructor(
    @InjectModel(Manufacturer.name)
    private readonly manufacturers: Model<Manufacturer>,
    private readonly ids: IdSequenceService,
  ) {}

  /** The published brands, in display order. */
  async findPublished(): Promise<Manufacturer[]> {
    return this.toObjects(
      await this.manufacturers.find(VISIBLE).sort(DISPLAY_ORDER).exec(),
    );
  }

  /** The brand with this id, or null when there is none or it is hidden. */
  async findPublishedById(
    manufacturerId: number,
  ): Promise<Manufacturer | null> {
    const manufacturer = await this.manufacturers
      .findOne({ manufacturerId, ...VISIBLE })
      .exec();
    return manufacturer ? manufacturer.toObject<Manufacturer>() : null;
  }

  /** The published brands among these ids, in display order. */
  async findPublishedByIds(ids: readonly number[]): Promise<Manufacturer[]> {
    if (ids.length === 0) return [];
    return this.toObjects(
      await this.manufacturers
        .find({ manufacturerId: { $in: [...ids] }, ...VISIBLE })
        .sort(DISPLAY_ORDER)
        .exec(),
    );
  }

  /** Every brand, published or not, in display order. */
  async findAll(): Promise<Manufacturer[]> {
    return this.toObjects(
      await this.manufacturers.find(NOT_DELETED).sort(DISPLAY_ORDER).exec(),
    );
  }

  /**
   * The ids and seNames of the brands, deleted ones included (they keep
   * their seName), whose seName is `base` or `base-<n>`.
   */
  async findSeNameFamily(
    base: string,
  ): Promise<{ id: number; seName: string }[]> {
    const found = await this.manufacturers
      .find({ seName: seNameFamily(base) })
      .select({ manufacturerId: 1, seName: 1 })
      .lean<Pick<Manufacturer, 'manufacturerId' | 'seName'>[]>()
      .exec();
    return found.map((item) => ({
      id: item.manufacturerId,
      seName: item.seName,
    }));
  }

  async findById(manufacturerId: number): Promise<Manufacturer | null> {
    const manufacturer = await this.manufacturers
      .findOne({ manufacturerId, ...NOT_DELETED })
      .exec();
    return manufacturer ? manufacturer.toObject<Manufacturer>() : null;
  }

  /** @throws DuplicateSeNameError when another brand uses the seName. */
  async create(input: ManufacturerInput): Promise<Manufacturer> {
    const manufacturerId = await this.ids.next(ID_SEQUENCES.MANUFACTURER);
    try {
      const created = await this.manufacturers.create({
        ...input,
        manufacturerId,
      });
      return created.toObject<Manufacturer>();
    } catch (error) {
      throw this.duplicateOr(error, input.seName);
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
    try {
      const updated = await this.manufacturers
        .findOneAndUpdate(
          { manufacturerId, ...NOT_DELETED },
          { $set: input },
          { returnDocument: 'after', runValidators: true },
        )
        .exec();
      return updated ? updated.toObject<Manufacturer>() : null;
    } catch (error) {
      throw this.duplicateOr(error, input.seName);
    }
  }

  /** Soft-deletes the brand; false when there is no such brand. */
  async softDelete(manufacturerId: number): Promise<boolean> {
    const result = await this.manufacturers
      .updateOne(
        { manufacturerId, ...NOT_DELETED },
        { $set: { deleted: true } },
      )
      .exec();
    return result.matchedCount > 0;
  }

  private toObjects(manufacturers: { toObject<T>(): T }[]): Manufacturer[] {
    return manufacturers.map((manufacturer) =>
      manufacturer.toObject<Manufacturer>(),
    );
  }

  private duplicateOr(error: unknown, seName: string): unknown {
    return isDuplicateKeyOn(error, 'seName')
      ? new DuplicateSeNameError(seName)
      : error;
  }
}
