import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { DirectoryService } from '../directory/directory.service.js';
import type {
  AdminDistrictRatesDto,
  AdminShippingMethodDto,
  AdminShippingRateDto,
  AdminShippingRateListQueryDto,
  AdminShippingRatePageDto,
  DistrictRatesFormDto,
  ShippingMethodFormDto,
  ShippingRateFormDto,
} from './dto/admin-shipping.dto.js';
import type { ShippingMethod } from './schemas/shipping-method.schema.js';
import type { ShippingRate } from './schemas/shipping-rate.schema.js';
import {
  type ShippingMethodInput,
  ShippingMethodRepository,
} from './shipping-method.repository.js';
import {
  DuplicateShippingRateError,
  type ShippingRateInput,
  ShippingRateRepository,
} from './shipping-rate.repository.js';

export const RATE_NOT_VALID_MESSAGE = 'The shipping rate is not valid';
export const RATE_EXISTS_MESSAGE = 'The place already has a rate';

/** Shipping methods and rates for administrators. */
@Injectable()
export class ShippingAdminService {
  constructor(
    private readonly methods: ShippingMethodRepository,
    private readonly rates: ShippingRateRepository,
    private readonly directory: DirectoryService,
  ) {}

  /** Every method, active or not, in display order. */
  async listMethods(): Promise<AdminShippingMethodDto[]> {
    return (await this.methods.findAll()).map(toAdminMethodDto);
  }

  /** @throws NotFoundException when there is no such method. */
  async getMethod(shippingMethodId: number): Promise<AdminShippingMethodDto> {
    const method = await this.methods.findById(shippingMethodId);
    if (!method) throw notFound('shipping method', shippingMethodId);
    return toAdminMethodDto(method);
  }

  async createMethod(
    form: ShippingMethodFormDto,
  ): Promise<AdminShippingMethodDto> {
    return toAdminMethodDto(await this.methods.create(toMethodInput(form)));
  }

  /**
   * Replaces the method; anything left out takes its default.
   * @throws NotFoundException when there is no such method.
   */
  async updateMethod(
    shippingMethodId: number,
    form: ShippingMethodFormDto,
  ): Promise<AdminShippingMethodDto> {
    const method = await this.methods.update(
      shippingMethodId,
      toMethodInput(form),
    );
    if (!method) throw notFound('shipping method', shippingMethodId);
    return toAdminMethodDto(method);
  }

  /**
   * Deletes the method and its rates. Orders keep the name of the method
   * they were shipped with. To stop offering it for a while, deactivate it.
   * @throws NotFoundException when there is no such method.
   */
  async deleteMethod(shippingMethodId: number): Promise<void> {
    if (!(await this.methods.delete(shippingMethodId))) {
      throw notFound('shipping method', shippingMethodId);
    }
    await this.rates.deleteByMethod(shippingMethodId);
  }

  async listRates(
    query: AdminShippingRateListQueryDto,
  ): Promise<AdminShippingRatePageDto> {
    const page = await this.rates.findPage(
      {
        shippingMethodId: query.shippingMethodId,
        districtId: query.districtId,
      },
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
    );
    return {
      items: page.items.map(toAdminRateDto),
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
    };
  }

  /** @throws NotFoundException when there is no such rate. */
  async getRate(shippingRateId: number): Promise<AdminShippingRateDto> {
    const rate = await this.rates.findById(shippingRateId);
    if (!rate) throw notFound('shipping rate', shippingRateId);
    return toAdminRateDto(rate);
  }

  /**
   * @throws BadRequestException when the method does not exist, or the place
   * is not a published district and one of its published cities.
   * @throws ConflictException when the method already has a rate there.
   */
  async createRate(form: ShippingRateFormDto): Promise<AdminShippingRateDto> {
    const input = await this.validRate(form);
    return toAdminRateDto(
      await this.withConflictHandling(() => this.rates.create(input)),
    );
  }

  /**
   * Replaces the rate.
   * @throws NotFoundException when there is no such rate.
   * @throws BadRequestException as `createRate`.
   * @throws ConflictException when another rate has the method and place.
   */
  async updateRate(
    shippingRateId: number,
    form: ShippingRateFormDto,
  ): Promise<AdminShippingRateDto> {
    if (!(await this.rates.findById(shippingRateId))) {
      throw notFound('shipping rate', shippingRateId);
    }
    const input = await this.validRate(form);
    const rate = await this.withConflictHandling(() =>
      this.rates.update(shippingRateId, input),
    );
    // Deleted by another request since it was read.
    if (!rate) throw notFound('shipping rate', shippingRateId);
    return toAdminRateDto(rate);
  }

