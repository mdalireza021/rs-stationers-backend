import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { ShippingRateRepository } from '../shipping/shipping-rate.repository.js';
import {
  DirectoryRepository,
  DuplicatePlaceNameError,
  type PlaceInput,
} from './directory.repository.js';
import type {
  AdminCityDto,
  AdminDistrictDetailsDto,
  AdminDistrictDto,
  AdminDistrictListQueryDto,
  AdminDistrictPageDto,
  PlaceFormDto,
} from './dto/admin-directory.dto.js';
import type { City } from './schemas/city.schema.js';
import type { District } from './schemas/district.schema.js';

export const NAME_IN_USE_MESSAGE = 'Name is already in use';
export const CANNOT_DELETE_MESSAGE = 'The place cannot be deleted';

type PlaceKind = 'district' | 'city';

const notFound = (kind: PlaceKind, id: number): NotFoundException =>
  new NotFoundException({
    message: kind === 'district' ? 'District not found' : 'City not found',
    errors: [`There is no ${kind} with id ${id}`],
  });

const cannotDelete = (error: string): ConflictException =>
  new ConflictException({ message: CANNOT_DELETE_MESSAGE, errors: [error] });

const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

/**
 * Districts and cities for administrators, as nopCommerce's countries and
 * states. A place can only be deleted once nothing can choose it or uses it:
 * it must be unpublished first (so no new address or rate can pick it), and
 * no shipping rate, customer profile or address may refer to it.
 */
@Injectable()
export class DirectoryAdminService {
  constructor(
    private readonly directory: DirectoryRepository,
    private readonly rates: ShippingRateRepository,
    private readonly customers: CustomerRepository,
  ) {}

  /** A page of districts, published or not, with their number of cities. */
  async listDistricts(
    query: AdminDistrictListQueryDto,
  ): Promise<AdminDistrictPageDto> {
    const page = { pageNumber: query.pageNumber, pageSize: query.pageSize };
    const { items, totalCount } = await this.directory.findDistrictPage(
      {
        text: query.q || undefined,
        published:
          query.published === undefined
            ? undefined
            : query.published === 'true',
      },
      page,
    );
    const counts = await this.directory.countCitiesByDistrict(
      items.map((district) => district.districtId),
    );
    return {
      items: items.map((district) =>
        toDistrictDto(district, counts.get(district.districtId) ?? 0),
      ),
      ...page,
      totalCount,
      totalPages: totalPages(totalCount, page.pageSize),
    };
  }

  /** @throws NotFoundException when there is no such district. */
  async getDistrict(districtId: number): Promise<AdminDistrictDetailsDto> {
    const district = await this.directory.findDistrict(districtId);
    if (!district) throw notFound('district', districtId);
    return this.withCities(district);
  }

  /** @throws ConflictException when another district has the name. */
  async createDistrict(form: PlaceFormDto): Promise<AdminDistrictDetailsDto> {
    const district = await this.named(() =>
      this.directory.createDistrict(toInput(form)),
    );
    return { ...toDistrictDto(district, 0), cities: [] };
  }

  /**
   * Replaces the district's name, publishing and display order.
   * @throws NotFoundException when there is no such district.
   * @throws ConflictException when another district has the name.
   */
  async updateDistrict(
    districtId: number,
    form: PlaceFormDto,
  ): Promise<AdminDistrictDetailsDto> {
    const district = await this.named(() =>
      this.directory.updateDistrict(districtId, toInput(form)),
    );
    if (!district) throw notFound('district', districtId);
    return this.withCities(district);
  }

  /**
   * @throws NotFoundException when there is no such district.
   * @throws ConflictException while it is published, has cities, or a
   *   shipping rate or customer refers to it.
   */
  async deleteDistrict(districtId: number): Promise<void> {
    const district = await this.directory.findDistrict(districtId);
    if (!district) throw notFound('district', districtId);
    assertUnpublished('district', district);
    const cities = await this.directory.countCitiesByDistrict([districtId]);
    const cityCount = cities.get(districtId) ?? 0;
    if (cityCount > 0) {
      throw cannotDelete(
        `District ${districtId} has ${plural(cityCount, 'city', 'cities')}; delete them first`,
      );
    }
    await this.assertUnused('district', districtId, { districtId });
    if (!(await this.directory.deleteUnpublishedDistrict(districtId))) {
      throw cannotDelete(
        `District ${districtId} was published again; unpublish it first`,
      );
    }
  }

