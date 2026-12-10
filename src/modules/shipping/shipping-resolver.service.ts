import { Injectable } from '@nestjs/common';
import type { Transaction } from '../../database/transaction-runner.js';
import { DirectoryRepository } from '../directory/directory.repository.js';
import { ShippingMethodRepository } from './shipping-method.repository.js';
import { ShippingErrorCode, ShippingException } from './shipping.errors.js';

/** The method that delivers to a district, at today's charge. */
export interface ResolvedShipping {
  shippingMethodId: number;
  name: string;
  description: string | null;
  /** The method's charge in Taka, before free shipping and discounts. */
  charge: number;
  priceVersion: number;
}

/**
 * Works out how an address is delivered: its district's one method, at that
 * method's one charge. Checkout, order placement and admin order editing all
 * ask here; nobody chooses a method.
 */
@Injectable()
export class ShippingResolverService {
  constructor(
    private readonly methods: ShippingMethodRepository,
    private readonly directory: DirectoryRepository,
  ) {}

  /**
   * Checks that the district is delivered to and the area, when given, is
   * one of its areas.
   * @throws ShippingException INVALID_DISTRICT_AREA, DISTRICT_INACTIVE or
   *   AREA_INACTIVE.
   */
  async assertPlace(districtId: number, cityId: number | null): Promise<void> {
    const district = await this.directory.findDistrict(districtId);
    if (!district) {
      throw new ShippingException(
        ShippingErrorCode.InvalidDistrictArea,
        `There is no district with id ${districtId}`,
      );
    }
    if (!district.published) {
      throw new ShippingException(
        ShippingErrorCode.DistrictInactive,
        `District ${district.name} is not available for delivery`,
      );
    }
    if (cityId === null) return;
    const city = await this.directory.findCity(cityId);
    if (!city || city.districtId !== districtId) {
      throw new ShippingException(
        ShippingErrorCode.InvalidDistrictArea,
        `Area ${cityId} is not in ${district.name}`,
      );
    }
    if (!city.published) {
      throw new ShippingException(
        ShippingErrorCode.AreaInactive,
        `Area ${city.name} is not available for delivery`,
      );
    }
  }

  /**
   * @throws ShippingException as `assertPlace`, INVALID_DISTRICT_AREA when
   *   a district with areas gets none, SHIPPING_NOT_CONFIGURED or
   *   SHIPPING_METHOD_INACTIVE.
   */
  async resolve(
    districtId: number,
    cityId: number | null,
  ): Promise<ResolvedShipping> {
    await this.assertPlace(districtId, cityId);
    if (
      cityId === null &&
      (await this.directory.findPublishedCities(districtId)).length > 0
    ) {
      throw new ShippingException(
        ShippingErrorCode.InvalidDistrictArea,
        'Choose an area of the district',
      );
    }
    const mapping = await this.methods.findMapping(districtId);
    if (!mapping) throw notConfigured();
    return resolved(await this.methods.findById(mapping.shippingMethodId));
  }

  /**
   * The district's method and charge, held against changes until the
   * transaction ends, so an order is saved with a charge that still applies.
   * Locks the method before the mapping, as the admin writes do, to avoid
   * deadlocks.
   * @throws ShippingException SHIPPING_NOT_CONFIGURED,
   *   SHIPPING_METHOD_INACTIVE, or SHIPPING_METHOD_CHANGED when the district
   *   moved to another method while locking.
   */
  async lock(districtId: number, tx: Transaction): Promise<ResolvedShipping> {
    const mapping = await this.methods.findMapping(districtId, tx);
    if (!mapping) throw notConfigured();
    const method = await this.methods.findById(
      mapping.shippingMethodId,
      tx,
      'share',
    );
    const held = await this.methods.findMapping(districtId, tx, 'share');
    if (held?.shippingMethodId !== mapping.shippingMethodId) {
      throw new ShippingException(
        ShippingErrorCode.MethodChanged,
        'Delivery to your district has changed; review the order again',
      );
    }
    return resolved(method);
  }
}

const notConfigured = (): ShippingException =>
  new ShippingException(
    ShippingErrorCode.NotConfigured,
    'No shipping method is set for this district',
  );

function resolved(
  method: Awaited<ReturnType<ShippingMethodRepository['findById']>>,
): ResolvedShipping {
  if (!method || method.archivedAt) throw notConfigured();
  if (!method.active) {
    throw new ShippingException(
      ShippingErrorCode.MethodInactive,
      `${method.name} is not available at the moment`,
    );
  }
  return {
    shippingMethodId: method.shippingMethodId,
    name: method.name,
    description: method.description,
    charge: method.charge,
    priceVersion: method.priceVersion,
  };
}
