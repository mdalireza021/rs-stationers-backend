import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  type StreamableFile,
} from '@nestjs/common';
import { csvExport } from '../../common/csv/csv-export.js';
import { totalPages } from '../../common/paging.js';
import { pgErrorCode } from '../../database/duplicate-key.js';
import {
  ID_SEQUENCES,
  IdSequenceService,
} from '../../database/id-sequence.service.js';
import { TransactionRunner } from '../../database/transaction-runner.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import { ShippingMethodRepository } from '../shipping/shipping-method.repository.js';
import {
  type ImportPlan,
  PLACE_COLUMNS,
  placeKey,
  type PlaceRow,
  planImport,
  readPlaceFile,
} from './directory-import.js';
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
  PlaceImportResultDto,
} from './dto/admin-directory.dto.js';
import type { City } from './schemas/city.schema.js';
import type { District } from './schemas/district.schema.js';

const FOREIGN_KEY_VIOLATION = '23503';

export const NAME_IN_USE_MESSAGE = 'Name is already in use';
export const CANNOT_DELETE_MESSAGE = 'The place cannot be deleted';
export const CANNOT_IMPORT_MESSAGE = 'The file cannot be imported';
export const DIRECTORY_CHANGED_MESSAGE = 'The directory has changed';

/** The uploaded file, as multer keeps it in memory. */
export interface UploadedPlaceFile {
  buffer: Buffer;
}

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
 * no shipping method (for a district), customer profile or address may refer
 * to it.
 */
@Injectable()
export class DirectoryAdminService {
  constructor(
    private readonly directory: DirectoryRepository,
    private readonly shipping: ShippingMethodRepository,
    private readonly customers: CustomerRepository,
    private readonly ids: IdSequenceService,
    private readonly transactions: TransactionRunner,
  ) {}

  /**
   * Adds the districts and areas of a CSV file that the directory does not
   * have, published, all together or not at all. Existing places stay as they
   * are. A dry run only says what would be added.
   * @throws BadRequestException when there is no file or any row is invalid.
   * @throws ConflictException when a name was taken while importing.
   */
  async importPlaces(
    file: UploadedPlaceFile | undefined,
    dryRun: boolean,
  ): Promise<PlaceImportResultDto> {
    const read = file
      ? readPlaceFile(file.buffer)
      : { ok: false as const, errors: ['Send the CSV file as `file`'] };
    if (!read.ok) {
      throw new BadRequestException({
        message: CANNOT_IMPORT_MESSAGE,
        errors: read.errors,
      });
    }
    const [districts, cities] = await Promise.all([
      this.directory.findAllDistricts(),
      this.directory.findAllCities(),
    ]);
    const plan = planImport(read.rows, districts, cities);
    if (!dryRun) await this.addPlaces(plan, districts);
    return toImportResult(read.rows, plan, dryRun);
  }

  /** The directory as a CSV file an import reads back. */
  async exportPlaces(now: Date = new Date()): Promise<StreamableFile> {
    const [districts, cities] = await Promise.all([
      this.directory.findAllDistricts(),
      this.directory.findAllCities(),
    ]);
    const areas = new Map<number, City[]>();
    for (const city of cities) {
      const group = areas.get(city.districtId);
      if (group) group.push(city);
      else areas.set(city.districtId, [city]);
    }
    const rows: PlaceRow[] = districts.flatMap((district) =>
      (areas.get(district.districtId) ?? [null]).map((city) => ({
        district: district.name,
        area: city?.name ?? null,
      })),
    );
    return csvExport(
      'districts-areas',
      [
        { header: PLACE_COLUMNS[0], value: (row) => row.district },
        { header: PLACE_COLUMNS[1], value: (row) => row.area },
      ],
      rows,
      now,
    );
  }

  private async addPlaces(
    plan: ImportPlan,
    existing: readonly District[],
  ): Promise<void> {
    if (plan.newDistricts.length + plan.newAreas.length === 0) return;
    const [districtIds, cityIds] = await Promise.all([
      this.ids.reserve(ID_SEQUENCES.DISTRICT, plan.newDistricts.length),
      this.ids.reserve(ID_SEQUENCES.CITY, plan.newAreas.length),
    ]);
    const defaults = { published: true, displayOrder: 0 };
    const districts = plan.newDistricts.map((name, i) => ({
      districtId: districtIds[i],
      name,
      ...defaults,
    }));
    const idByKey = new Map(
      [...existing, ...districts].map((district) => [
        placeKey(district.name),
        district.districtId,
      ]),
    );
    const cities = plan.newAreas.map((area, i) => ({
      cityId: cityIds[i],
      // Every area's district exists or is added with it.
      districtId: idByKey.get(area.district)!,
      name: area.name,
      ...defaults,
    }));
    try {
      await this.transactions.run((session) =>
        this.directory.insertPlaces(districts, cities, session),
      );
    } catch (error) {
      if (!(error instanceof DuplicatePlaceNameError)) throw error;
      throw new ConflictException({
        message: DIRECTORY_CHANGED_MESSAGE,
        errors: [
          'Someone added the same place meanwhile; nothing was imported, upload the file again',
        ],
      });
    }
  }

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
   *   shipping method or customer refers to it.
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
    if (await this.shipping.findMapping(districtId)) {
      throw cannotDelete(
        `A shipping method delivers to district ${districtId}; remove that mapping first`,
      );
    }
    await this.assertUnused('district', districtId, { districtId });
    let deleted: boolean;
    try {
      deleted = await this.directory.deleteUnpublishedDistrict(districtId);
    } catch (error) {
      // A method was assigned to it since the check above.
      if (pgErrorCode(error) !== FOREIGN_KEY_VIOLATION) throw error;
      throw cannotDelete(
        `A shipping method delivers to district ${districtId}`,
      );
    }
    if (!deleted) {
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
   * @throws ConflictException while it is published, or a customer refers
   *   to it.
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

  /** Refuses the delete while a customer uses the place. */
  private async assertUnused(
    kind: PlaceKind,
    id: number,
    place: { districtId: number } | { cityId: number },
  ): Promise<void> {
    const customers = await this.customers.countUsingPlace(place);
    if (customers > 0) {
      throw cannotDelete(
        `${plural(customers, 'customer')} use ${kind} ${id}; keep it unpublished instead`,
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

const toImportResult = (
  rows: readonly PlaceRow[],
  plan: ImportPlan,
  dryRun: boolean,
): PlaceImportResultDto => ({
  dryRun,
  totalRows: rows.length,
  districtsAdded: plan.newDistricts.length,
  areasAdded: plan.newAreas.length,
  rowsSkipped: plan.rowsSkipped,
  newDistricts: plan.newDistricts,
});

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
