import type { SettingsRepository } from './settings.repository.js';
import { SettingsService } from './settings.service.js';
import { DEFAULT_STORE_SETTINGS, withDefaults } from './store-settings.js';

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
      findStoreSettings: vi.fn(),
      saveStoreSettings: vi.fn(),
    };
    const service = new SettingsService(
      repository as unknown as SettingsRepository,
    );

    beforeEach(() => {
      repository.findStoreSettings.mockReset();
      repository.saveStoreSettings.mockReset().mockResolvedValue(undefined);
    });

    it('reads the stored settings with defaults', async () => {
      repository.findStoreSettings.mockResolvedValue({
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
      expect(repository.saveStoreSettings).toHaveBeenCalledWith(expected);
    });
  });
});
