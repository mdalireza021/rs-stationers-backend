import { formatPrice } from '../catalog/price.formatter.js';
import type { EstimateShippingDto } from './dto/estimate-shipping.dto.js';
import type { ShippingOptions } from './shipping.service.js';

export const EMPTY_CART_SHIPPING_WARNING = 'Your shopping cart is empty';
export const NOT_DELIVERED_WARNING =
  'No shipping method delivers to this place';

/**
 * The shipping estimate for the app. An empty cart has nothing to ship, so
 * it gets no options, only a warning.
 */
export function toEstimateShippingDto(
  result: ShippingOptions,
  cartIsEmpty: boolean,
): EstimateShippingDto {
  const options = cartIsEmpty ? [] : result.options;
  const warnings = cartIsEmpty
    ? [EMPTY_CART_SHIPPING_WARNING]
    : options.length === 0
      ? [NOT_DELIVERED_WARNING]
      : [];
  const amount = cartIsEmpty ? null : result.amountToFreeShipping;

  return {
    ShippingOptions: options.map((option) => ({
      ShippingMethodId: option.shippingMethodId,
      Name: option.name,
      Description: option.description,
      Rate: option.rate,
      FormattedRate: formatPrice(option.rate),
    })),
    IsFreeShipping: result.freeShipping,
    AmountToFreeShipping: amount,
    FormattedAmountToFreeShipping: amount === null ? null : formatPrice(amount),
    Warnings: warnings,
  };
}
