import { eq } from 'drizzle-orm';
import { systemJobs } from '../../src/database/schema/system-jobs.js';
import { CustomerRepository } from '../../src/modules/customer/customer.repository.js';
import { workerToken } from '../../src/modules/system/adapters/backup-worker.js';
import { ApplicationManager } from '../../src/modules/system/adapters/application-manager.js';
import { BackupWorker } from '../../src/modules/system/adapters/backup-worker.js';
import { NeonApi } from '../../src/modules/system/adapters/neon-api.js';
import { ObjectStorage } from '../../src/modules/system/adapters/object-storage.js';
import {
  FakeApplication,
  FakeNeon,
  FakeStorage,
  FakeWorker,
} from '../fixtures/system-fakes.js';
import { PASSWORD, TestApp } from './support/test-app.js';

const SECRET = 'integration-worker-secret-0123456789abcdef';
const DEV = 'br-dev-123456';
const BASE = '/admin/system';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const data = <T>(res: { body: unknown }): T => (res.body as { data: T }).data;
const failure = (res: { status: number; body: unknown }) => {
  const { code, errors } = res.body as { code?: string; errors?: string[] };
  return { status: res.status, code, errors };
};

interface Job {
  jobId: number;
  type: string;
  status: string;
  backupId: number | null;
  error: string | null;
  details: Record<string, unknown>;
}

const neon = new FakeNeon();
const storage = new FakeStorage();
const worker = new FakeWorker();
const app = new FakeApplication();

