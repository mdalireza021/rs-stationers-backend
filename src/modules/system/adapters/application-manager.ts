import { Injectable } from '@nestjs/common';
import type { DeploymentState } from '../../../database/schema/system-jobs.js';
import { SecretRedactor } from '../secret-redactor.js';
import { SystemSettings } from '../system-settings.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';

export interface RemoteDeployment {
  id: string;
  url: string | null;
  state: DeploymentState;
  target: string | null;
  branch: string | null;
  createdAt: Date;
}

export interface HealthResult {
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  detail: string;
}

/**
 * Restarts the application. On Vercel that is a redeploy; a VPS adapter
 * (systemd, Docker) can implement the same methods later.
 */
export abstract class ApplicationManager {
  abstract readonly kind: string;
  abstract trigger(): Promise<{ reference: string | null }>;
  /** Recent deployments of the development branch, newest first; [] without an API token. */
  abstract listDeployments(limit: number): Promise<RemoteDeployment[]>;
  abstract checkHealth(): Promise<HealthResult>;
}

const STATES: Record<string, DeploymentState> = {
  QUEUED: 'QUEUED',
  INITIALIZING: 'BUILDING',
  BUILDING: 'BUILDING',
  READY: 'READY',
  ERROR: 'ERROR',
  CANCELED: 'CANCELED',
};

@Injectable()
export class VercelApplicationManager extends ApplicationManager {
  readonly kind = 'vercel';

  constructor(
    private readonly settings: SystemSettings,
    private readonly redactor: SecretRedactor,
  ) {
    super();
  }

  async trigger(): Promise<{ reference: string | null }> {
    const hook = this.settings.config.vercel.deployHookUrl;
    if (!hook) {
      throw new SystemException(
        SystemErrorCode.NotConfigured,
        'Redeploy is not configured: set VERCEL_DEPLOY_HOOK_URL (a deploy hook of the development branch)',
      );
    }
    let response: Response;
    try {
      response = await fetch(hook, {
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new SystemException(
        SystemErrorCode.Upstream,
        `Vercel request failed: ${this.redactor.describe(error)}`,
      );
    }
    if (!response.ok) {
      throw new SystemException(
        SystemErrorCode.Upstream,
        `Vercel refused the deploy hook (${response.status})`,
      );
    }
    const body = (await response.json().catch(() => ({}))) as {
      job?: { id?: string };
    };
    return { reference: body.job?.id ?? null };
  }

  async listDeployments(limit: number): Promise<RemoteDeployment[]> {
    const { apiToken, projectId, teamId, devBranch } =
      this.settings.config.vercel;
    if (!apiToken || !projectId) return [];
    const query = new URLSearchParams({ projectId, limit: '50' });
    if (teamId) query.set('teamId', teamId);
    let response: Response;
    try {
      response = await fetch(`https://api.vercel.com/v6/deployments?${query}`, {
        headers: { Authorization: `Bearer ${apiToken}` },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new SystemException(
        SystemErrorCode.Upstream,
        `Vercel request failed: ${this.redactor.describe(error)}`,
      );
    }
    if (!response.ok) {
      throw new SystemException(
        SystemErrorCode.Upstream,
        `Vercel API answered ${response.status}`,
      );
    }
    const body = (await response.json()) as {
      deployments?: {
        uid: string;
        url?: string;
        state?: string;
        readyState?: string;
        target?: string | null;
        created: number;
        meta?: Record<string, string>;
      }[];
    };
    return (body.deployments ?? [])
      .map((d) => ({
        id: d.uid,
        url: d.url ? `https://${d.url}` : null,
        state:
          STATES[(d.state ?? d.readyState ?? '').toUpperCase()] ?? 'UNKNOWN',
        target: d.target ?? null,
        branch: d.meta?.githubCommitRef ?? d.meta?.gitlabCommitRef ?? null,
        createdAt: new Date(d.created),
      }))
      .filter((d) => d.target !== 'production' && d.branch === devBranch)
      .slice(0, limit);
  }

  async checkHealth(): Promise<HealthResult> {
    const url = this.settings.config.vercel.healthUrl;
    if (!url) {
      throw new SystemException(
        SystemErrorCode.NotConfigured,
        'Health check is not configured: set APP_HEALTH_URL',
      );
    }
    const started = Date.now();
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(10_000),
      });
      return {
        ok: response.ok,
        statusCode: response.status,
        latencyMs: Date.now() - started,
        detail: response.ok ? 'healthy' : `HTTP ${response.status}`,
      };
    } catch (error) {
      return {
        ok: false,
        statusCode: null,
        latencyMs: Date.now() - started,
        detail: this.redactor.describe(error),
      };
    }
  }
}
