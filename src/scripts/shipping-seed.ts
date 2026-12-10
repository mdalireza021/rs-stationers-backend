import { and, isNull, sql } from 'drizzle-orm';
import type { Database } from '../database/database.module.js';
import {
  ID_SEQUENCES,
  type IdSequenceService,
} from '../database/id-sequence.service.js';
import { districts } from '../database/schema/directory.js';
import {
  districtShippingMethods,
  shippingMethods,
  shippingPriceHistory,
} from '../database/schema/shipping.js';

/** The methods the store starts with, and which districts each gets. */
export const STARTER_SHIPPING = [
  { name: 'Inside Dhaka', charge: 80, displayOrder: 0, dhaka: true },
  { name: 'Outside Dhaka', charge: 150, displayOrder: 1, dhaka: false },
] as const;

export interface ShippingSeedResult {
  created: number;
  mapped: number;
}

/**
 * Adds the starter methods that are missing (by name) and gives districts
 * that have no method theirs: Dhaka the first, the others the second. Never
 * changes a method's charge or an existing mapping, so it is safe to re-run.
 */
export async function applyShippingSeed(
  db: Database,
  ids: IdSequenceService,
): Promise<ShippingSeedResult> {
  let created = 0;
  let mapped = 0;
  for (const starter of STARTER_SHIPPING) {
    const [existing] = await db
      .select({ id: shippingMethods.shippingMethodId })
      .from(shippingMethods)
      .where(
        and(
          sql`lower(${shippingMethods.name}) = lower(${starter.name})`,
          isNull(shippingMethods.archivedAt),
        ),
      );
    let shippingMethodId = existing?.id;
    if (shippingMethodId === undefined) {
      const id = await ids.next(ID_SEQUENCES.SHIPPING_METHOD);
      await db.transaction(async (tx) => {
        await tx.insert(shippingMethods).values({
          shippingMethodId: id,
          name: starter.name,
          charge: starter.charge,
          displayOrder: starter.displayOrder,
        });
        await tx.insert(shippingPriceHistory).values({
          shippingMethodId: id,
          priceVersion: 1,
          charge: starter.charge,
        });
      });
      shippingMethodId = id;
      created++;
    }

    const places = (
      await db
        .select({ districtId: districts.districtId, name: districts.name })
        .from(districts)
    ).filter(
      (district) => (district.name.toLowerCase() === 'dhaka') === starter.dhaka,
    );
    if (places.length === 0) continue;
    const added = await db
      .insert(districtShippingMethods)
      .values(
        places.map(({ districtId }) => ({
          districtId,
          shippingMethodId: shippingMethodId,
        })),
      )
      .onConflictDoNothing()
      .returning({ districtId: districtShippingMethods.districtId });
    mapped += added.length;
  }
  return { created, mapped };
}
