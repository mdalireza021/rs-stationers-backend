import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { MANIFEST_KEY_PREFIX } from './system.constants.js';
import { ObjectStorage } from './adapters/object-storage.js';
import { SystemSettings } from './system-settings.js';

/** What is kept outside the database about a job or a backup file. */
export interface JobManifest {
  kind: 'job';
  jobId: number;
  type: string;
  status: string;
  backupId: number | null;
  filename: string | null;
  sizeBytes: number | null;
  sha256: string | null;
  sourceBranchId: string | null;
  targetBranchId: string | null;
  pgVersion: string | null;
  initiatedBy: number;
  startedAt: string | null;
  completedAt: string | null;
  error: string | null;
  workflowRunId: string | null;
  updatedAt: string;
}

export interface BackupManifest {
  kind: 'backup';
  backupId: number;
  filename: string;
  storageKey: string;
  sizeBytes: number | null;
  sha256: string;
  pgVersion: string | null;
  sourceBranchId: string | null;
  createdBy: number;
  createdAt: string;
}

type Signed<T> = T & { signature: string };

const canonical = (value: object): string =>
  JSON.stringify(value, Object.keys(value).sort());

/**
 * Mirrors job and backup records into the private bucket, signed with the
 * worker secret. A restore replaces the database that holds the history, so
 * this is the record that survives it. Best effort: without storage it does
 * nothing, and the database remains the only record.
 */
@Injectable()
export class ManifestStore {
  private readonly logger = new Logger(ManifestStore.name);

  constructor(
    private readonly storage: ObjectStorage,
    private readonly settings: SystemSettings,
  ) {}

  get available(): boolean {
    return (
      !!this.settings.config.storage && !!this.settings.config.workerSecret
    );
  }

  private sign(value: object): string {
    return createHmac('sha256', this.settings.config.workerSecret ?? '')
      .update(canonical(value))
      .digest('hex');
  }

  private verify<T extends object>(signed: Signed<T>): T | null {
    const { signature, ...rest } = signed;
    const expected = Buffer.from(this.sign(rest));
    const got = Buffer.from(String(signature));
    return got.length === expected.length && timingSafeEqual(got, expected)
      ? (rest as unknown as T)
      : null;
  }

  async writeJob(manifest: JobManifest): Promise<void> {
    await this.put(
      `${MANIFEST_KEY_PREFIX}jobs/${manifest.jobId}.json`,
      manifest,
    );
  }

  async writeBackup(manifest: BackupManifest): Promise<void> {
    await this.put(
      `${MANIFEST_KEY_PREFIX}backups/${manifest.sha256}.json`,
      manifest,
    );
  }

  /** The signed manifest of a system-generated backup with this checksum, or null. */
  async findBackupBySha256(sha256: string): Promise<BackupManifest | null> {
    if (!this.available || !/^[0-9a-f]{64}$/.test(sha256)) return null;
    return this.get<BackupManifest>(
      `${MANIFEST_KEY_PREFIX}backups/${sha256}.json`,
    );
  }

  async readJob(jobId: number): Promise<JobManifest | null> {
    if (!this.available) return null;
    return this.get<JobManifest>(`${MANIFEST_KEY_PREFIX}jobs/${jobId}.json`);
  }

  /** Every job manifest in the bucket (newest ids last), for rebuilding history after a restore. */
  async readAllJobs(limit = 2000): Promise<JobManifest[]> {
    if (!this.available) return [];
    try {
      const keys = await this.storage.listKeys(
        `${MANIFEST_KEY_PREFIX}jobs/`,
        limit,
      );
      const found = await Promise.all(
        keys.map((key) => this.get<JobManifest>(key)),
      );
      return found.filter((m): m is JobManifest => m !== null);
    } catch {
      return [];
    }
  }

  private async put(key: string, value: object): Promise<void> {
    if (!this.available) return;
    try {
      await this.storage.putText(
        key,
        JSON.stringify({ ...value, signature: this.sign(value) }),
      );
    } catch (error) {
      this.logger.warn(`Could not write ${key}: ${(error as Error).message}`);
    }
  }

  private async get<T extends object>(key: string): Promise<T | null> {
    try {
      const text = await this.storage.getText(key);
      if (!text) return null;
      return this.verify(JSON.parse(text) as Signed<T>);
    } catch {
      return null;
    }
  }
}
