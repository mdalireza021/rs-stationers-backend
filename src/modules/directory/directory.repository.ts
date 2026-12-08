import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type ClientSession,
  type Model,
  mongo,
  type QueryFilter,
} from 'mongoose';
import { escapeRegex } from '../../common/utils/regex.util.js';
import { type Page, type PageRequest, skipOf } from '../../common/paging.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { City } from './schemas/city.schema.js';
import { District } from './schemas/district.schema.js';

const DISPLAY_ORDER = { displayOrder: 1, name: 1 } as const;
const DUPLICATE_KEY_ERROR = 11000;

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

/** MongoDB access for districts and cities. Returns plain objects. */
@Injectable()
export class DirectoryRepository {
  constructor(
    @InjectModel(District.name) private readonly districts: Model<District>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    private readonly ids: IdSequenceService,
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

  /** The published cities among `cityIds`, in no particular order. */
  findPublishedCitiesByIds(cityIds: readonly number[]): Promise<City[]> {
    if (cityIds.length === 0) return Promise.resolve([]);
    return this.cities
      .find({ cityId: { $in: [...cityIds] }, published: true })
      .lean<City[]>()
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

  /** A page of districts, published or not, in display order. */
  async findDistrictPage(
    query: DistrictQuery,
    page: PageRequest,
  ): Promise<Page<District>> {
    const filter: QueryFilter<District> = {};
    if (query.text) {
      filter.name = { $regex: escapeRegex(query.text), $options: 'i' };
    }
    if (query.published !== undefined) filter.published = query.published;
    const [items, totalCount] = await Promise.all([
      this.districts
        .find(filter)
        .sort({ ...DISPLAY_ORDER, districtId: 1 })
        .skip(skipOf(page))
        .limit(page.pageSize)
        .lean<District[]>()
        .exec(),
      this.districts.countDocuments(filter).exec(),
    ]);
    return { items, totalCount };
  }

  /** A district, published or not. */
  findDistrict(districtId: number): Promise<District | null> {
    return this.districts.findOne({ districtId }).lean<District>().exec();
  }

  /** How many cities each district has, published or not. */
  async countCitiesByDistrict(
    districtIds: readonly number[],
  ): Promise<Map<number, number>> {
    if (districtIds.length === 0) return new Map();
    const counts = await this.cities
      .aggregate<{ _id: number; count: number }>([
        { $match: { districtId: { $in: [...districtIds] } } },
        { $group: { _id: '$districtId', count: { $sum: 1 } } },
      ])
      .exec();
    return new Map(counts.map(({ _id, count }) => [_id, count]));
  }

  /** Every city of a district, published or not, in display order. */
  findCities(districtId: number): Promise<City[]> {
    return this.cities
      .find({ districtId })
      .sort({ ...DISPLAY_ORDER, cityId: 1 })
      .lean<City[]>()
      .exec();
  }

  /** A city, published or not. */
  findCity(cityId: number): Promise<City | null> {
    return this.cities.findOne({ cityId }).lean<City>().exec();
  }

  /** Every district, published or not, in display order. */
  findAllDistricts(): Promise<District[]> {
    return this.districts
      .find()
      .sort({ ...DISPLAY_ORDER, districtId: 1 })
      .lean<District[]>()
      .exec();
  }

  /** Every city of every district, published or not, in display order. */
  findAllCities(): Promise<City[]> {
    return this.cities
      .find()
      .sort({ ...DISPLAY_ORDER, cityId: 1 })
      .lean<City[]>()
      .exec();
  }

  /**
   * Saves places whose ids are already reserved, within a transaction.
   * @throws DuplicatePlaceNameError when one of the names was taken meanwhile.
   */
  async insertPlaces(
    districts: readonly District[],
    cities: readonly City[],
    session: ClientSession,
  ): Promise<void> {
    try {
      if (districts.length > 0) {
        await this.districts.insertMany([...districts], { session });
      }
      if (cities.length > 0) {
        await this.cities.insertMany([...cities], { session });
      }
    } catch (error) {
      if (
        error instanceof mongo.MongoServerError &&
        error.code === DUPLICATE_KEY_ERROR
      ) {
        throw new DuplicatePlaceNameError('of an imported place');
      }
      throw error;
    }
  }

  /** @throws DuplicatePlaceNameError when another district has the name. */
  async createDistrict(input: PlaceInput): Promise<District> {
    const districtId = await this.ids.next(ID_SEQUENCES.DISTRICT);
    try {
      const created = await this.districts.create({ districtId, ...input });
      return created.toObject<District>();
    } catch (error) {
      throw duplicateNameOr(error, input.name);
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
    try {
      return await this.districts
        .findOneAndUpdate(
          { districtId },
          { $set: input },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<District>()
        .exec();
    } catch (error) {
      throw duplicateNameOr(error, input.name);
    }
  }

  /**
   * Deletes the district only while it is unpublished, so a district
   * published again meanwhile stays. Returns whether one was deleted.
   */
  async deleteUnpublishedDistrict(districtId: number): Promise<boolean> {
    const result = await this.districts
      .deleteOne({ districtId, published: false })
      .exec();
    return result.deletedCount > 0;
  }

  /** @throws DuplicatePlaceNameError when another city of the district has the name. */
  async createCity(districtId: number, input: PlaceInput): Promise<City> {
    const cityId = await this.ids.next(ID_SEQUENCES.CITY);
    try {
      const created = await this.cities.create({
        cityId,
        districtId,
        ...input,
      });
      return created.toObject<City>();
    } catch (error) {
      throw duplicateNameOr(error, input.name);
    }
  }

  /**
   * Replaces the city's name, publishing and display order; it stays in its
   * district. Returns null when there is no such city.
   * @throws DuplicatePlaceNameError when another city of the district has the name.
   */
  async updateCity(cityId: number, input: PlaceInput): Promise<City | null> {
    try {
      return await this.cities
        .findOneAndUpdate(
          { cityId },
          { $set: input },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<City>()
        .exec();
    } catch (error) {
      throw duplicateNameOr(error, input.name);
    }
  }

  /** As `deleteUnpublishedDistrict`, for a city. */
  async deleteUnpublishedCity(cityId: number): Promise<boolean> {
    const result = await this.cities
      .deleteOne({ cityId, published: false })
      .exec();
    return result.deletedCount > 0;
  }
}

function duplicateNameOr(error: unknown, name: string): unknown {
  return isDuplicateKeyOn(error, 'name')
    ? new DuplicatePlaceNameError(name)
    : error;
}