  /**
   * Every city of the district, published or not.
   * @throws NotFoundException when there is no such district.
   */
  async listCities(districtId: number): Promise<AdminCityDto[]> {
    if (!(await this.directory.findDistrict(districtId))) {
      throw notFound('district', districtId);
    }
    return (await this.directory.findCities(districtId)).map(toCityDto);
  }

  /** @throws NotFoundException when there is no such city. */
  async getCity(cityId: number): Promise<AdminCityDto> {
    const city = await this.directory.findCity(cityId);
    if (!city) throw notFound('city', cityId);
    return toCityDto(city);
  }

  /**
   * @throws NotFoundException when there is no such district.
   * @throws ConflictException when another city of the district has the name.
   */
  async createCity(
    districtId: number,
    form: PlaceFormDto,
  ): Promise<AdminCityDto> {
    if (!(await this.directory.findDistrict(districtId))) {
      throw notFound('district', districtId);
    }
    return toCityDto(
      await this.named(() =>
        this.directory.createCity(districtId, toInput(form)),
      ),
    );
  }

  /**
   * Replaces the city's name, publishing and display order; it stays in its
   * district.
   * @throws NotFoundException when there is no such city.
   * @throws ConflictException when another city of the district has the name.
   */
  async updateCity(cityId: number, form: PlaceFormDto): Promise<AdminCityDto> {
    const city = await this.named(() =>
      this.directory.updateCity(cityId, toInput(form)),
    );
    if (!city) throw notFound('city', cityId);
    return toCityDto(city);
  }

  /**
   * @throws NotFoundException when there is no such city.
   * @throws ConflictException while it is published, or a shipping rate or
   *   customer refers to it.
   */
  async deleteCity(cityId: number): Promise<void> {
    const city = await this.directory.findCity(cityId);
    if (!city) throw notFound('city', cityId);
    assertUnpublished('city', city);
    await this.assertUnused('city', cityId, { cityId });
    if (!(await this.directory.deleteUnpublishedCity(cityId))) {
      throw cannotDelete(
        `City ${cityId} was published again; unpublish it first`,
      );
    }
  }

  private async withCities(
    district: District,
  ): Promise<AdminDistrictDetailsDto> {
    const cities = await this.directory.findCities(district.districtId);
    return {
      ...toDistrictDto(district, cities.length),
      cities: cities.map(toCityDto),
    };
  }

  /** Refuses the delete while any shipping rate or customer uses the place. */
  private async assertUnused(
    kind: PlaceKind,
    id: number,
    place: { districtId: number } | { cityId: number },
  ): Promise<void> {
    const [rates, customers] = await Promise.all([
      this.rates.countForPlace(place),
      this.customers.countUsingPlace(place),
    ]);
    const uses = [
      rates > 0 ? plural(rates, 'shipping rate') : null,
      customers > 0 ? plural(customers, 'customer') : null,
    ].filter((use): use is string => use !== null);
    if (uses.length > 0) {
      throw cannotDelete(
        `${uses.join(' and ')} use ${kind} ${id}; keep it unpublished instead`,
      );
    }
  }

  /** Runs a write, turning a taken name into a 409. */
  private async named<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof DuplicatePlaceNameError) {
        throw new ConflictException({
          message: NAME_IN_USE_MESSAGE,
          errors: [`Another place here is named ${error.name}`],
        });
      }
      throw error;
    }
  }
}

function assertUnpublished(kind: PlaceKind, place: District | City): void {
  if (place.published) {
    throw cannotDelete(
      `The ${kind} is published; unpublish it first, so no new address or shipping rate can choose it`,
    );
  }
}

const toInput = (form: PlaceFormDto): PlaceInput => ({
  name: form.name,
  published: form.published ?? true,
  displayOrder: form.displayOrder ?? 0,
});

const toDistrictDto = (
  district: District,
  cityCount: number,
): AdminDistrictDto => ({
  districtId: district.districtId,
  name: district.name,
  published: district.published,
  displayOrder: district.displayOrder,
  cityCount,
});

const toCityDto = (city: City): AdminCityDto => ({
  cityId: city.cityId,
  districtId: city.districtId,
  name: city.name,
  published: city.published,
  displayOrder: city.displayOrder,
});
