import { createHash } from 'node:crypto';
import {
  ApplicationManager,
  type HealthResult,
  type RemoteDeployment,
} from '../../src/modules/system/adapters/application-manager.js';
import {
  BackupWorker,
  type WorkerRequest,
} from '../../src/modules/system/adapters/backup-worker.js';
import {
  NeonApi,
  type NeonBranch,
  type NeonOperationInfo,
  type NeonProject,
} from '../../src/modules/system/adapters/neon-api.js';
import {
  ObjectStorage,
  type PresignedRequest,
  type StoredObject,
} from '../../src/modules/system/adapters/object-storage.js';

/** In-memory Neon: branches, and operations that finish at once. */
export class FakeNeon extends NeonApi {
  branches = new Map<string, NeonBranch>();
  restores: {
    branchId: string;
    sourceBranchId: string;
    sourceTimestamp?: Date;
    preserveUnderName?: string;
  }[] = [];
  deleted: string[] = [];
  failWith: Error | null = null;
  private counter = 0;
  private failedOperations = new Set<string>();
  historySeconds = 6 * 3600;

  constructor(
    readonly devBranchId = 'br-dev-123456',
    readonly defaultBranchId = 'br-main-000001',
  ) {
    super();
    this.reset();
  }

  reset(): void {
    this.branches.clear();
    this.restores = [];
    this.deleted = [];
    this.failWith = null;
    this.counter = 0;
    this.failedOperations.clear();
    const now = new Date();
    this.branches.set(this.defaultBranchId, {
      id: this.defaultBranchId,
      name: 'production',
      parentId: null,
      createdAt: now,
      isDefault: true,
      isProtected: false,
      state: 'ready',
    });
    this.branches.set(this.devBranchId, {
      id: this.devBranchId,
      name: 'dev',
      parentId: this.defaultBranchId,
      createdAt: now,
      isDefault: false,
      isProtected: false,
      state: 'ready',
    });
  }

  getProject(): Promise<NeonProject> {
    return Promise.resolve({
      id: 'proj-1',
      name: 'rs',
      pgVersion: 17,
      historyRetentionSeconds: this.historySeconds,
    });
  }
  listBranches() {
    return Promise.resolve([...this.branches.values()]);
  }
  getBranch(id: string) {
    return Promise.resolve(this.branches.get(id) ?? null);
  }
  createBranch(name: string, parentId: string) {
    if (this.failWith) return Promise.reject(this.failWith);
    const id = `br-fake-${++this.counter}00000`;
    const branch: NeonBranch = {
      id,
      name,
      parentId,
      createdAt: new Date(),
      isDefault: false,
      isProtected: false,
      state: 'ready',
    };
    this.branches.set(id, branch);
    return Promise.resolve({ branch, operationIds: [`op-${id}`] });
  }
  deleteBranch(id: string) {
    this.branches.delete(id);
    this.deleted.push(id);
    return Promise.resolve([`op-del-${id}`]);
  }
  restoreBranch(args: {
    branchId: string;
    sourceBranchId: string;
    sourceTimestamp?: Date;
    preserveUnderName?: string;
  }) {
    this.restores.push(args);
    return Promise.resolve([`op-restore-${this.restores.length}`]);
  }
  getOperation(id: string): Promise<NeonOperationInfo> {
    const failed = this.failedOperations.has(id);
    return Promise.resolve({
      id,
      status: failed ? 'failed' : 'finished',
      failed,
      finished: !failed,
    });
  }
  failOperation(id: string) {
    this.failedOperations.add(id);
  }
}

/** In-memory bucket. Keeps the SHA-256 of what it stores, as R2 does with a checksum header. */
export class FakeStorage extends ObjectStorage {
  objects = new Map<string, { body: Buffer; sha256: string }>();

  put(key: string, body: Buffer | string): string {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    this.objects.set(key, { body: buf, sha256 });
    return sha256;
  }
  presignUpload(
    key: string,
    options: { sha256Hex?: string },
  ): PresignedRequest {
    return {
      url: `https://bucket.test/${key}?X-Amz-Signature=sig`,
      method: 'PUT',
      headers: options.sha256Hex ? { 'x-amz-checksum-sha256': 'b64' } : {},
      expiresAt: new Date(Date.now() + 300_000),
    };
  }
  presignDownload(key: string): PresignedRequest {
    return {
      url: `https://bucket.test/${key}?X-Amz-Signature=sig`,
      method: 'GET',
      headers: {},
      expiresAt: new Date(Date.now() + 300_000),
    };
  }
  head(key: string): Promise<StoredObject | null> {
    const o = this.objects.get(key);
    return Promise.resolve(
      o
        ? { size: o.body.length, sha256: o.sha256, lastModified: new Date() }
        : null,
    );
  }
  readRange(key: string, from: number, to: number) {
    const o = this.objects.get(key);
    return Promise.resolve(o ? o.body.subarray(from, to + 1) : null);
  }
  putText(key: string, body: string) {
    this.put(key, body);
    return Promise.resolve();
  }
  getText(key: string) {
    return Promise.resolve(this.objects.get(key)?.body.toString() ?? null);
  }
  delete(key: string) {
    this.objects.delete(key);
    return Promise.resolve();
  }
  listKeys(prefix: string, limit: number) {
    return Promise.resolve(
      [...this.objects.keys()]
        .filter((k) => k.startsWith(prefix))
        .slice(0, limit),
    );
  }
  usage(prefix: string) {
    const items = [...this.objects.entries()].filter(([k]) =>
      k.startsWith(prefix),
    );
    return Promise.resolve({
      bytes: items.reduce((n, [, o]) => n + o.body.length, 0),
      objects: items.length,
    });
  }
}

export class FakeWorker extends BackupWorker {
  readonly name = 'fake';
  requests: WorkerRequest[] = [];
  failWith: Error | null = null;
  dispatch(request: WorkerRequest): Promise<void> {
    if (this.failWith) return Promise.reject(this.failWith);
    this.requests.push(request);
    return Promise.resolve();
  }
}

export class FakeApplication extends ApplicationManager {
  readonly kind = 'fake';
  triggers = 0;
  remote: RemoteDeployment[] = [];
  healthy = true;
  trigger() {
    this.triggers += 1;
    return Promise.resolve({ reference: `job-${this.triggers}` });
  }
  listDeployments() {
    return Promise.resolve(this.remote);
  }
  checkHealth(): Promise<HealthResult> {
    return Promise.resolve({
      ok: this.healthy,
      statusCode: this.healthy ? 200 : 503,
      latencyMs: 5,
      detail: this.healthy ? 'healthy' : 'HTTP 503',
    });
  }
}