  /**
   * Sets one rate for many districts of a method at once.
   * @throws BadRequestException, saving nothing, when the method does not
   * exist or any district is not published.
   */
  async setDistrictRates(
    form: DistrictRatesFormDto,
  ): Promise<AdminDistrictRatesDto> {
    const { shippingMethodId, districtIds, rate } = form;
    const [method, choices] = await Promise.all([
      this.methods.findById(shippingMethodId),
      this.directory.addressChoices(null),
    ]);
    const errors: string[] = [];
    if (!method) {
      errors.push(`There is no shipping method with id ${shippingMethodId}`);
    }
    const published = new Set(choices.districts.map((d) => d.id));
    for (const districtId of districtIds) {
      if (!published.has(districtId)) {
        errors.push(`District ${districtId} is not a published district`);
      }
    }
    if (errors.length) {
      throw new BadRequestException({
        message: RATE_NOT_VALID_MESSAGE,
        errors,
      });
    }

    // The district rates first: an area is never left without a price.
    const rates = await this.rates.upsertDistrictRates(
      shippingMethodId,
      districtIds,
      rate,
    );
    const removedAreaRates = form.removeAreaRates
      ? await this.rates.deleteCityRates(shippingMethodId, districtIds)
      : 0;
    return { rates: rates.map(toAdminRateDto), removedAreaRates };
  }

  /** @throws NotFoundException when there is no such rate. */
  async deleteRate(shippingRateId: number): Promise<void> {
    if (!(await this.rates.delete(shippingRateId))) {
      throw notFound('shipping rate', shippingRateId);
    }
  }

  /** The rate to save, or a 400 listing every problem. */
  private async validRate(
    form: ShippingRateFormDto,
  ): Promise<ShippingRateInput> {
    const { shippingMethodId, districtId, cityId } = form;
    const errors: string[] = [];
    if (!(await this.methods.findById(shippingMethodId))) {
      errors.push(`There is no shipping method with id ${shippingMethodId}`);
    }
    if (districtId === null) {
      if (cityId !== null) errors.push('cityId needs a districtId');
    } else {
      const choices = await this.directory.addressChoices(districtId);
      if (!choices.districts.some((d) => d.id === districtId)) {
        errors.push('districtId must be a published district');
      } else if (
        cityId !== null &&
        !choices.cities.some((c) => c.id === cityId)
      ) {
        errors.push('cityId must be a published city of the district');
      }
    }
    if (errors.length) {
      throw new BadRequestException({
        message: RATE_NOT_VALID_MESSAGE,
        errors,
      });
    }
    return { shippingMethodId, districtId, cityId, rate: form.rate };
  }

  private async withConflictHandling<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof DuplicateShippingRateError) {
        throw new ConflictException({
          message: RATE_EXISTS_MESSAGE,
          errors: [
            `Shipping method ${error.input.shippingMethodId} already has a rate ${placeOf(error.input)}`,
          ],
        });
      }
      throw error;
    }
  }
}

const placeOf = ({
  districtId,
  cityId,
}: Pick<ShippingRateInput, 'districtId' | 'cityId'>): string =>
  districtId === null
    ? 'by default'
    : cityId === null
      ? `for district ${districtId}`
      : `for city ${cityId} of district ${districtId}`;

const notFound = (
  kind: 'shipping method' | 'shipping rate',
  id: number,
): NotFoundException =>
  new NotFoundException({
    message: `${kind[0].toUpperCase()}${kind.slice(1)} not found`,
    errors: [`There is no ${kind} with id ${id}`],
  });

const toMethodInput = (form: ShippingMethodFormDto): ShippingMethodInput => ({
  name: form.name,
  description: form.description || null,
  displayOrder: form.displayOrder ?? 0,
  active: form.active ?? true,
});

const toAdminMethodDto = (method: ShippingMethod): AdminShippingMethodDto => ({
  shippingMethodId: method.shippingMethodId,
  name: method.name,
  description: method.description,
  displayOrder: method.displayOrder,
  active: method.active,
  createdAt: method.createdAt ?? null,
});

const toAdminRateDto = (rate: ShippingRate): AdminShippingRateDto => ({
  shippingRateId: rate.shippingRateId,
  shippingMethodId: rate.shippingMethodId,
  districtId: rate.districtId,
  cityId: rate.cityId,
  rate: rate.rate,
  createdAt: rate.createdAt ?? null,
});
