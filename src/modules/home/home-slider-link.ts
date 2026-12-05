/** Where a home page slide leads, as nopCommerce's slider widgets offer. */
export enum SliderLinkType {
  None = 'None',
  Product = 'Product',
  Category = 'Category',
  Manufacturer = 'Manufacturer',
  Topic = 'Topic',
  Url = 'Url',
}

/** Link types that point at a catalog item or topic by `entityId`. */
export const ENTITY_LINK_TYPES: ReadonlySet<SliderLinkType> = new Set([
  SliderLinkType.Product,
  SliderLinkType.Category,
  SliderLinkType.Manufacturer,
  SliderLinkType.Topic,
]);

/** A slide's link, as saved. */
export interface SliderLink {
  linkType: SliderLinkType;
  entityId: number | null;
  url: string | null;
}

/** When a slide shows. */
export interface SliderSchedule {
  startDate: Date | null;
  endDate: Date | null;
}

/**
 * What is wrong with a link and schedule: an item link needs `entityId` and
 * no `url`, a URL link needs `url` and no `entityId`, no link needs
 * neither, and the end must come after the start.
 */
export function sliderErrors(
  link: SliderLink,
  schedule: SliderSchedule,
): string[] {
  const errors: string[] = [];
  const isEntity = ENTITY_LINK_TYPES.has(link.linkType);
  if (isEntity && link.entityId === null) {
    errors.push(`entityId is required for a ${link.linkType} link`);
  }
  if (!isEntity && link.entityId !== null) {
    errors.push(
      `entityId is only for Product, Category, Manufacturer and Topic links`,
    );
  }
  if (link.linkType === SliderLinkType.Url && link.url === null) {
    errors.push('url is required for a Url link');
  }
  if (link.linkType !== SliderLinkType.Url && link.url !== null) {
    errors.push('url is only for a Url link');
  }
  if (
    schedule.startDate &&
    schedule.endDate &&
    schedule.endDate <= schedule.startDate
  ) {
    errors.push('endDate must be after startDate');
  }
  return errors;
}

/** Whether the slide shows at `now`: from its start, until its end. */
export const isScheduled = (schedule: SliderSchedule, now: Date): boolean =>
  (!schedule.startDate || schedule.startDate <= now) &&
  (!schedule.endDate || now < schedule.endDate);
