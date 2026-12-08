import { Logger } from '@nestjs/common';
import { DeviceAssociationService } from './device-association.service.js';
import type { MobileDeviceRepository } from './mobile-device.repository.js';

describe('DeviceAssociationService', () => {
  const devices = {
    linkCustomer: vi.fn(),
    unlinkDevice: vi.fn(),
    unlinkCustomer: vi.fn(),
  };
  const service = new DeviceAssociationService(
    devices as unknown as MobileDeviceRepository,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('does nothing without a device', async () => {
    await service.signedIn(null, 7);
    await service.signedOut(undefined);

    expect(devices.linkCustomer).not.toHaveBeenCalled();
    expect(devices.unlinkDevice).not.toHaveBeenCalled();
  });

  it('never fails the sign-in or sign-out it follows', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    devices.linkCustomer.mockRejectedValue(new Error('database down'));
    devices.unlinkCustomer.mockRejectedValue(new Error('database down'));

    await expect(service.signedIn('device-1', 7)).resolves.toBeUndefined();
    await expect(service.signedOutEverywhere(7)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
