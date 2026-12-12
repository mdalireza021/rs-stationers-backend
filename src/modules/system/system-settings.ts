import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig, SystemConfig } from '../../config/configuration.js';
import { SystemErrorCode, SystemException } from './system.errors.js';

type Present<T> = NonNullable<T>;

/**
 * The system-management configuration. `require*` throws a 503 that names
 * the missing variables, so an unconfigured integration is reported, never
 * pretended to work.
 */
@Injectable()
export class SystemSettings {
  readonly config: SystemConfig;

  constructor(config: ConfigService<AppConfig, true>) {
    this.config = config.get('system', { infer: true });
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  requireNeon(): Present<SystemConfig['neon']> {
    return this.need(this.config.neon, 'Neon', [
      'NEON_API_KEY',
      'NEON_PROJECT_ID',
      'NEON_DEV_BRANCH_ID',
    ]);
  }

  requireGithub(): Present<SystemConfig['github']> {
    return this.need(this.config.github, 'GitHub Actions', [
      'GITHUB_TOKEN',
      'GITHUB_REPO',
      'GITHUB_REF',
    ]);
  }

  requireStorage(): Present<SystemConfig['storage']> {
    return this.need(this.config.storage, 'Object storage', [
      'S3_ENDPOINT',
      'S3_REGION',
      'S3_BUCKET',
      'S3_ACCESS_KEY_ID',
      'S3_SECRET_ACCESS_KEY',
    ]);
  }

  requireWorker(): { secret: string; callbackBaseUrl: string } {
    const { workerSecret, callbackBaseUrl } = this.config;
    if (!workerSecret || !callbackBaseUrl) {
      throw new SystemException(
        SystemErrorCode.NotConfigured,
        'Worker callbacks: set SYSTEM_WORKER_SECRET and SYSTEM_CALLBACK_BASE_URL',
      );
    }
    return { secret: workerSecret, callbackBaseUrl };
  }

  /** What is set up, without any value. */
  status(): Record<string, boolean> {
    return {
      neon: !!this.config.neon,
      githubActions: !!this.config.github,
      objectStorage: !!this.config.storage,
      workerCallback:
        !!this.config.workerSecret && !!this.config.callbackBaseUrl,
      vercelDeployHook: !!this.config.vercel.deployHookUrl,
      vercelApi:
        !!this.config.vercel.apiToken && !!this.config.vercel.projectId,
      healthCheck: !!this.config.vercel.healthUrl,
    };
  }

  private need<T>(value: T | null, name: string, vars: string[]): T {
    if (!value) {
      throw new SystemException(
        SystemErrorCode.NotConfigured,
        `${name} is not configured: set ${vars.join(', ')}`,
      );
    }
    return value;
  }
}
