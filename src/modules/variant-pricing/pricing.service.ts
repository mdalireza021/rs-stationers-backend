import { Injectable } from '@nestjs/common';
import { effectivePrice, type PriceContext } from './effective-price.js';
import { PricingRepository } from './pricing.repository.js';

/** A variant's price as customers may see it. It has no cost. */
export interface PublicPrice {
  regularPrice: string;
  effectivePrice: string;
  onSale: boolean;
  currency: string;
  /** When the running sale stops, if it does. */
  saleEndsAt: Date | null;
}

/** Selling prices for the rest of the application (storefront, cart). */
@Injectable()
export class PricingService {
  constructor(private readonly prices: PricingRepository) {}

  /** By variant row id; variants without a price are absent. */
  async publicPrices(
    variantIds: readonly string[],
    context: PriceContext = { at: new Date() },
  ): Promise<Map<string, PublicPrice>> {
    const rows = await this.prices.findPublic(variantIds);
    return new Map(
      rows.map((row) => {
        const effective = effectivePrice(row, context);
        return [
          row.variantId,
          {
            regularPrice: row.regularPrice,
            ...effective,
            currency: row.currency,
            saleEndsAt: effective.onSale ? row.saleEndAt : null,
          },
        ];
      }),
    );
  }
}
