import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import {
  type Transaction,
  TransactionRunner,
} from '../../database/transaction-runner.js';
import { DirectoryRepository } from '../directory/directory.repository.js';
import type {
  AdminShippingDistrictDto,
  AdminShippingDistrictListQueryDto,
  AdminShippingMethodDetailsDto,
  AdminShippingMethodDto,
  AdminShippingPriceDto,
  ShippingChargeFormDto,
  ShippingMethodCreateDto,
  ShippingMethodFormDto,
} from './dto/admin-shipping.dto.js';
import type { ShippingMethod } from './schemas/shipping-method.schema.js';
import {
  DuplicateShippingMethodNameError,
  ShippingMethodRepository,
} from './shipping-method.repository.js';
import { ShippingErrorCode, ShippingException } from './shipping.errors.js';

/** Shipping methods, their charges and districts, for administrators. */
@Injectable()
export class ShippingAdminService {
  constructor(
    private readonly methods: ShippingMethodRepository,
    private readonly directory: DirectoryRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  async listMethods(
    includeArchived: boolean,
  ): Promise<AdminShippingMethodDto[]> {
    const [methods, mappings] = await Promise.all([
      this.methods.findAll(includeArchived),
      this.methods.findMappings(),
    ]);
    return methods.map((method) =>
      toMethodDto(
        method,
        mappings.filter((m) => m.shippingMethodId === method.shippingMethodId)
          .length,
      ),
    );
  }

  /** @throws NotFoundException when there is no such method. */
  async getMethod(
    shippingMethodId: number,
  ): Promise<AdminShippingMethodDetailsDto> {
    const [method, mappings] = await Promise.all([
      this.methods.findById(shippingMethodId),
      this.methods.findMappings(),
    ]);
    if (!method) throw methodNotFound(shippingMethodId);
    const districtIds = mappings
      .filter((m) => m.shippingMethodId === shippingMethodId)
      .map((m) => m.districtId);
    return { ...toMethodDto(method, districtIds.length), districtIds };
  }

  /** @throws ShippingException when the name is taken. */
  async createMethod(
    form: ShippingMethodCreateDto,
    adminId: number,
  ): Promise<AdminShippingMethodDetailsDto> {
    const shippingMethodId = await this.methods.nextId();
    const method = await this.write(async (tx) => {
      const created = await this.methods.create(
        shippingMethodId,
        { ...toDetails(form), charge: form.charge },
        tx,
      );
      await this.methods.addPriceChange(
        {
          shippingMethodId,
          priceVersion: created.priceVersion,
          previousCharge: null,
          charge: created.charge,
          changedByCustomerId: adminId,
        },
        tx,
      );
      return created;
    });
    return { ...toMethodDto(method, 0), districtIds: [] };
  }

  /**
   * Replaces the name, description, display order and active flag; the charge
   * has its own route.
   */
  async updateMethod(
    shippingMethodId: number,
    form: ShippingMethodFormDto,
  ): Promise<AdminShippingMethodDetailsDto> {
    await this.change(shippingMethodId, async (_method, tx) => {
      await this.methods.update(shippingMethodId, toDetails(form), tx);
    });
    return this.getMethod(shippingMethodId);
  }

  async setActive(
    shippingMethodId: number,
    active: boolean,
  ): Promise<AdminShippingMethodDetailsDto> {
    await this.change(shippingMethodId, async (_method, tx) => {
      await this.methods.update(shippingMethodId, { active }, tx);
    });
    return this.getMethod(shippingMethodId);
  }

  /**
   * Sets a new charge, keeping the old one in the history and raising the
   * price version. The same charge again changes nothing.
   * @throws ShippingException SHIPPING_PRICE_CHANGED when
   *   `expectedPriceVersion` is not the version now.
   */
  async setCharge(
    shippingMethodId: number,
    { charge, expectedPriceVersion }: ShippingChargeFormDto,
    adminId: number,
  ): Promise<AdminShippingMethodDetailsDto> {
    await this.change(shippingMethodId, async (method, tx) => {
      if (
        expectedPriceVersion !== undefined &&
        expectedPriceVersion !== method.priceVersion
      ) {
        throw new ShippingException(
          ShippingErrorCode.PriceChanged,
          `The charge was changed meanwhile; it is at version ${method.priceVersion}`,
        );
      }
      if (charge === method.charge) return;
      const priceVersion = method.priceVersion + 1;
      await this.methods.update(shippingMethodId, { charge, priceVersion }, tx);
      await this.methods.addPriceChange(
        {
          shippingMethodId,
          priceVersion,
          previousCharge: method.charge,
          charge,
          changedByCustomerId: adminId,
        },
        tx,
      );
    });
    return this.getMethod(shippingMethodId);
  }

  async priceHistory(
    shippingMethodId: number,
  ): Promise<AdminShippingPriceDto[]> {
    if (!(await this.methods.findById(shippingMethodId))) {
      throw methodNotFound(shippingMethodId);
    }
    const history = await this.methods.findPriceHistory(shippingMethodId);
    return history.map((entry) => ({
      priceVersion: entry.priceVersion,
      previousCharge: entry.previousCharge,
      charge: entry.charge,
      changedByCustomerId: entry.changedByCustomerId,
      createdAt: entry.createdAt,
    }));
  }

  /**
   * Archives the method for good; archiving it again does nothing.
   * @throws ShippingException SHIPPING_METHOD_IN_USE while it has districts.
   */
  async archive(shippingMethodId: number): Promise<void> {
    await this.write(async (tx) => {
      const method = await this.methods.findById(
        shippingMethodId,
        tx,
        'update',
      );
      if (!method) throw methodNotFound(shippingMethodId);
      if (method.archivedAt) return;
      const districts = await this.methods.countMappings(shippingMethodId, tx);
      if (districts > 0) {
        throw new ShippingException(
          ShippingErrorCode.MethodInUse,
          `Remove its ${districts} district(s) before archiving ${method.name}`,
        );
      }
      await this.methods.update(
        shippingMethodId,
        { active: false, archivedAt: new Date() },
        tx,
      );
    });
  }

  /** Every district, published or not, with the method delivering to it. */
  async listDistricts(
    query: AdminShippingDistrictListQueryDto,
  ): Promise<AdminShippingDistrictDto[]> {
    const [districts, mappings, methods] = await Promise.all([
      this.directory.findAllDistricts(),
      this.methods.findMappings(),
      this.methods.findAll(true),
    ]);
    const methodOf = new Map(
      mappings.map((m) => [
        m.districtId,
        methods.find((x) => x.shippingMethodId === m.shippingMethodId),
      ]),
    );
    return districts
      .map((district) => {
        const method = methodOf.get(district.districtId);
        return {
          districtId: district.districtId,
          name: district.name,
          published: district.published,
          shippingMethodId: method?.shippingMethodId ?? null,
          shippingMethodName: method?.name ?? null,
          charge: method?.charge ?? null,
        };
      })
      .filter(
        (district) =>
          (query.shippingMethodId === undefined ||
            district.shippingMethodId === query.shippingMethodId) &&
          (query.unmapped !== 'true' || district.shippingMethodId === null),
      );
  }

  /**
   * Gives these districts the method, taking over any other mapping they
   * had; the method's other districts stay.
   * @throws BadRequestException, saving nothing, for an unknown district.
   */
  async assignDistricts(
    shippingMethodId: number,
    districtIds: readonly number[],
  ): Promise<AdminShippingMethodDetailsDto> {
    const known = new Set(
      (await this.directory.findAllDistricts()).map((d) => d.districtId),
    );
    const unknown = districtIds.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors: unknown.map((id) => `There is no district with id ${id}`),
      });
    }
    await this.change(shippingMethodId, async (_method, tx) => {
      await this.methods.assignDistricts(shippingMethodId, districtIds, tx);
    });
    return this.getMethod(shippingMethodId);
  }

  /** @throws NotFoundException when the district has no method. */
  async removeDistrict(districtId: number): Promise<void> {
    if (!(await this.methods.removeMapping(districtId))) {
      throw new NotFoundException({
        message: 'Mapping not found',
        errors: [`District ${districtId} has no shipping method`],
      });
    }
  }

  /**
   * Runs a change to a method that is not archived, with its row locked, so
   * changes to one method happen one after another.
   */
  private change(
    shippingMethodId: number,
    work: (method: ShippingMethod, tx: Transaction) => Promise<void>,
  ): Promise<void> {
    return this.write(async (tx) => {
      const method = await this.methods.findById(
        shippingMethodId,
        tx,
        'update',
      );
      if (!method) throw methodNotFound(shippingMethodId);
      if (method.archivedAt) {
        throw new ShippingException(
          ShippingErrorCode.MethodArchived,
          `${method.name} is archived and cannot change`,
        );
      }
      await work(method, tx);
    });
  }

  private async write<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    try {
      return await this.transactions.run(work);
    } catch (error) {
      if (error instanceof DuplicateShippingMethodNameError) {
        throw new ShippingException(
          ShippingErrorCode.MethodNameInUse,
          `Another shipping method is named ${error.name}`,
        );
      }
      throw error;
    }
  }
}

const methodNotFound = (id: number): NotFoundException =>
  new NotFoundException({
    message: 'Shipping method not found',
    errors: [`There is no shipping method with id ${id}`],
  });

const toDetails = (form: ShippingMethodFormDto) => ({
  name: form.name,
  description: form.description || null,
  displayOrder: form.displayOrder ?? 0,
  active: form.active ?? true,
});

const toMethodDto = (
  method: ShippingMethod,
  districtCount: number,
): AdminShippingMethodDto => ({
  shippingMethodId: method.shippingMethodId,
  name: method.name,
  description: method.description,
  displayOrder: method.displayOrder,
  active: method.active,
  charge: method.charge,
  priceVersion: method.priceVersion,
  districtCount,
  archived: method.archivedAt !== null,
  archivedAt: method.archivedAt,
  createdAt: method.createdAt ?? null,
});
