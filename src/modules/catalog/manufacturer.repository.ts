import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Manufacturer } from './schemas/manufacturer.schema.js';

/**
 * MongoDB access for brands. Returns plain objects, not documents, with
 * schema defaults filled in (see ProductRepository).
 */
@Injectable()
export class ManufacturerRepository {
  constructor(
    @InjectModel(Manufacturer.name)
    private readonly manufacturers: Model<Manufacturer>,
  ) {}

  /** The published brands among these ids, in display order. */
  async findPublishedByIds(ids: readonly number[]): Promise<Manufacturer[]> {
    if (ids.length === 0) return [];
    const manufacturers = await this.manufacturers
      .find({ manufacturerId: { $in: ids }, published: true })
      .sort({ displayOrder: 1, name: 1 })
      .exec();
    return manufacturers.map((manufacturer) =>
      manufacturer.toObject<Manufacturer>(),
    );
  }
}
