import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { City } from './schemas/city.schema.js';
import { District } from './schemas/district.schema.js';

const DISPLAY_ORDER = { displayOrder: 1, name: 1 } as const;

/** MongoDB access for districts and cities. Returns plain objects. */
@Injectable()
export class DirectoryRepository {
  constructor(
    @InjectModel(District.name) private readonly districts: Model<District>,
    @InjectModel(City.name) private readonly cities: Model<City>,
  ) {}

  /** Every published district, in display order, then by name. */
  findPublishedDistricts(): Promise<District[]> {
    return this.districts
      .find({ published: true })
      .sort(DISPLAY_ORDER)
      .lean<District[]>()
      .exec();
  }

  findPublishedDistrict(districtId: number): Promise<District | null> {
    return this.districts
      .findOne({ districtId, published: true })
      .lean<District>()
      .exec();
  }

  /** The published cities of a district, in display order, then by name. */
  findPublishedCities(districtId: number): Promise<City[]> {
    return this.cities
      .find({ districtId, published: true })
      .sort(DISPLAY_ORDER)
      .lean<City[]>()
      .exec();
  }
}
