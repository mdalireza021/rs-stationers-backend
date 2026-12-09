import type { SettingsRepository } from './settings.repository.js';
import { SettingsService } from './settings.service.js';
import {
  ADDRESS_SETTINGS,
  APP_LANDING_SETTINGS,
  PUSH_SETTINGS,
  readGroup,
  STOREFRONT_SETTINGS,
} from './setting-groups.js';
import {
  DEFAULT_STORE_SETTINGS,
  STORE_SETTINGS,
  withDefaults,
} from './store-settings.js';

describe('store settings', () => {
  describe('withDefaults', () => {
    it('uses every default when nothing was ever saved', () => {
      expect(withDefaults(null)).toEqual({
        orderMinimumSubtotal: 0,
        freeShippingOverAmount: null,
        anonymousCheckoutAllowed: false,
        codAdditionalFee: 0,
      });
    });

    it('fills in settings missing from the stored document and ignores unknown fields', () => {
      const stored = {
        orderMinimumSubtotal: 300,
        freeShippingOverAmount: null,
        _id: 'store',
        updatedAt: new Date(),
      } as Parameters<typeof withDefaults>[0];

      expect(withDefaults(stored)).toEqual({
        ...DEFAULT_STORE_SETTINGS,
        orderMinimumSubtotal: 300,
      });
    });

    it('never hands out the shared defaults object', () => {
      expect(withDefaults(null)).not.toBe(DEFAULT_STORE_SETTINGS);
    });
  });

  describe('SettingsService', () => {
    const repository = {
      findSettings: vi.fn(),
      saveSettings: vi.fn(),
    };
    const service = new SettingsService(
      repository as unknown as SettingsRepository,
    );

    beforeEach(() => {
      repository.findSettings.mockReset();
      repository.saveSettings.mockReset().mockResolvedValue(undefined);
    });

    it('reads the stored settings with defaults', async () => {
      repository.findSettings.mockResolvedValue({
        _id: 'store',
        anonymousCheckoutAllowed: true,
      });

      await expect(service.getStoreSettings()).resolves.toEqual({
        ...DEFAULT_STORE_SETTINGS,
        anonymousCheckoutAllowed: true,
      });
    });

    it('saves only the known settings and returns them', async () => {
      const values = {
        orderMinimumSubtotal: 300,
        freeShippingOverAmount: 2000,
        anonymousCheckoutAllowed: false,
        codAdditionalFee: 20,
        extra: 'ignored',
      };

      const saved = await service.updateStoreSettings(values);

      const expected = {
        orderMinimumSubtotal: 300,
        freeShippingOverAmount: 2000,
        anonymousCheckoutAllowed: false,
        codAdditionalFee: 20,
      };
      expect(saved).toStrictEqual(expected);
      expect(repository.saveSettings).toHaveBeenCalledWith(expected);
    });

    it('reads every group from one read', async () => {
      repository.findSettings.mockResolvedValue({
        _id: 'store',
        codAdditionalFee: 20,
        storeClosed: true,
        returnPolicy: null,
        logoUrl: 'https://cdn.test/logo.png',
      });

      const settings = await service.getSettings();

      expect(repository.findSettings).toHaveBeenCalledTimes(1);
      expect(settings.store).toEqual({
        ...DEFAULT_STORE_SETTINGS,
        codAdditionalFee: 20,
      });
      expect(settings.storefront).toEqual({
        ...STOREFRONT_SETTINGS.defaults,
        storeClosed: true,
        returnPolicy: null,
      });
      expect(settings.appLanding).toEqual({
        ...APP_LANDING_SETTINGS.defaults,
        logoUrl: 'https://cdn.test/logo.png',
      });
    });

    it('saves only the storefront settings, leaving other groups as they are', async () => {
      const saved = await service.updateStorefrontSettings({
        shoppingCartEnabled: true,
        wishlistEnabled: false,
        returnPolicy: '14-day return',
        storeClosed: false,
        codAdditionalFee: 99,
      } as Parameters<typeof service.updateStorefrontSettings>[0]);

      const expected = {
        shoppingCartEnabled: true,
        wishlistEnabled: false,
        returnPolicy: '14-day return',
        storeClosed: false,
      };
      expect(saved).toStrictEqual(expected);
      expect(repository.saveSettings).toHaveBeenCalledWith(expected);
    });

    it('saves only the app landing settings', async () => {
      const values = {
        ...APP_LANDING_SETTINGS.defaults,
        androidVersion: '6.0.0',
      };

      await expect(
        service.updateAppLandingSettings({
          ...values,
          storeClosed: true,
        } as typeof values),
      ).resolves.toStrictEqual(values);
      expect(repository.saveSettings).toHaveBeenCalledWith(values);
    });

    it('keeps push off until it is turned on, and saves only that setting', async () => {
      repository.findSettings.mockResolvedValue(null);
      await expect(service.getPushSettings()).resolves.toEqual({
        pushEnabled: false,
      });

      await expect(
        service.updatePushSettings({
          pushEnabled: true,
          storeClosed: true,
        } as { pushEnabled: boolean }),
      ).resolves.toStrictEqual({ pushEnabled: true });
      expect(repository.saveSettings).toHaveBeenCalledWith({
        pushEnabled: true,
      });
    });
  });

  describe('setting groups', () => {
    it('use keys unique across groups, as they share one document', () => {
      const keys = [
        ...STORE_SETTINGS.keys,
        ...STOREFRONT_SETTINGS.keys,
        ...APP_LANDING_SETTINGS.keys,
        ...ADDRESS_SETTINGS.keys,
        ...PUSH_SETTINGS.keys,
      ];

      expect(new Set(keys).size).toBe(keys.length);
    });

    it('never hand out the shared defaults', () => {
      const read = readGroup(STOREFRONT_SETTINGS, null);
      read.storeClosed = true;

      expect(STOREFRONT_SETTINGS.defaults.storeClosed).toBe(false);
      expect(Object.isFrozen(STOREFRONT_SETTINGS.defaults)).toBe(true);
    });
  });
});
