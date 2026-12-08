import { Injectable } from '@nestjs/common';
import { slugify } from '../../common/utils/slug.util.js';
import {
  toAdminManufacturerDto,
  toManufacturerInput,
} from './catalog-admin.mapper.js';
import {
  invalid,
  notFound,
  SENAME_EMPTY_ERROR,
  seNameConflictOr,
} from './catalog-admin.errors.js';
import type {
  AdminManufacturerDto,
  ManufacturerFormDto,
} from './dto/admin/admin-manufacturer.dto.js';
import {
  type ManufacturerInput,
  ManufacturerRepository,
} from './manufacturer.repository.js';
import { ProductRepository } from './product.repository.js';
import type { Manufacturer } from './schemas/manufacturer.schema.js';
import { SeNameService } from './se-name.service.js';
import { DiscountRepository } from '../discount/discount.repository.js';

/** Brand management for administrators. */
@Injectable()
export class ManufacturerAdminService {
  constructor(
    private readonly manufacturers: ManufacturerRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountRepository,
    private readonly seNames: SeNameService,
  ) {}

  /** Every brand that is not deleted, in display order. */
  async list(): Promise<AdminManufacturerDto[]> {
    return (await this.manufacturers.findAll()).map(toAdminManufacturerDto);
  }

  /** @throws NotFoundException when there is no such brand. */
  async get(manufacturerId: number): Promise<AdminManufacturerDto> {
    const manufacturer = await this.manufacturers.findById(manufacturerId);
    if (!manufacturer) throw notFound('manufacturer', manufacturerId);
    return toAdminManufacturerDto(manufacturer);
  }

  /**
   * A seName derived from the name gets `-2`, `-3`, ... when another
   * product, category or brand uses it.
   * @throws BadRequestException when the seName is empty.
   * @throws ConflictException when another item uses the seName given.
   */
  async create(form: ManufacturerFormDto): Promise<AdminManufacturerDto> {
    try {
      const input = await this.validInput(form, null);
      return toAdminManufacturerDto(await this.manufacturers.create(input));
    } catch (error) {
      throw this.conflictOr(error);
    }
  }

  /**
   * Replaces the brand.
   * @throws NotFoundException when there is no such brand.
   * @throws BadRequestException when the seName is empty.
   * @throws ConflictException when another item uses the seName given.
   */
  async update(
    manufacturerId: number,
    form: ManufacturerFormDto,
  ): Promise<AdminManufacturerDto> {
    const stored = await this.manufacturers.findById(manufacturerId);
    if (!stored) throw notFound('manufacturer', manufacturerId);
    let updated;
    try {
      const input = await this.validInput(form, stored);
      updated = await this.manufacturers.update(manufacturerId, input);
    } catch (error) {
      throw this.conflictOr(error);
    }
    if (!updated) throw notFound('manufacturer', manufacturerId);
    return toAdminManufacturerDto(updated);
  }

  /**
   * Soft-deletes the brand; products and discounts no longer list it.
   * @throws NotFoundException when there is no such brand.
   */
  async delete(manufacturerId: number): Promise<void> {
    if (!(await this.manufacturers.softDelete(manufacturerId))) {
      throw notFound('manufacturer', manufacturerId);
    }
    await this.products.removeManufacturer(manufacturerId);
    await this.discounts.removeTarget('manufacturerIds', manufacturerId);
  }

  /** `stored` is the brand being replaced; null for a new one. */
  private async validInput(
    form: ManufacturerFormDto,
    stored: Manufacturer | null,
  ): Promise<ManufacturerInput> {
    const seName = slugify(form.seName ?? form.name);
    if (!seName) throw invalid('manufacturer', [SENAME_EMPTY_ERROR]);
    return toManufacturerInput(
      form,
      await this.seNames.choose(
        seName,
        { kind: 'manufacturer', id: stored?.manufacturerId ?? null },
        { derived: form.seName == null, current: stored?.seName },
      ),
    );
  }

  private conflictOr(error: unknown): unknown {
    return seNameConflictOr('manufacturer', error);
  }
}
