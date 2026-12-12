import { type CanActivate, Injectable } from '@nestjs/common';
import { SystemSettings } from './system-settings.js';
import { SystemErrorCode, SystemException } from './system.errors.js';

/** Refuses every system route (503) while SYSTEM_MANAGEMENT_ENABLED is off. */
@Injectable()
export class SystemEnabledGuard implements CanActivate {
  constructor(private readonly settings: SystemSettings) {}

  canActivate(): boolean {
    if (!this.settings.enabled) {
      throw new SystemException(
        SystemErrorCode.Disabled,
        'Set SYSTEM_MANAGEMENT_ENABLED=true on this development or preview deployment',
      );
    }
    return true;
  }
}
