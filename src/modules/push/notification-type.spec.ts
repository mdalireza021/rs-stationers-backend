import {
  itemErrors,
  needsItemId,
  NOTIFICATION_TYPES,
  NotificationType,
  notificationTypeLabel,
} from './notification-type.js';

describe('notification types', () => {
  it("keep the mobile app's numbers", () => {
    expect(NotificationType).toMatchObject({
      None: 0,
      Product: 10,
      Category: 20,
      Manufacturer: 30,
      Order: 40,
      Account: 50,
    });
    expect(NOTIFICATION_TYPES).toHaveLength(6);
    expect(notificationTypeLabel(NotificationType.Order)).toBe('Order');
  });

  it('need an item id for products, categories, brands and orders only', () => {
    expect(
      NOTIFICATION_TYPES.filter(needsItemId).map(notificationTypeLabel),
    ).toEqual(['Product', 'Category', 'Manufacturer', 'Order']);
  });

  describe('itemErrors', () => {
    it('accepts an id where one is needed and none where it is not', () => {
      expect(
        itemErrors({ itemType: NotificationType.Order, itemId: 5 }),
      ).toEqual([]);
      expect(
        itemErrors({ itemType: NotificationType.None, itemId: null }),
      ).toEqual([]);
      expect(
        itemErrors({ itemType: NotificationType.Account, itemId: null }),
      ).toEqual([]);
    });

    it('refuses a missing id and an id the type does not take', () => {
      expect(
        itemErrors({ itemType: NotificationType.Product, itemId: null }),
      ).toEqual(['itemId is required for Product']);
      expect(
        itemErrors({ itemType: NotificationType.Account, itemId: 3 }),
      ).toEqual(['itemId must be empty for Account']);
    });
  });
});
