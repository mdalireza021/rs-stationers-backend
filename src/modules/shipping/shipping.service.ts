import { BadRequestException, Injectable } from '@nestjs/common';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import { DirectoryService } from '../directory/directory.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ShippingMethodRepository } from './shipping-method.repository.js';
import { ShippingRateRepository } from './shipping-rate.repository.js';
import {
  amountToFreeShipping,
  qualifiesForFreeShipping,
  rateFor,
} from './shipping-rates.js';

/** What is being shipped, and where. */
export interface ShippingRequest {
  /** The lines that can be bought, with whether each product ships free. */
  items: readonly { isFreeShipping: boolean }[];
  /** After product and subtotal discounts, as free shipping looks at it. */
  subTotal: number;
  districtId: number;
  cityId: number | null;
}

/** A way to ship the order and its price. */
export interface ShippingOption {
  shippingMethodId: number;
  name: string;
  description: string | null;
  /** In Taka; 0 when the order ships free. */
  rate: number;
}

export interface ShippingOptions {
  /** Every active method that delivers to the address, in display order. */
  options: ShippingOption[];
  freeShipping: boolean;
  /** How much more the order needs to ship free; null if not applicable. */
  amountToFreeShipping: number | null;
}

/**
 * Shipping options and prices for an address, as nopCommerce's shipping
 * service with rates by place: each active method's most specific rate for
 * the district and city, free when the order qualifies. Checkout uses the
 * same options, so the estimate and the order always agree.
 */
@Injectable()
export class ShippingService {
  constructor(
    private readonly methods: ShippingMethodRepository,
    private readonly rates: ShippingRateRepository,
    private readonly directory: DirectoryService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * @throws BadRequestException when the district is not published, or the
   * city is missing (for a district with cities), not published, or not in
   * the district.
   */
  async getOptions(request: ShippingRequest): Promise<ShippingOptions> {
    const { items, subTotal, districtId, cityId } = request;
    await this.assertDeliveryPlace(districtId, cityId);

    const [methods, settings] = await Promise.all([
      this.methods.findActive(),
      this.settings.getStoreSettings(),
    ]);
    const rates = await this.rates.findForAddress(
      methods.map((method) => method.shippingMethodId),
      districtId,
      cityId,
    );
    const threshold = settings.freeShippingOverAmount;
    const freeShipping = qualifiesForFreeShipping(items, subTotal, threshold);

    const options = methods.flatMap((method): ShippingOption[] => {
      const rate = rateFor(
        rates.filter((r) => r.shippingMethodId === method.shippingMethodId),
        districtId,
        cityId,
      );
      if (rate === null) return [];
      return [
        {
          shippingMethodId: method.shippingMethodId,
          name: method.name,
          description: method.description,
          rate: freeShipping ? 0 : rate,
        },
      ];
    });
    return {
      options,
      freeShipping,
      amountToFreeShipping: amountToFreeShipping(
        freeShipping,
        subTotal,
        threshold,
      ),
    };
  }

  /** The address must be one customers can choose. */
  private async assertDeliveryPlace(
    districtId: number,
    cityId: number | null,
  ): Promise<void> {
    const choices = await this.directory.addressChoices(districtId);
    const errors: string[] = [];
    if (!choices.districts.some((d) => d.id === districtId)) {
      errors.push('DistrictId must be a published district');
    } else if (cityId === null) {
      if (choices.cities.length > 0) errors.push('CityId is required');
    } else if (!choices.cities.some((c) => c.id === cityId)) {
      errors.push('CityId must be a published city of the district');
    }
    if (errors.length) {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors,
      });
    }
  }
}
