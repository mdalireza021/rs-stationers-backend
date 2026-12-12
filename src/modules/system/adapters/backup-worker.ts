import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { WorkerKind } from '../system.constants.js';
import { SecretRedactor } from '../secret-redactor.js';
import { SystemSettings } from '../system-settings.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';

/** What a worker is asked to do. Only ids and keys: never SQL, shell or credentials. */
export interface WorkerRequest {
  kind: WorkerKind;
  jobId: number;
  backupId: number;
  objectKey: string;
  /** Restore only: the checksum the worker must see before it restores. */
  expectedSha256?: string;
  callbackUrl: string;
}

/**
 * Where pg_dump and pg_restore run. Today a GitHub Actions runner; later a
 * dedicated server can implement this without any change to the admin API.
 */
export abstract class BackupWorker {
  abstract readonly name: string;
  abstract dispatch(request: WorkerRequest): Promise<void>;
}

/** The token a worker presents for one job: HMAC(secret, "<jobId>:<kind>"). */
export function workerToken(
  secret: string,
  jobId: number,
  kind: WorkerKind,
): string {
  return createHmac('sha256', secret).update(`${jobId}:${kind}`).digest('hex');
}

export function workerTokenMatches(
  secret: string,
  jobId: number,
  kind: WorkerKind,
  presented: string,
): boolean {
  const expected = Buffer.from(workerToken(secret, jobId, kind));
  const got = Buffer.from(presented);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const WORKFLOW_FILES: Record<WorkerKind, string> = {
  backup: 'db-backup.yml',
  restore: 'db-restore.yml',
};

@Injectable()
export class GithubActionsWorker extends BackupWorker {
  readonly name = 'github-actions';

  constructor(
    private readonly settings: SystemSettings,
    private readonly redactor: SecretRedactor,
  ) {
    super();
  }

  async dispatch(request: WorkerRequest): Promise<void> {
    const github = this.settings.requireGithub();
    const inputs: Record<string, string> = {
      job_id: String(request.jobId),
      backup_id: String(request.backupId),
      object_key: request.objectKey,
      callback_url: request.callbackUrl,
      ...(request.expectedSha256
        ? { expected_sha256: request.expectedSha256 }
        : {}),
    };
    let response: Response;
    try {
      response = await fetch(
        `https://api.github.com/repos/${github.repo}/actions/workflows/${WORKFLOW_FILES[request.kind]}/dispatches`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${github.token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'Content-Type': 'application/json',
            'User-Agent': 'rs-stationers-system',
          },
          body: JSON.stringify({ ref: github.ref, inputs }),
          signal: AbortSignal.timeout(15_000),
        },
      );
    } catch (error) {
      throw new SystemException(
        SystemErrorCode.Upstream,
        `GitHub request failed: ${this.redactor.describe(error)}`,
      );
    }
    if (response.status !== 204) {
      const body = this.redactor.redact(await response.text(), 300);
      throw new SystemException(
        SystemErrorCode.Upstream,
        `GitHub refused the workflow dispatch (${response.status}): ${body}`,
      );
    }
  }
}
