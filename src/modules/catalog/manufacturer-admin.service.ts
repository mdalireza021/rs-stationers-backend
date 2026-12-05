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
  seNameInUse,
} from './catalog-admin.errors.js';
import { DuplicateSeNameError } from './catalog.errors.js';
import type {
  AdminManufacturerDto,
  ManufacturerFormDto,
} from './dto/admin/admin-manufacturer.dto.js';
import {
  type ManufacturerInput,
  ManufacturerRepository,
} from './manufacturer.repository.js';
import { ProductRepository } from './product.repository.js';
import { DiscountRepository } from '../discount/discount.repository.js';

/** Brand management for administrators. */
@Injectable()
export class ManufacturerAdminService {
  constructor(
    private readonly manufacturers: ManufacturerRepository,
    private readonly products: ProductRepository,
    private readonly discounts: DiscountRepository,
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
   * @throws BadRequestException when the seName is empty.
   * @throws ConflictException when another brand uses the seName.
   */
  async create(form: ManufacturerFormDto): Promise<AdminManufacturerDto> {
    const input = this.validInput(form);
    try {
      return toAdminManufacturerDto(await this.manufacturers.create(input));
    } catch (error) {
      throw this.conflictOr(error);
    }
  }

  /**
   * Replaces the brand.
   * @throws NotFoundException when there is no such brand.
   * @throws BadRequestException when the seName is empty.
   * @throws ConflictException when another brand uses the seName.
   */
  async update(
    manufacturerId: number,
    form: ManufacturerFormDto,
  ): Promise<AdminManufacturerDto> {
    const input = this.validInput(form);
    let updated;
    try {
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

  private validInput(form: ManufacturerFormDto): ManufacturerInput {
    const seName = slugify(form.seName ?? form.name);
    if (!seName) throw invalid('manufacturer', [SENAME_EMPTY_ERROR]);
    return toManufacturerInput(form, seName);
  }

  private conflictOr(error: unknown): unknown {
    return error instanceof DuplicateSeNameError
      ? seNameInUse('manufacturer', error.seName)
      : error;
  }
}
