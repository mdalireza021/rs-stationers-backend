import { Injectable } from '@nestjs/common';
import { totalPages } from '../../../common/paging.js';
import type { DeploymentState } from '../../../database/schema/system-jobs.js';
import {
  ApplicationManager,
  type RemoteDeployment,
} from '../adapters/application-manager.js';
import { SystemJobsService, toJobDto } from '../system-jobs.service.js';
import { SystemSettings } from '../system-settings.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';
import { SystemRepository, type DeploymentRow } from '../system.repository.js';
import type {
  ApplicationStatusDto,
  DeploymentDto,
  DeploymentPageDto,
  HealthDto,
  JobDto,
} from '../dto/system.dto.js';

const FINAL: DeploymentState[] = ['READY', 'ERROR', 'CANCELED'];

export const toDeploymentDto = (d: DeploymentRow): DeploymentDto => ({
  deploymentId: d.deploymentId,
  jobId: d.jobId,
  triggeredBy: d.triggeredBy,
  triggeredAt: d.triggeredAt.toISOString(),
  branch: d.branch,
  vercelDeploymentId: d.vercelDeploymentId,
  url: d.url,
  state: d.state,
  target: d.target,
  result: d.result,
  healthStatus: d.healthStatus,
  healthCheckedAt: d.healthCheckedAt?.toISOString() ?? null,
});

@Injectable()
export class ApplicationService {
  constructor(
    private readonly manager: ApplicationManager,
    private readonly repository: SystemRepository,
    private readonly jobs: SystemJobsService,
    private readonly settings: SystemSettings,
  ) {}

  private get branch(): string {
    return this.settings.config.vercel.devBranch;
  }

  async status(): Promise<ApplicationStatusDto> {
    const latest = await this.repository.latestDeployment();
    const refreshed = latest ? await this.refresh(latest) : null;
    return {
      manager: this.manager.kind,
      branch: this.branch,
      redeployConfigured: !!this.settings.config.vercel.deployHookUrl,
      latestDeployment: refreshed ? toDeploymentDto(refreshed) : null,
      cooldownSeconds: this.settings.config.vercel.cooldownSeconds,
    };
  }

  async list(page: {
    pageNumber: number;
    pageSize: number;
  }): Promise<DeploymentPageDto> {
    const result = await this.repository.listDeployments(page);
    const items = await Promise.all(result.items.map((d) => this.refresh(d)));
    return {
      ...page,
      totalCount: result.totalCount,
      totalPages: totalPages(result.totalCount, page.pageSize),
      items: items.map(toDeploymentDto),
    };
  }

  /**
   * Redeploys the development branch through the deploy hook. One at a time,
   * and not again within the cooldown. Returns the job and the deployment.
   */
  async redeploy(
    adminId: number,
    confirmation: string,
    idempotencyKey?: string,
  ): Promise<{
    job: JobDto;
    deployment: DeploymentDto | null;
    replayed: boolean;
  }> {
    if (!this.settings.config.vercel.deployHookUrl) {
      throw new SystemException(
        SystemErrorCode.NotConfigured,
        'Redeploy is not configured: set VERCEL_DEPLOY_HOOK_URL',
      );
    }
    const phrase = `REDEPLOY ${this.branch}`;
    if (confirmation.trim() !== phrase) {
      throw new SystemException(
        SystemErrorCode.ConfirmationMismatch,
        `Type exactly: ${phrase}`,
      );
    }
    const { job, replayed } = await this.jobs.start(
      {
        type: 'REDEPLOY',
        initiatedBy: adminId,
        idempotencyKey: idempotencyKey ?? null,
        details: { branch: this.branch },
      },
      { hashOf: { type: 'REDEPLOY', branch: this.branch } },
    );
    if (replayed) {
      return { job: toJobDto(job), deployment: null, replayed };
    }

    const latest = await this.repository.latestDeployment();
    const cooldownMs = this.settings.config.vercel.cooldownSeconds * 1000;
    if (latest && Date.now() - latest.triggeredAt.getTime() < cooldownMs) {
      const wait = Math.ceil(
        (cooldownMs - (Date.now() - latest.triggeredAt.getTime())) / 1000,
      );
      await this.jobs.advance(job.jobId, {
        status: 'CANCELLED',
        error: `Skipped: a redeploy was triggered ${Math.round((Date.now() - latest.triggeredAt.getTime()) / 1000)} seconds ago`,
      });
      throw new SystemException(
        SystemErrorCode.Cooldown,
        `Try again in ${wait} seconds`,
      );
    }

    await this.jobs.advance(job.jobId, { status: 'RUNNING' });
    try {
      const { reference } = await this.manager.trigger();
      const deployment = await this.repository.createDeployment({
        jobId: job.jobId,
        triggeredBy: adminId,
        branch: this.branch,
        state: 'TRIGGERED',
      });
      const done = await this.jobs.advance(job.jobId, {
        status: 'COMPLETED',
        details: {
          deployHookReference: reference,
          deploymentId: deployment.deploymentId,
        },
      });
      return {
        job: toJobDto(done),
        deployment: toDeploymentDto(deployment),
        replayed,
      };
    } catch (error) {
      await this.jobs.fail(job.jobId, error);
      throw error;
    }
  }

  async health(): Promise<HealthDto> {
    const result = await this.manager.checkHealth();
    return { ...result, checkedAt: new Date().toISOString() };
  }

  /**
   * Brings a deployment up to date from Vercel (when the API is set up):
   * state, URL, target, and a health check once it is ready. A deployment
   * that built for `production` is flagged, as the hook must never do that.
   */
  async refresh(deployment: DeploymentRow): Promise<DeploymentRow> {
    if (
      FINAL.includes(deployment.state) &&
      (deployment.healthStatus || deployment.state !== 'READY')
    ) {
      return deployment;
    }
    let remote: RemoteDeployment | undefined;
    try {
      const all = await this.manager.listDeployments(20);
      remote =
        all.find((r) => r.id === deployment.vercelDeploymentId) ??
        [...all]
          .reverse()
          .find(
            (r) =>
              r.createdAt.getTime() >=
              deployment.triggeredAt.getTime() - 10_000,
          );
    } catch {
      return deployment;
    }
    if (!remote) return deployment;

    const patch: Partial<DeploymentRow> = {
      vercelDeploymentId: remote.id,
      url: remote.url,
      state: remote.state,
      target: remote.target,
    };
    if (remote.state === 'ERROR') patch.result = 'failed';
    if (remote.state === 'CANCELED') patch.result = 'canceled';
    if (remote.state === 'READY') {
      patch.result = 'succeeded';
      if (!deployment.healthStatus && this.settings.config.vercel.healthUrl) {
        const health = await this.manager.checkHealth();
        patch.healthStatus = health.ok
          ? 'healthy'
          : `unhealthy: ${health.detail}`;
        patch.healthCheckedAt = new Date();
      }
    }
    return (
      (await this.repository.updateDeployment(
        deployment.deploymentId,
        patch,
      )) ?? deployment
    );
  }
}
