/**
 * What tapping a push opens in the mobile app. The numbers are the app's
 * contract (its `NotificationType` class): never renumber them.
 */
export enum NotificationType {
  None = 0,
  Product = 10,
  Category = 20,
  Manufacturer = 30,
  Order = 40,
  Account = 50,
}

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  NotificationType.None,
  NotificationType.Product,
  NotificationType.Category,
  NotificationType.Manufacturer,
  NotificationType.Order,
  NotificationType.Account,
];

const LABELS: Record<NotificationType, string> = {
  [NotificationType.None]: 'None',
  [NotificationType.Product]: 'Product',
  [NotificationType.Category]: 'Category',
  [NotificationType.Manufacturer]: 'Manufacturer',
  [NotificationType.Order]: 'Order',
  [NotificationType.Account]: 'Account',
};

export const notificationTypeLabel = (type: NotificationType): string =>
  LABELS[type];

/** Types that open one item, so the push must say which. */
const NEEDS_ITEM: ReadonlySet<NotificationType> = new Set([
  NotificationType.Product,
  NotificationType.Category,
  NotificationType.Manufacturer,
  NotificationType.Order,
]);

export const needsItemId = (type: NotificationType): boolean =>
  NEEDS_ITEM.has(type);

/** What a push opens: the app reads `itemType` and `itemId` from its data. */
export interface PushItem {
  itemType: NotificationType;
  itemId: number | null;
}

/**
 * Why the item cannot be used: an id the type does not take, or a missing
 * one. Empty when it fits. Whether the item exists is checked elsewhere.
 */
export function itemErrors({ itemType, itemId }: PushItem): string[] {
  if (needsItemId(itemType)) {
    return itemId === null
      ? [`itemId is required for ${notificationTypeLabel(itemType)}`]
      : [];
  }
  return itemId === null
    ? []
    : [`itemId must be empty for ${notificationTypeLabel(itemType)}`];
}