describe('System management API', () => {
  let store: TestApp;
  let operator: string; // Administrators
  let superAdmin: string; // SuperAdministrators
  let customer: string;
  let sequence = 0;

  const call = (
    method: Method,
    path: string,
    body?: object,
    token: string | null = superAdmin,
    headers: Record<string, string> = {},
  ) => {
    let req = store.call(method, `${BASE}${path}`, {
      token: token ?? undefined,
    });
    for (const [k, v] of Object.entries(headers)) req = req.set(k, v);
    return body ? req.send(body) : req;
  };
  const key = () => `idem-key-${String(++sequence).padStart(12, '0')}`;

  const report = (
    jobId: number,
    kind: 'backup' | 'restore',
    body: object,
    token = workerToken(SECRET, jobId, kind),
  ) =>
    store
      .call('post', `/internal/system/jobs/${jobId}/report`)
      .set('Authorization', `Bearer ${token}`)
      .send({ kind, ...body });

  /** Backup made and reported finished by the worker, as the workflow would. */
  const finishedBackup = async (): Promise<{
    backupId: number;
    sha256: string;
    key: string;
  }> => {
    const job = data<Job>(
      await call('post', '/database/backups', {}).expect(202),
    );
    const request = worker.requests.at(-1)!;
    const dump = Buffer.concat([
      Buffer.from('PGDMP'),
      Buffer.from(`dump ${job.jobId}`),
    ]);
    const sha256 = storage.put(request.objectKey, dump);
    await report(job.jobId, 'backup', {
      status: 'COMPLETED',
      sha256,
      sizeBytes: dump.length,
      pgVersion: '17.5',
      workflowRunId: '999',
    }).expect(200);
    return { backupId: job.backupId!, sha256, key: request.objectKey };
  };

  beforeAll(async () => {
    store = await TestApp.start((b) =>
      b
        .overrideProvider(NeonApi)
        .useValue(neon)
        .overrideProvider(ObjectStorage)
        .useValue(storage)
        .overrideProvider(BackupWorker)
        .useValue(worker)
        .overrideProvider(ApplicationManager)
        .useValue(app),
    );
  });
  afterAll(async () => {
    await store.close();
  });
  beforeEach(async () => {
    await store.clear();
    await store.seedStore();
    neon.reset();
    storage.objects.clear();
    worker.requests = [];
    worker.failWith = null;
    app.triggers = 0;
    app.remote = [];
    sequence = 0;
    operator = await store.admin(1);
    customer = await store.customer(2);
    superAdmin = await store.customer(3);
    await store.app
      .get(CustomerRepository)
      .addRole('customer3@example.com', 'SuperAdministrators');
  });

  describe('security', () => {
    it('refuses guests (401) and customers (403) on every route, and administrators on the super-admin ones', async () => {
      const routes: [Method, string, object?][] = [
        ['get', '/overview'],
        ['get', '/jobs'],
        ['get', '/jobs/1'],
        ['post', '/database/backups', {}],
        ['get', '/database/backups'],
        ['get', '/database/backups/1'],
        ['get', '/database/backups/1/status'],
        ['get', '/database/backups/1/download'],
        ['delete', '/database/backups/1?confirm=1'],
        ['post', '/database/recovery-points', {}],
        ['get', '/database/recovery-points'],
        ['get', '/database/recovery-points/br-abc-123'],
        ['delete', '/database/recovery-points/br-abc-123?confirm=br-abc-123'],
        ['post', '/database/restore/upload-url', {}],
        ['post', '/database/restore/validate', {}],
        ['post', '/database/restore', {}],
        ['get', '/database/restore/1'],
        ['get', '/application/status'],
        ['post', '/application/redeploy', {}],
        ['get', '/application/deployments'],
        ['get', '/application/health'],
      ];
      for (const [method, path, body] of routes) {
        expect(
          (await call(method, path, body, null)).status,
          `${method} ${path} as guest`,
        ).toBe(401);
        expect(
          (await call(method, path, body, customer)).status,
          `${method} ${path} as customer`,
        ).toBe(403);
      }
      const superOnly: [Method, string, object?][] = [
        [
          'post',
          '/database/restore/validate',
          { type: 'TIMESTAMP', timestamp: new Date().toISOString() },
        ],
        ['post', '/database/restore', {}],
        ['get', '/database/restore/1'],
        ['delete', '/database/recovery-points/br-abc-123?confirm=br-abc-123'],
        ['post', '/application/redeploy', {}],
      ];
      for (const [method, path, body] of superOnly) {
        expect(
          (await call(method, path, body, operator)).status,
          `${method} ${path} as administrator`,
        ).toBe(403);
      }
    });

    it('lets an administrator back up and read, but not restore, delete recovery points or redeploy', async () => {
      await call('post', '/database/backups', {}, operator).expect(202);
      await call('get', '/database/backups', undefined, operator).expect(200);
      await call('get', '/jobs', undefined, operator).expect(200);
      await call('get', '/application/status', undefined, operator).expect(200);
    });

    it('cannot make anyone a super administrator through the customer API', async () => {
      const res = await store
        .call('put', '/admin/customers/2/roles', { token: operator })
        .send({ roles: ['Registered', 'SuperAdministrators'] });
      expect(res.status).toBe(400);
    });

    it('accepts worker reports only with the right token for that job and kind', async () => {
      const job = data<Job>(
        await call('post', '/database/backups', {}).expect(202),
      );
      const wrong = [
        workerToken(
          'another-secret-another-secret-123456',
          job.jobId,
          'backup',
        ),
        workerToken(SECRET, job.jobId + 1, 'backup'),
        workerToken(SECRET, job.jobId, 'restore'),
        'x',
      ];
      for (const token of wrong) {
        const res = await report(
          job.jobId,
          'backup',
          { status: 'RUNNING' },
          token,
        );
        expect(failure(res)).toMatchObject({
          status: 401,
          code: 'SYSTEM_WORKER_TOKEN_INVALID',
        });
      }
      await store
        .call('post', `/internal/system/jobs/${job.jobId}/report`)
        .send({ kind: 'backup', status: 'RUNNING' })
        .expect(401);
    });

    it('rejects invalid ids', async () => {
      for (const path of [
        '/jobs/0',
        '/jobs/abc',
        '/jobs/99999999999',
        '/database/backups/-1',
        '/database/restore/0',
      ]) {
        expect((await call('get', path)).status, path).toBe(400);
      }
      expect(failure(await call('get', '/jobs/999'))).toMatchObject({
        status: 404,
        code: 'SYSTEM_NOT_FOUND',
      });
      for (const id of ['x', 'br-', 'BR-UPPER', "br-a'; drop table"]) {
        expect(
          (
            await call(
              'get',
              `/database/recovery-points/${encodeURIComponent(id)}`,
            )
          ).status,
          id,
        ).toBe(400);
      }
      expect(
        (await call('get', '/database/recovery-points/br-unknown-123456'))
          .status,
      ).toBe(404);
    });
  });

  describe('backups', () => {
    it('queues a pg_dump on the worker and completes when the worker reports', async () => {
      const job = data<Job>(
        await call('post', '/database/backups', {
          note: 'before prices',
        }).expect(202),
      );
      expect(job).toMatchObject({ type: 'BACKUP', status: 'QUEUED' });
      expect(worker.requests).toHaveLength(1);
      expect(worker.requests[0]).toMatchObject({
        kind: 'backup',
        jobId: job.jobId,
        backupId: job.backupId,
      });
      expect(worker.requests[0].objectKey).toMatch(
        /^backups\/\d{4}\/[0-9a-f-]{36}\.dump$/,
      );

      expect(
        data<{ status: string }>(
          await call('get', `/database/backups/${job.backupId}/status`).expect(
            200,
          ),
        ).status,
      ).toBe('PENDING');
      expect(
        failure(
          await call('get', `/database/backups/${job.backupId}/download`),
        ),
      ).toMatchObject({ status: 409, code: 'SYSTEM_BACKUP_NOT_READY' });

      await report(job.jobId, 'backup', {
        status: 'RUNNING',
        workflowRunId: '4242',
      }).expect(200);
      const dump = Buffer.from('PGDMP-bytes');
      const sha256 = storage.put(worker.requests[0].objectKey, dump);
      const done = data<Job>(
        await report(job.jobId, 'backup', {
          status: 'COMPLETED',
          sha256,
          sizeBytes: dump.length,
          pgVersion: '17.5',
          workflowRunId: '4242',
        }).expect(200),
      );
      expect(done.status).toBe('COMPLETED');

      const backup = data<{
        status: string;
        verified: boolean;
        sha256: string;
        filename: string;
        sizeBytes: number;
      }>(await call('get', `/database/backups/${job.backupId}`).expect(200));
      expect(backup).toMatchObject({
        status: 'AVAILABLE',
        verified: true,
        sha256,
        sizeBytes: dump.length,
      });
      expect(backup.filename).toMatch(/^rs-stationers-\d{14}\.dump$/);

      const download = data<{
        request: { url: string; method: string };
        sha256: string;
      }>(
        await call('get', `/database/backups/${job.backupId}/download`).expect(
          200,
        ),
      );
      expect(download.request.method).toBe('GET');
      expect(download.request.url).toContain('X-Amz-Signature');
      expect(download.sha256).toBe(sha256);

      const [row] = await store.db
        .select()
        .from(systemJobs)
        .where(eq(systemJobs.jobId, job.jobId));
      expect(row).toMatchObject({
        status: 'COMPLETED',
        workflowRunId: '4242',
        pgVersion: '17.5',
        sourceBranchId: DEV,
      });
      expect(row.durationMs).toBeGreaterThanOrEqual(0);
      // Mirrored outside the database.
      expect(
        [...storage.objects.keys()].some(
          (k) => k === `manifests/jobs/${job.jobId}.json`,
        ),
      ).toBe(true);
      expect(
        [...storage.objects.keys()].some(
          (k) => k === `manifests/backups/${sha256}.json`,
        ),
      ).toBe(true);
    });

    it('fails the backup when the stored file does not match the report', async () => {
      const job = data<Job>(
        await call('post', '/database/backups', {}).expect(202),
      );
      storage.put(worker.requests[0].objectKey, 'PGDMPxxxx');
      const res = await report(job.jobId, 'backup', {
        status: 'COMPLETED',
        sha256: 'a'.repeat(64),
        sizeBytes: 9,
      }).expect(200);
      expect(data<Job>(res)).toMatchObject({ status: 'FAILED' });
      expect(data<Job>(res).error).toContain('checksum');
      expect(
        data<{ status: string }>(
          await call('get', `/database/backups/${job.backupId}`),
        ).status,
      ).toBe('FAILED');
    });

    it('does not let a late or repeated report reopen a finished job', async () => {
      const { backupId } = await finishedBackup();
      const jobId = data<{ job: Job }>(
        await call('get', `/database/backups/${backupId}/status`),
      ).job.jobId;
      const res = await report(jobId, 'backup', { status: 'RUNNING' }).expect(
        200,
      );
      expect(data<Job>(res).status).toBe('COMPLETED');
      const failed = await report(jobId, 'backup', {
        status: 'FAILED',
        error: 'late',
      }).expect(200);
      expect(data<Job>(failed).status).toBe('COMPLETED');
    });

    it('allows one backup at a time and replays an idempotent request', async () => {
      const k = key();
      const first = data<Job>(
        await call('post', '/database/backups', { note: 'a' }, superAdmin, {
          'Idempotency-Key': k,
        }).expect(202),
      );
      const again = data<Job>(
        await call('post', '/database/backups', { note: 'a' }, superAdmin, {
          'Idempotency-Key': k,
        }).expect(202),
      );
      expect(again.jobId).toBe(first.jobId);
      expect(worker.requests).toHaveLength(1);
      expect(
        failure(
          await call(
            'post',
            '/database/backups',
            { note: 'different' },
            superAdmin,
            { 'Idempotency-Key': k },
          ),
        ),
      ).toMatchObject({ status: 422, code: 'SYSTEM_IDEMPOTENCY_CONFLICT' });
      expect(
        failure(await call('post', '/database/backups', {})),
      ).toMatchObject({ status: 409, code: 'SYSTEM_JOB_IN_PROGRESS' });
      expect(
        (
          await call('post', '/database/backups', {}, superAdmin, {
            'Idempotency-Key': 'short',
          })
        ).status,
      ).toBe(400);
    });

    it('records a failed dispatch without leaking the token', async () => {
      worker.failWith = new Error(
        'GitHub said no for token github_pat_integration0123456789 at postgresql://u:pw@ep-x.neon.tech/db',
      );
      const res = await call('post', '/database/backups', {});
      expect(res.status).toBe(502);
      const [row] = await store.db.select().from(systemJobs);
      expect(row.status).toBe('FAILED');
      expect(row.error).not.toMatch(/github_pat_|pw@/);
      expect(JSON.stringify(res.body)).not.toMatch(/github_pat_|pw@/);
    });

    it('deletes a backup only with the typed id, removing the file', async () => {
      const { backupId, key: objectKey } = await finishedBackup();
      expect(
        failure(
          await call('delete', `/database/backups/${backupId}?confirm=999`),
        ),
      ).toMatchObject({ status: 400, code: 'SYSTEM_CONFIRMATION_MISMATCH' });
      expect(
        (await call('delete', `/database/backups/${backupId}`)).status,
      ).toBe(400);
      await call(
        'delete',
        `/database/backups/${backupId}?confirm=${backupId}`,
      ).expect(200);
      expect(storage.objects.has(objectKey)).toBe(false);
      await call('get', `/database/backups/${backupId}`).expect(404);
      expect(
        data<{ items: unknown[] }>(await call('get', '/database/backups'))
          .items,
      ).toHaveLength(0);
    });

    it('pages the backup list', async () => {
      await finishedBackup();
      await finishedBackup();
      const page = data<{
        items: unknown[];
        totalCount: number;
        totalPages: number;
      }>(
        await call('get', '/database/backups?pageSize=1&pageNumber=2').expect(
          200,
        ),
      );
      expect(page).toMatchObject({ totalCount: 2, totalPages: 2 });
      expect(page.items).toHaveLength(1);
      expect((await call('get', '/database/backups?pageSize=101')).status).toBe(
        400,
      );
    });
  });

  describe('recovery points', () => {
    it('creates, lists and deletes only branches it made', async () => {
      const job = data<Job>(
        await call('post', '/database/recovery-points', {
          label: 'before-import',
        }).expect(202),
      );
      expect(job).toMatchObject({
        type: 'RECOVERY_POINT_CREATE',
        status: 'COMPLETED',
      });
      const id = job.details.recoveryPointId as string;
      const point = data<{
        recoveryPointId: string;
        name: string;
        sourceBranchId: string;
      }>(await call('get', `/database/recovery-points/${id}`).expect(200));
      expect(point.name).toMatch(/^rs-recovery-\d{14}-before-import$/);
      expect(point.sourceBranchId).toBe(DEV);
      expect(
        data<{ items: unknown[] }>(
          await call('get', '/database/recovery-points'),
        ).items,
      ).toHaveLength(1);

      // The default and development branches are not recovery points at all.
      expect(
        (await call('get', `/database/recovery-points/${neon.defaultBranchId}`))
          .status,
      ).toBe(404);
      expect(
        (
          await call(
            'delete',
            `/database/recovery-points/${neon.defaultBranchId}?confirm=${neon.defaultBranchId}`,
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await call(
            'delete',
            `/database/recovery-points/${DEV}?confirm=${DEV}`,
          )
        ).status,
      ).toBe(404);
      expect(neon.deleted).toEqual([]);

      expect(
        failure(
          await call('delete', `/database/recovery-points/${id}?confirm=wrong`),
        ),
      ).toMatchObject({ status: 400, code: 'SYSTEM_CONFIRMATION_MISMATCH' });
      await call(
        'delete',
        `/database/recovery-points/${id}?confirm=${id}`,
      ).expect(200);
      expect(neon.deleted).toEqual([id]);
    });

    it('refuses a protected recovery branch', async () => {
      const job = data<Job>(
        await call('post', '/database/recovery-points', {}).expect(202),
      );
      const id = job.details.recoveryPointId as string;
      neon.branches.get(id)!.isProtected = true;
      expect(
        failure(
          await call('delete', `/database/recovery-points/${id}?confirm=${id}`),
        ),
      ).toMatchObject({ status: 403, code: 'SYSTEM_PROTECTED_BRANCH' });
    });

    it('reports a plan limit and redacts Neon errors', async () => {
      neon.failWith = new Error(
        'branch limit exceeded for postgresql://u:topsecret@ep-1.neon.tech/db',
      );
      const res = await call('post', '/database/recovery-points', {});
      expect(res.status).toBe(502);
      const [row] = await store.db.select().from(systemJobs);
      expect(row.status).toBe('FAILED');
      expect(row.error).not.toContain('topsecret');
    });

    it('validates the label', async () => {
      for (const label of ['Bad Label', 'a_b', '-x', 'x'.repeat(40)]) {
        expect(
          (await call('post', '/database/recovery-points', { label })).status,
          label,
        ).toBe(400);
      }
    });
  });

  describe('restore', () => {
    const phrase = `RESTORE ${DEV}`;
    const upload = async (
      dump: Buffer,
      declared?: Partial<{ sha256: string; sizeBytes: number }>,
    ) => {
      const sha256 =
        declared?.sha256 ??
        (storage.put('scratch', dump), storage.objects.get('scratch')!.sha256);
      storage.objects.delete('scratch');
      const res = data<{ backupId: number; upload: { method: string } }>(
        await call('post', '/database/restore/upload-url', {
          filename: 'mine.dump',
          sizeBytes: declared?.sizeBytes ?? dump.length,
          sha256,
        }).expect(201),
      );
      return { ...res, sha256 };
    };
    const putUploaded = async (backupId: number, dump: Buffer) => {
      const result: unknown = await store.db.execute(
        `select storage_key from system_backups where backup_id = ${backupId}`,
      );
      const row = result as { rows: { storage_key: string }[] };
      storage.put(row.rows[0].storage_key, dump);
    };

    it('restores a system-generated dump through upload, validation, confirmation and the worker', async () => {
      const original = await finishedBackup();
      const dump = storage.objects.get(original.key)!.body;

      const { backupId, upload: signed } = await upload(dump);
      expect(signed.method).toBe('PUT');
      await putUploaded(backupId, dump);

      const preview = data<{
        restorable: boolean;
        confirmationPhrase: string;
        targetBranchId: string;
        consequences: string[];
        checks: { name: string; result: string }[];
      }>(
        await call('post', '/database/restore/validate', {
          type: 'BACKUP',
          backupId,
        }).expect(200),
      );
      expect(preview).toMatchObject({
        restorable: true,
        confirmationPhrase: phrase,
        targetBranchId: DEV,
      });
      expect(preview.checks.every((c) => c.result === 'passed')).toBe(true);
      expect(preview.consequences.length).toBeGreaterThan(1);

      // Typed confirmation and password are both required.
      expect(
        failure(
          await call('post', '/database/restore', {
            type: 'BACKUP',
            backupId,
            confirmation: 'RESTORE dev',
            password: PASSWORD,
          }),
        ),
      ).toMatchObject({ status: 400, code: 'SYSTEM_CONFIRMATION_MISMATCH' });
      expect(
        failure(
          await call('post', '/database/restore', {
            type: 'BACKUP',
            backupId,
            confirmation: phrase,
            password: 'wrong-password',
          }),
        ),
      ).toMatchObject({ status: 403, code: 'SYSTEM_REAUTH_FAILED' });
      expect(neon.branches.size).toBe(2); // nothing was created yet

      const k = key();
      const job = data<Job>(
        await call(
          'post',
          '/database/restore',
          {
            type: 'BACKUP',
            backupId,
            confirmation: phrase,
            password: PASSWORD,
          },
          superAdmin,
          { 'Idempotency-Key': k },
        ).expect(202),
      );
      expect(job).toMatchObject({ type: 'RESTORE_DUMP', status: 'QUEUED' });
      // A recovery point of the branch exists before the worker is asked to restore.
      const pre = job.details.preRestoreRecoveryPointId as string;
      expect(neon.branches.get(pre)?.name).toMatch(
        /^rs-recovery-\d+-pre-restore$/,
      );
      const request = worker.requests.at(-1)!;
      expect(request).toMatchObject({
        kind: 'restore',
        jobId: job.jobId,
        expectedSha256: original.sha256,
      });
      expect(Object.keys(request).sort()).toEqual([
        'backupId',
        'callbackUrl',
        'expectedSha256',
        'jobId',
        'kind',
        'objectKey',
      ]);

      // Replay returns the same job; a second restore is locked out.
      expect(
        data<Job>(
          await call(
            'post',
            '/database/restore',
            {
              type: 'BACKUP',
              backupId,
              confirmation: phrase,
              password: PASSWORD,
            },
            superAdmin,
            { 'Idempotency-Key': k },
          ).expect(202),
        ).jobId,
      ).toBe(job.jobId);
      expect(
        failure(
          await call('post', '/database/restore', {
            type: 'BACKUP',
            backupId,
            confirmation: phrase,
            password: PASSWORD,
          }),
        ),
      ).toMatchObject({ status: 409, code: 'SYSTEM_RESTORE_IN_PROGRESS' });

      await report(job.jobId, 'restore', {
        status: 'RUNNING',
        workflowRunId: '77',
      }).expect(200);
      expect(
        data<Job>(await call('get', `/database/restore/${job.jobId}`)).status,
      ).toBe('RUNNING');
      await report(job.jobId, 'restore', {
        status: 'COMPLETED',
        validation: { tables: 40, migrations: 23 },
      }).expect(200);
      const finished = data<Job>(
        await call('get', `/database/restore/${job.jobId}`),
      );
      expect(finished.status).toBe('COMPLETED');
      expect(finished.details.validation).toEqual({
        tables: 40,
        migrations: 23,
      });
      // The lock is free again.
      expect(neon.restores).toEqual([]); // dumps are restored by the worker, not by Neon
    });

    it('survives the restore replacing its own tables', async () => {
      const original = await finishedBackup();
      const dump = storage.objects.get(original.key)!.body;
      const { backupId } = await upload(dump);
      await putUploaded(backupId, dump);
      const job = data<Job>(
        await call('post', '/database/restore', {
          type: 'BACKUP',
          backupId,
          confirmation: phrase,
          password: PASSWORD,
        }).expect(202),
      );
      // pg_restore --clean replaced the system tables with an older dump's.
      await store.db.delete(systemJobs);
      await report(job.jobId, 'restore', { status: 'COMPLETED' }).expect(200);
      const list = data<{ items: Job[] }>(await call('get', '/jobs'));
      expect(list.items.find((j) => j.jobId === job.jobId)?.status).toBe(
        'COMPLETED',
      );
      expect(list.items.some((j) => j.type === 'BACKUP')).toBe(true);
    });

    it('refuses invalid, corrupted, mismatched and foreign files', async () => {
      // Not a custom-format archive.
      const text = Buffer.from('SELECT 1; DROP TABLE customers;');
      const a = await upload(text);
      await putUploaded(a.backupId, text);
      const bad = data<{
        restorable: boolean;
        checks: { name: string; result: string }[];
      }>(
        await call('post', '/database/restore/validate', {
          type: 'BACKUP',
          backupId: a.backupId,
        }).expect(200),
      );
      expect(bad.restorable).toBe(false);
      expect(
        bad.checks.filter((c) => c.result === 'failed').map((c) => c.name),
      ).toEqual(expect.arrayContaining(['format', 'origin']));
      expect(
        failure(
          await call('post', '/database/restore', {
            type: 'BACKUP',
            backupId: a.backupId,
            confirmation: phrase,
            password: PASSWORD,
          }),
        ),
      ).toMatchObject({ status: 422, code: 'SYSTEM_BACKUP_INVALID' });

      // Right magic, but not made by this system.
      const foreign = Buffer.from('PGDMPforeign');
      const b = await upload(foreign);
      await putUploaded(b.backupId, foreign);
      const foreignPreview = data<{
        checks: { name: string; result: string }[];
      }>(
        await call('post', '/database/restore/validate', {
          type: 'BACKUP',
          backupId: b.backupId,
        }),
      );
      expect(
        foreignPreview.checks.find((c) => c.name === 'origin'),
      ).toMatchObject({ result: 'failed' });

      // Corrupted after upload: the stored checksum differs from the declared one.
      const original = await finishedBackup();
      const good = storage.objects.get(original.key)!.body;
      const c = await upload(good);
      await putUploaded(
        c.backupId,
        Buffer.concat([good, Buffer.from('corrupt')]),
      );
      const corrupted = data<{
        restorable: boolean;
        checks: { name: string; result: string }[];
      }>(
        await call('post', '/database/restore/validate', {
          type: 'BACKUP',
          backupId: c.backupId,
        }),
      );
      expect(corrupted.restorable).toBe(false);
      expect(
        corrupted.checks
          .filter((x) => x.result === 'failed')
          .map((x) => x.name),
      ).toEqual(expect.arrayContaining(['checksum', 'size']));

      // Never uploaded.
      const d = await upload(good);
      const missing = data<{ restorable: boolean; checks: { name: string }[] }>(
        await call('post', '/database/restore/validate', {
          type: 'BACKUP',
          backupId: d.backupId,
        }),
      );
      expect(missing.restorable).toBe(false);

      // Nothing started a restore or reached the worker.
      expect(worker.requests.filter((r) => r.kind === 'restore')).toHaveLength(
        0,
      );
      expect(
        await store.db
          .select()
          .from(systemJobs)
          .then((rows) => rows.filter((r) => r.type.startsWith('RESTORE'))),
      ).toHaveLength(0);
    });

    it('validates the upload request', async () => {
      const ok = { filename: 'a.dump', sizeBytes: 10, sha256: 'a'.repeat(64) };
      for (const change of [
        { filename: 'a.sql' },
        { filename: '../a.dump' },
        { filename: 'a/b.dump' },
        { sizeBytes: 0 },
        { sizeBytes: 3 * 1024 ** 3 },
        { sha256: 'xyz' },
        { sha256: 'A'.repeat(64) },
      ]) {
        expect(
          (
            await call('post', '/database/restore/upload-url', {
              ...ok,
              ...change,
            })
          ).status,
          JSON.stringify(change),
        ).toBe(400);
      }
    });

    it('restores from a recovery point through Neon and validates the database afterwards', async () => {
      const point = data<Job>(
        await call('post', '/database/recovery-points', {
          label: 'good-state',
        }).expect(202),
      );
      const id = point.details.recoveryPointId as string;
      const preview = data<{ restorable: boolean; source: string }>(
        await call('post', '/database/restore/validate', {
          type: 'RECOVERY_POINT',
          recoveryPointId: id,
        }).expect(200),
      );
      expect(preview.restorable).toBe(true);

      const job = data<Job>(
        await call('post', '/database/restore', {
          type: 'RECOVERY_POINT',
          recoveryPointId: id,
          confirmation: phrase,
          password: PASSWORD,
        }).expect(202),
      );
      expect(job).toMatchObject({
        type: 'RESTORE_RECOVERY_POINT',
        status: 'RUNNING',
      });
      expect(neon.restores).toEqual([
        expect.objectContaining({ branchId: DEV, sourceBranchId: id }),
      ]);
      expect(job.details.preRestoreRecoveryPointId).toBeTruthy();

      const done = data<Job>(
        await call('get', `/database/restore/${job.jobId}`).expect(200),
      );
      expect(done.status).toBe('COMPLETED');
      expect(
        (done.details.validation as { name: string; result: string }[]).map(
          (c) => c.name,
        ),
      ).toEqual(['connection', 'schema', 'migrations', 'customers']);
    });

    it('restores a point in time inside the history window only', async () => {
      const inside = new Date(Date.now() - 3600_000).toISOString();
      const job = data<Job>(
        await call('post', '/database/restore', {
          type: 'TIMESTAMP',
          timestamp: inside,
          confirmation: phrase,
          password: PASSWORD,
        }).expect(202),
      );
      expect(neon.restores[0]).toMatchObject({
        branchId: DEV,
        sourceBranchId: DEV,
        sourceTimestamp: new Date(inside),
      });
      expect(neon.restores[0].preserveUnderName).toContain(`${job.jobId}`);
      await call('get', `/database/restore/${job.jobId}`).expect(200);

      for (const timestamp of [
        new Date(Date.now() - 48 * 3600_000).toISOString(),
        new Date(Date.now() + 3600_000).toISOString(),
      ]) {
        const res = await call('post', '/database/restore', {
          type: 'TIMESTAMP',
          timestamp,
          confirmation: phrase,
          password: PASSWORD,
        });
        expect(failure(res), timestamp).toMatchObject({
          status: 422,
          code: 'SYSTEM_BACKUP_INVALID',
        });
      }
      expect(
        (
          await call('post', '/database/restore', {
            type: 'TIMESTAMP',
            timestamp: 'yesterday',
            confirmation: phrase,
            password: PASSWORD,
          })
        ).status,
      ).toBe(400);
    });

    it('never restores into a default or protected branch, nor without a recovery point', async () => {
      const when = new Date(Date.now() - 3600_000).toISOString();
      const body = {
        type: 'TIMESTAMP',
        timestamp: when,
        confirmation: phrase,
        password: PASSWORD,
      };
      neon.branches.get(DEV)!.isProtected = true;
      expect(
        failure(await call('post', '/database/restore', body)),
      ).toMatchObject({ status: 403, code: 'SYSTEM_PROTECTED_BRANCH' });
      neon.branches.get(DEV)!.isProtected = false;
      neon.branches.get(DEV)!.isDefault = true;
      expect(
        failure(await call('post', '/database/restore', body)),
      ).toMatchObject({ status: 403, code: 'SYSTEM_PROTECTED_BRANCH' });
      neon.branches.get(DEV)!.isDefault = false;

      // Fail closed: no pre-restore recovery point, no restore, and the lock is released.
      neon.failWith = new Error('boom');
      expect((await call('post', '/database/restore', body)).status).toBe(502);
      expect(neon.restores).toEqual([]);
      neon.failWith = null;
      await call('post', '/database/restore', body).expect(202);
    });

    it('lets only one of many concurrent restores start', async () => {
      const when = new Date(Date.now() - 3600_000).toISOString();
      const body = {
        type: 'TIMESTAMP',
        timestamp: when,
        confirmation: phrase,
        password: PASSWORD,
      };
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          call('post', '/database/restore', body),
        ),
      );
      const statuses = results.map((r) => r.status).sort();
      expect(statuses.filter((s) => s === 202)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(4);
      expect(neon.restores).toHaveLength(1);
    });

    it('frees the lock of a restore that never reported back, after its deadline', async () => {
      const when = new Date(Date.now() - 3600_000).toISOString();
      const body = {
        type: 'TIMESTAMP',
        timestamp: when,
        confirmation: phrase,
        password: PASSWORD,
      };
      const job = data<Job>(
        await call('post', '/database/restore', body).expect(202),
      );
      expect(
        failure(await call('post', '/database/restore', body)),
      ).toMatchObject({ status: 409 });
      await store.db
        .update(systemJobs)
        .set({ deadlineAt: new Date(Date.now() - 1000) })
        .where(eq(systemJobs.jobId, job.jobId));
      await call('post', '/database/restore', body).expect(202);
      const old = data<Job>(await call('get', `/jobs/${job.jobId}`));
      expect(old).toMatchObject({ status: 'FAILED' });
      expect(old.error).toContain('deadline');
    });

    it('fails the restore when Neon reports a failed operation', async () => {
      const when = new Date(Date.now() - 3600_000).toISOString();
      const job = data<Job>(
        await call('post', '/database/restore', {
          type: 'TIMESTAMP',
          timestamp: when,
          confirmation: phrase,
          password: PASSWORD,
        }).expect(202),
      );
      neon.failOperation('op-restore-1');
      const failed = data<Job>(
        await call('get', `/database/restore/${job.jobId}`),
      );
      expect(failed.status).toBe('FAILED');
      expect(failed.error).toBeTruthy();
      expect(failed.details.preRestoreRecoveryPointId).toBeTruthy(); // the way back is still named
    });

    it('does not accept a finished restore job id on the backup job', async () => {
      const k = await finishedBackup();
      const { job } = data<{ job: Job }>(
        await call('get', `/database/backups/${k.backupId}/status`),
      );
      expect((await call('get', `/database/restore/${job.jobId}`)).status).toBe(
        404,
      );
    });
  });

  describe('application', () => {
    const redeploy = (
      confirmation = 'REDEPLOY dev',
      token = superAdmin,
      headers: Record<string, string> = {},
    ) =>
      call('post', '/application/redeploy', { confirmation }, token, headers);

    it('triggers the development hook once, with typed confirmation, and records it', async () => {
      expect(failure(await redeploy('REDEPLOY main'))).toMatchObject({
        status: 400,
        code: 'SYSTEM_CONFIRMATION_MISMATCH',
      });
      expect(app.triggers).toBe(0);
      const job = data<Job>(await redeploy().expect(202));
      expect(job).toMatchObject({ type: 'REDEPLOY', status: 'COMPLETED' });
      expect(app.triggers).toBe(1);

      // Repeated requests are held back by the cooldown.
      expect(failure(await redeploy())).toMatchObject({
        status: 429,
        code: 'SYSTEM_REDEPLOY_COOLDOWN',
      });
      expect(app.triggers).toBe(1);

      const list = data<{
        items: { branch: string; state: string; triggeredBy: number }[];
        totalCount: number;
      }>(await call('get', '/application/deployments').expect(200));
      expect(list.totalCount).toBe(1);
      expect(list.items[0]).toMatchObject({
        branch: 'dev',
        state: 'TRIGGERED',
      });
      const status = data<{
        manager: string;
        branch: string;
        redeployConfigured: boolean;
        latestDeployment: { state: string } | null;
      }>(await call('get', '/application/status').expect(200));
      expect(status).toMatchObject({
        manager: 'fake',
        branch: 'dev',
        redeployConfigured: true,
      });
    });

    it('shows the deployment Vercel reports, and checks health once it is ready', async () => {
      await redeploy().expect(202);
      app.remote = [
        {
          id: 'dpl_1',
          url: 'https://rs-dev-abc.vercel.app',
          state: 'READY',
          target: null,
          branch: 'dev',
          createdAt: new Date(Date.now() + 1000),
        },
      ];
      const status = data<{
        latestDeployment: {
          state: string;
          url: string;
          vercelDeploymentId: string;
          result: string;
          healthStatus: string;
        };
      }>(await call('get', '/application/status').expect(200));
      expect(status.latestDeployment).toMatchObject({
        state: 'READY',
        url: 'https://rs-dev-abc.vercel.app',
        vercelDeploymentId: 'dpl_1',
        result: 'succeeded',
        healthStatus: 'healthy',
      });
      expect(
        data<{ ok: boolean }>(
          await call('get', '/application/health').expect(200),
        ).ok,
      ).toBe(true);
    });

    it('lets only one redeploy run when requests arrive together', async () => {
      const results = await Promise.all(
        Array.from({ length: 4 }, () => redeploy()),
      );
      expect(results.filter((r) => r.status === 202)).toHaveLength(1);
      expect(app.triggers).toBe(1);
    });

    it('replays an idempotent redeploy without triggering again', async () => {
      const k = key();
      const first = data<Job>(
        await redeploy('REDEPLOY dev', superAdmin, {
          'Idempotency-Key': k,
        }).expect(202),
      );
      const again = data<Job>(
        await redeploy('REDEPLOY dev', superAdmin, {
          'Idempotency-Key': k,
        }).expect(202),
      );
      expect(again.jobId).toBe(first.jobId);
      expect(app.triggers).toBe(1);
    });

    it('records a failed trigger and keeps secrets out of it', async () => {
      app.trigger = () =>
        Promise.reject(
          new Error(
            'POST https://api.vercel.com/v1/integrations/deploy/prj_x/hooksecret123 failed',
          ),
        );
      const res = await redeploy();
      expect(res.status).toBe(502);
      const [row] = await store.db.select().from(systemJobs);
      expect(row).toMatchObject({ type: 'REDEPLOY', status: 'FAILED' });
      expect(row.error).not.toContain('hooksecret123');
    });
  });

  describe('jobs', () => {
    it('lists and filters the job history', async () => {
      await finishedBackup();
      await call('post', '/database/recovery-points', {}).expect(202);
      const all = data<{ items: Job[]; totalCount: number }>(
        await call('get', '/jobs').expect(200),
      );
      expect(all.totalCount).toBe(2);
      expect(all.items[0].type).toBe('RECOVERY_POINT_CREATE'); // newest first
      expect(
        data<{ items: Job[] }>(await call('get', '/jobs?type=BACKUP')).items,
      ).toHaveLength(1);
      expect(
        data<{ items: Job[] }>(await call('get', '/jobs?status=FAILED')).items,
      ).toHaveLength(0);
      expect((await call('get', '/jobs?type=SHELL')).status).toBe(400);
      expect((await call('get', '/jobs?status=DONE')).status).toBe(400);
    });

    it('reports which integrations are set up without any value', async () => {
      const overview = data<{
        integrations: Record<string, boolean>;
        retentionDays: number;
      }>(await call('get', '/overview').expect(200));
      expect(overview.integrations).toMatchObject({
        neon: true,
        objectStorage: true,
        githubActions: true,
        vercelDeployHook: true,
        vercelApi: false,
      });
      expect(JSON.stringify(overview)).not.toMatch(
        /napi_|github_pat_|integration-secret|hooksecret/,
      );
    });
  });
});
