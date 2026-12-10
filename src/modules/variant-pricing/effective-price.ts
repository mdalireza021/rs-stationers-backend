import { sql, type SQL } from 'drizzle-orm';
import { catalogVariantPrices as prices } from '../../database/schema/product-catalog.js';

/** What decides a variant's selling price. */
export interface PriceInput {
  regularPrice: string;
  salePrice: string | null;
  saleStartAt: Date | null;
  saleEndAt: Date | null;
}

/**
 * The circumstances a price is asked for. Customer price lists would add the
 * customer here.
 */
export interface PriceContext {
  at: Date;
}

export interface EffectivePrice {
  effectivePrice: string;
  onSale: boolean;
}

/**
 * The one place a selling price is decided: the sale price from its start
 * (inclusive) to its end (exclusive), either side open, else the regular
 * price. Later price sources become further candidates here.
 */
export function effectivePrice(
  price: PriceInput,
  { at }: PriceContext,
): EffectivePrice {
  const { salePrice, saleStartAt, saleEndAt } = price;
  const onSale =
    salePrice !== null &&
    (saleStartAt === null || saleStartAt <= at) &&
    (saleEndAt === null || at < saleEndAt);
  return {
    effectivePrice: onSale ? salePrice : price.regularPrice,
    onSale,
  };
}

/** `effectivePrice` for sorting and filtering in the database; keep alike. */
export function effectivePriceSql({ at }: PriceContext): SQL<string> {
  const now = at.toISOString();
  return sql<string>`case
    when ${prices.salePrice} is not null
      and (${prices.saleStartAt} is null or ${prices.saleStartAt} <= ${now})
      and (${prices.saleEndAt} is null or ${prices.saleEndAt} > ${now})
    then ${prices.salePrice}
    else ${prices.regularPrice}
  end`;
}
