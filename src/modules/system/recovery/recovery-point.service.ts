import { Injectable } from '@nestjs/common';
import { totalPages } from '../../../common/paging.js';
import { NeonApi, type NeonBranch } from '../adapters/neon-api.js';
import type { JobRow } from '../system.repository.js';
import { waitForOperations } from '../neon-operations.js';
import { SystemJobsService } from '../system-jobs.service.js';
import { SystemSettings } from '../system-settings.js';
import {
  NEON_BRANCH_ID_PATTERN,
  RECOVERY_BRANCH_PREFIX,
} from '../system.constants.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';
import type {
  RecoveryPointDto,
  RecoveryPointPageDto,
} from '../dto/system.dto.js';

export const toRecoveryPointDto = (b: NeonBranch): RecoveryPointDto => ({
  recoveryPointId: b.id,
  name: b.name,
  sourceBranchId: b.parentId,
  createdAt: b.createdAt.toISOString(),
  state: b.state,
  isProtected: b.isProtected,
});

const stamp = (d: Date) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);

@Injectable()
export class RecoveryPointService {
  constructor(
    private readonly neon: NeonApi,
    private readonly settings: SystemSettings,
    private readonly jobs: SystemJobsService,
  ) {}

  async list(page: {
    pageNumber: number;
    pageSize: number;
  }): Promise<RecoveryPointPageDto> {
    this.settings.requireNeon();
    const points = (await this.neon.listBranches())
      .filter((b) => this.isRecoveryBranch(b))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const start = (page.pageNumber - 1) * page.pageSize;
    return {
      ...page,
      totalCount: points.length,
      totalPages: totalPages(points.length, page.pageSize),
      items: points.slice(start, start + page.pageSize).map(toRecoveryPointDto),
    };
  }

  /** @throws SystemException NotFound for an id that is not a recovery point of this project. */
  async get(id: string): Promise<RecoveryPointDto> {
    return toRecoveryPointDto(await this.require(id));
  }

  async require(id: string): Promise<NeonBranch> {
    this.settings.requireNeon();
    if (!NEON_BRANCH_ID_PATTERN.test(id)) {
      throw new SystemException(
        SystemErrorCode.Invalid,
        'recoveryPointId is not a Neon branch id',
      );
    }
    const branch = await this.neon.getBranch(id);
    if (!branch || !this.isRecoveryBranch(branch)) {
      throw new SystemException(
        SystemErrorCode.NotFound,
        `There is no recovery point ${id}`,
      );
    }
    return branch;
  }

  /** A copy of the development branch as it is now. Used by the API and before every restore. */
  async createFor(
    adminId: number,
    options: { label?: string; idempotencyKey?: string; reason?: string },
  ): Promise<{ job: JobRow; replayed: boolean }> {
    const neon = this.settings.requireNeon();
    const { job, replayed } = await this.jobs.start(
      {
        type: 'RECOVERY_POINT_CREATE',
        initiatedBy: adminId,
        sourceBranchId: neon.devBranchId,
        idempotencyKey: options.idempotencyKey ?? null,
        details: options.reason ? { reason: options.reason } : {},
      },
      {
        hashOf: { type: 'RECOVERY_POINT_CREATE', label: options.label ?? null },
      },
    );
    if (replayed) return { job, replayed };
    return { job: await this.create(job, options.label), replayed };
  }

  /** Creates the branch for an already started job. */
  async create(job: JobRow, label?: string): Promise<JobRow> {
    const neon = this.settings.requireNeon();
    await this.jobs.advance(job.jobId, { status: 'RUNNING' });
    try {
      const dev = await this.neon.getBranch(neon.devBranchId);
      if (!dev) {
        throw new SystemException(
          SystemErrorCode.NotFound,
          'The configured development branch does not exist',
        );
      }
      const name = `${RECOVERY_BRANCH_PREFIX}${stamp(new Date())}${label ? `-${label}` : ''}`;
      const { branch, operationIds } = await this.neon.createBranch(
        name,
        dev.id,
      );
      const outcome = await waitForOperations(this.neon, operationIds);
      if (outcome === 'failed') {
        throw new SystemException(
          SystemErrorCode.Upstream,
          'Neon could not create the branch',
        );
      }
      return await this.jobs.advance(job.jobId, {
        status: outcome === 'finished' ? 'COMPLETED' : 'RUNNING',
        details: {
          recoveryPointId: branch.id,
          recoveryPointName: name,
          operationIds,
        },
      });
    } catch (error) {
      await this.jobs.fail(job.jobId, error);
      throw error;
    }
  }

  async delete(
    adminId: number,
    id: string,
    confirm: string,
    idempotencyKey?: string,
  ): Promise<JobRow> {
    const neon = this.settings.requireNeon();
    const branch = await this.require(id);
    if (confirm !== id) {
      throw new SystemException(
        SystemErrorCode.ConfirmationMismatch,
        `Type the recovery point id (${id}) to confirm`,
      );
    }
    if (
      branch.isDefault ||
      branch.isProtected ||
      branch.id === neon.devBranchId
    ) {
      throw new SystemException(SystemErrorCode.ProtectedBranch);
    }
    const { job, replayed } = await this.jobs.start(
      {
        type: 'RECOVERY_POINT_DELETE',
        initiatedBy: adminId,
        sourceBranchId: branch.id,
        idempotencyKey: idempotencyKey ?? null,
        details: { recoveryPointName: branch.name },
      },
      { hashOf: { type: 'RECOVERY_POINT_DELETE', id } },
    );
    if (replayed) return job;
    await this.jobs.advance(job.jobId, { status: 'RUNNING' });
    try {
      const operationIds = await this.neon.deleteBranch(branch.id);
      const outcome = await waitForOperations(this.neon, operationIds);
      if (outcome === 'failed') {
        throw new SystemException(
          SystemErrorCode.Upstream,
          'Neon could not delete the branch',
        );
      }
      return await this.jobs.advance(job.jobId, {
        status: outcome === 'finished' ? 'COMPLETED' : 'RUNNING',
        details: { operationIds },
      });
    } catch (error) {
      await this.jobs.fail(job.jobId, error);
      throw error;
    }
  }

  private isRecoveryBranch(b: NeonBranch): boolean {
    return b.name.startsWith(RECOVERY_BRANCH_PREFIX) && !b.isDefault;
  }
}
