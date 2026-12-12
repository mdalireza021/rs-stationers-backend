import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DirectoryRepository } from './directory.repository.js';
import type {
  DirectoryEntryDto,
  DirectoryListResponseDto,
} from './dto/directory-list.dto.js';
import type {
  AddressChoices,
  DirectoryNames,
} from './interfaces/address-choices.interface.js';
import type { City } from './schemas/city.schema.js';
import type { District } from './schemas/district.schema.js';

export const DISTRICT_NOT_FOUND_MESSAGE = 'District not found';

/** Districts and cities customers can pick for an address. */
@Injectable()
export class DirectoryService {
  constructor(private readonly directory: DirectoryRepository) {}

  /** Every published district, in the mobile app's envelope. */
  async listDistricts(): Promise<DirectoryListResponseDto> {
    const districts = await this.directory.findPublishedDistricts();
    return listResponse(districts.map(fromDistrict));
  }

  /**
   * The published cities of a published district, in the mobile app's envelope.
   * @throws NotFoundException when the district does not exist or is unpublished.
   */
  async listCities(districtId: number): Promise<DirectoryListResponseDto> {
    const district = await this.directory.findPublishedDistrict(districtId);
    if (!district) {
      throw new NotFoundException({
        message: DISTRICT_NOT_FOUND_MESSAGE,
        errors: [`There is no district with id ${districtId}`],
      });
    }
    const cities = await this.directory.findPublishedCities(districtId);
    return listResponse(cities.map(fromCity));
  }

  /**
   * Every published district, and the published cities of `districtId`
   * (none when it is null), for building and checking an address form.
   */
  async addressChoices(districtId: number | null): Promise<AddressChoices> {
    const [districts, cities] = await Promise.all([
      this.directory.findPublishedDistricts(),
      districtId === null
        ? Promise.resolve([])
        : this.directory.findPublishedCities(districtId),
    ]);
    return {
      districts: districts.map((d) => ({ id: d.districtId, name: d.name })),
      cities: cities.map((c) => ({ id: c.cityId, name: c.name })),
    };
  }

  /**
   * Names of the published districts, and of the published cities among
   * `cityIds`, to show saved addresses. Unpublished ones have no name.
   */
  async names(cityIds: readonly (number | null)[]): Promise<DirectoryNames> {
    const ids = [...new Set(cityIds.filter((id): id is number => id !== null))];
    const [districts, cities] = await Promise.all([
      this.directory.findPublishedDistricts(),
      this.directory.findPublishedCitiesByIds(ids),
    ]);
    return {
      districts: new Map(districts.map((d) => [d.districtId, d.name])),
      cities: new Map(cities.map((c) => [c.cityId, c.name])),
    };
  }
}

const fromDistrict = (district: District): DirectoryEntryDto => ({
  Id: district.districtId,
  Name: district.name,
});

const fromCity = (city: City): DirectoryEntryDto => ({
  Id: city.cityId,
  Name: city.name,
});

const listResponse = (
  entries: DirectoryEntryDto[],
): DirectoryListResponseDto => ({
  Data: entries,
  Message: DEFAULT_SUCCESS_MESSAGE,
  ErrorList: [''],
});
