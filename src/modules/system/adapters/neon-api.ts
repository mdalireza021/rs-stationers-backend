import { Injectable } from '@nestjs/common';
import { SecretRedactor } from '../secret-redactor.js';
import { SystemSettings } from '../system-settings.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';

export interface NeonBranch {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: Date;
  /** The project's default (primary) branch. */
  isDefault: boolean;
  /** Neon's branch protection (paid plans). */
  isProtected: boolean;
  state: string;
}

export interface NeonProject {
  id: string;
  name: string;
  pgVersion: number | null;
  historyRetentionSeconds: number | null;
}

export interface NeonOperationInfo {
  id: string;
  status: string;
  failed: boolean;
  finished: boolean;
}

/** The Neon calls this module needs; swap the implementation in tests or for another host. */
export abstract class NeonApi {
  abstract getProject(): Promise<NeonProject>;
  abstract listBranches(): Promise<NeonBranch[]>;
  abstract getBranch(branchId: string): Promise<NeonBranch | null>;
  /** A copy of `parentId` as it is now, with no compute endpoint. */
  abstract createBranch(
    name: string,
    parentId: string,
  ): Promise<{ branch: NeonBranch; operationIds: string[] }>;
  abstract deleteBranch(branchId: string): Promise<string[]>;
  /** Resets `branchId` to `sourceBranchId` (its head, or `sourceTimestamp`). */
  abstract restoreBranch(args: {
    branchId: string;
    sourceBranchId: string;
    sourceTimestamp?: Date;
    preserveUnderName?: string;
  }): Promise<string[]>;
  abstract getOperation(operationId: string): Promise<NeonOperationInfo>;
}

const BASE = 'https://console.neon.tech/api/v2';

interface RawBranch {
  id: string;
  name: string;
  parent_id?: string | null;
  created_at: string;
  default?: boolean;
  primary?: boolean;
  protected?: boolean;
  current_state?: string;
}

const toBranch = (raw: RawBranch): NeonBranch => ({
  id: raw.id,
  name: raw.name,
  parentId: raw.parent_id ?? null,
  createdAt: new Date(raw.created_at),
  isDefault: raw.default === true || raw.primary === true,
  isProtected: raw.protected === true,
  state: raw.current_state ?? 'unknown',
});

const operationIds = (body: { operations?: { id: string }[] }): string[] =>
  (body.operations ?? []).map((o) => o.id);

/** Neon Console API v2 over `fetch`. The key never leaves this class. */
@Injectable()
export class HttpNeonApi extends NeonApi {
  constructor(
    private readonly settings: SystemSettings,
    private readonly redactor: SecretRedactor,
  ) {
    super();
  }

  async getProject(): Promise<NeonProject> {
    const { project } = await this.call<{
      project: {
        id: string;
        name: string;
        pg_version?: number;
        history_retention_seconds?: number;
      };
    }>('GET', '');
    return {
      id: project.id,
      name: project.name,
      pgVersion: project.pg_version ?? null,
      historyRetentionSeconds: project.history_retention_seconds ?? null,
    };
  }

  async listBranches(): Promise<NeonBranch[]> {
    const all: NeonBranch[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      const query = new URLSearchParams({ limit: '100' });
      if (cursor) query.set('cursor', cursor);
      const body = await this.call<{
        branches: RawBranch[];
        pagination?: { next?: string | null };
      }>('GET', `/branches?${query}`);
      all.push(...body.branches.map(toBranch));
      cursor = body.pagination?.next ?? undefined;
      if (!cursor) break;
    }
    return all;
  }

  async getBranch(branchId: string): Promise<NeonBranch | null> {
    try {
      const { branch } = await this.call<{ branch: RawBranch }>(
        'GET',
        `/branches/${encodeURIComponent(branchId)}`,
      );
      return toBranch(branch);
    } catch (error) {
      if (error instanceof NeonHttpError && error.status === 404) return null;
      throw error;
    }
  }

  async createBranch(name: string, parentId: string) {
    const body = await this.call<{
      branch: RawBranch;
      operations?: { id: string }[];
    }>('POST', '/branches', { branch: { name, parent_id: parentId } });
    return { branch: toBranch(body.branch), operationIds: operationIds(body) };
  }

  async deleteBranch(branchId: string): Promise<string[]> {
    const body = await this.call<{ operations?: { id: string }[] }>(
      'DELETE',
      `/branches/${encodeURIComponent(branchId)}`,
    );
    return operationIds(body);
  }

  async restoreBranch(args: {
    branchId: string;
    sourceBranchId: string;
    sourceTimestamp?: Date;
    preserveUnderName?: string;
  }): Promise<string[]> {
    const body = await this.call<{ operations?: { id: string }[] }>(
      'POST',
      `/branches/${encodeURIComponent(args.branchId)}/restore`,
      {
        source_branch_id: args.sourceBranchId,
        ...(args.sourceTimestamp
          ? { source_timestamp: args.sourceTimestamp.toISOString() }
          : {}),
        ...(args.preserveUnderName
          ? { preserve_under_name: args.preserveUnderName }
          : {}),
      },
    );
    return operationIds(body);
  }

  async getOperation(operationId: string): Promise<NeonOperationInfo> {
    const { operation } = await this.call<{
      operation: { id: string; status: string };
    }>('GET', `/operations/${encodeURIComponent(operationId)}`);
    const status = operation.status;
    return {
      id: operation.id,
      status,
      failed: ['failed', 'error', 'cancelled', 'cancelling'].includes(status),
      finished: status === 'finished',
    };
  }

  private async call<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const neon = this.settings.requireNeon();
    let response: Response;
    try {
      response = await fetch(
        `${BASE}/projects/${encodeURIComponent(neon.projectId)}${path}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${neon.apiKey}`,
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(20_000),
        },
      );
    } catch (error) {
      throw this.wrap(error);
    }
    const text = await response.text();
    if (!response.ok) {
      throw this.wrap(new NeonHttpError(response.status, text));
    }
    return (text ? JSON.parse(text) : {}) as T;
  }

  private wrap(error: unknown): Error {
    if (error instanceof NeonHttpError && error.status === 404) return error;
    const status = error instanceof NeonHttpError ? error.status : 0;
    const detail = this.redactor.describe(error);
    if (status === 422 || status === 409 || status === 400) {
      // Neon refuses plan limits and busy branches with these.
      return new SystemException(
        /limit|plan|exceed/i.test(detail)
          ? SystemErrorCode.PlanLimit
          : SystemErrorCode.Upstream,
        `Neon refused the request (${status}): ${detail}`,
      );
    }
    return new SystemException(
      SystemErrorCode.Upstream,
      `Neon request failed${status ? ` (${status})` : ''}: ${detail}`,
    );
  }
}

export class NeonHttpError extends Error {
  constructor(
    readonly status: number,
    body: string,
  ) {
    super(body.slice(0, 500));
  }
}
