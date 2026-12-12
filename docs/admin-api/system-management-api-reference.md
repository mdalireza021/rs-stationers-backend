# System management API: reference for the mobile team

This page covers the **system management** endpoints of the admin API: database backups, Neon
recovery points, database restore, the job history, and redeploying the application. It is written for
the Flutter team. Every example response below was captured from the real code running against a
real PostgreSQL, with the external services (Neon, GitHub, the bucket, Vercel) replaced by in-memory
fakes, so field names and status codes are exact. Values such as ids and URLs are examples.

| Guide                                                                | Covers                                                                               |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [system-database-backup.md](system-database-backup.md)               | Portable `.dump` backups, download, Neon recovery points                             |
| [system-database-restore.md](system-database-restore.md)             | Upload a `.dump`, validate, restore from a file, a recovery point or a point in time |
| [system-application-management.md](system-application-management.md) | Redeploy the development application, deployment history, health                     |
| This page                                                            | Conventions shared by all of them, permissions, errors, jobs                         |

The generated per-area references ([system-database-backups.md](system-database-backups.md),
[system-recovery-points.md](system-recovery-points.md), [system-restore.md](system-restore.md),
[system-jobs.md](system-jobs.md), [system-application.md](system-application.md)) and
[openapi-admin.json](openapi-admin.json) list the same routes with their schemas. Use the OpenAPI file
to generate Dart models.

## What this is, and what it is not

- It manages the **development / test** environment only: the Neon branch named by `NEON_DEV_BRANCH_ID`
  and the Vercel deployment of the development branch. The routes answer **503
  `SYSTEM_MANAGEMENT_DISABLED`** on any server where `SYSTEM_MANAGEMENT_ENABLED` is not `true`, and the
  server refuses to start with it on in a Vercel production deployment.
- An integration whose credentials are missing answers **503 `SYSTEM_INTEGRATION_NOT_CONFIGURED`**, and
  `errors` names the missing variables. Nothing pretends to work. `GET /admin/system/overview` shows
  which integrations are set up (true/false only).
- "Redeploy" is a Vercel redeploy. It is not an operating system restart.

## Base URL and headers

Base URL `https://<the development or preview deployment>/api/v1`. Not the production URL: system
management is switched off there.

| Header            | Value                                                                       |
| ----------------- | --------------------------------------------------------------------------- |
| `deviceId`        | Your install id. Required on every request.                                 |
| `Token`           | The customer JWT from sign-in, raw, no `Bearer`.                            |
| `Content-Type`    | `application/json`                                                          |
| `Idempotency-Key` | Optional on routes that start a job, 16-64 characters of `A-Z a-z 0-9 - _`. |

There is no separate admin sign-in. Administrators are customers with the `Administrators` role;
**super administrators** have the `SuperAdministrators` role. A super administrator is made on the
server with `npm run admin:grant -- --email <email> --role SuperAdministrators`. The admin API cannot
assign that role, and an administrator cannot change a super administrator's account.

## Permissions

| Permission                        | Administrators | Super administrators | Routes                                                                                          |
| --------------------------------- | :------------: | :------------------: | ----------------------------------------------------------------------------------------------- |
| `system.database.backup`          |      yes       |         yes          | create, list, get, poll, download and delete backups; create recovery points; get an upload URL |
| `system.database.recovery.read`   |      yes       |         yes          | list and get recovery points                                                                    |
| `system.database.recovery.manage` |       no       |         yes          | delete a recovery point                                                                         |
| `system.database.restore`         |       no       |         yes          | validate a restore source, start a restore, poll a restore                                      |
| `system.application.read`         |      yes       |         yes          | application status, deployments, health                                                         |
| `system.application.redeploy`     |       no       |         yes          | redeploy                                                                                        |
| `system.jobs.read`                |      yes       |         yes          | overview, job history                                                                           |

Without a `Token` the answer is **401**. With a `Token` that lacks the permission it is **403**. Hide the
restore, delete-recovery-point and redeploy buttons for accounts without the role, but rely on the
server's answer.

## Response envelope

Success (the payload is always in `data`):

```json
{
  "success": true,
  "message": "Backup queued",
  "timestamp": "2026-12-12T16:56:46.662Z",
  "data": {}
}
```

Error:

```json
{
  "success": false,
  "message": "A restore is already running",
  "statusCode": 409,
  "timestamp": "2026-12-12T16:56:47.581Z",
  "path": "/api/v1/admin/system/database/restore",
  "code": "SYSTEM_RESTORE_IN_PROGRESS",
  "errors": ["Restore job 3 is still QUEUED"]
}
```

`message` is for people, `code` (when present) is for your `switch`, `errors` lists the details.
Validation errors (400) have no `code`; `errors` lists one line per invalid field, for example:

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T16:56:47.918Z",
  "path": "/api/v1/admin/system/jobs",
  "errors": [
    "type must be one of the following values: BACKUP, BACKUP_DELETE, RECOVERY_POINT_CREATE, RECOVERY_POINT_DELETE, RESTORE_DUMP, RESTORE_RECOVERY_POINT, REDEPLOY"
  ]
}
```

### Error codes

| HTTP | `code`                              | Meaning                                                                                                                 |
| ---- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 400  | (none)                              | Invalid body, query or path. `errors` lists every problem.                                                              |
| 400  | `SYSTEM_INVALID`                    | A rule of the request is broken (for example `backupId` missing for a `BACKUP` restore).                                |
| 400  | `SYSTEM_CONFIRMATION_MISMATCH`      | The typed confirmation or `?confirm=` did not match. `errors` says what to type.                                        |
| 401  | (none)                              | No or invalid `Token`.                                                                                                  |
| 401  | `SYSTEM_WORKER_TOKEN_INVALID`       | Internal worker route only. Never seen by the app.                                                                      |
| 403  | (none)                              | The account lacks the permission.                                                                                       |
| 403  | `SYSTEM_REAUTH_FAILED`              | The password sent to confirm a restore is wrong. Wrong passwords count towards the normal sign-in lockout.              |
| 403  | `SYSTEM_PROTECTED_BRANCH`           | The branch is the default, a protected branch, or the development branch.                                               |
| 404  | `SYSTEM_NOT_FOUND`                  | No such job, backup, recovery point or restore.                                                                         |
| 409  | `SYSTEM_RESTORE_IN_PROGRESS`        | A restore is unfinished. Only one runs at a time.                                                                       |
| 409  | `SYSTEM_JOB_IN_PROGRESS`            | A backup or redeploy is already running.                                                                                |
| 409  | `SYSTEM_BACKUP_NOT_READY`           | The backup is not `AVAILABLE` yet.                                                                                      |
| 409  | `SYSTEM_PLAN_LIMIT`                 | The Neon plan refused (for example the branch limit).                                                                   |
| 422  | `SYSTEM_IDEMPOTENCY_CONFLICT`       | The `Idempotency-Key` was used with a different request.                                                                |
| 422  | `SYSTEM_BACKUP_INVALID`             | The restore source failed verification; `errors` lists the failed checks.                                               |
| 429  | (none)                              | Rate limit; wait `Retry-After` seconds.                                                                                 |
| 429  | `SYSTEM_REDEPLOY_COOLDOWN`          | A redeploy was triggered a moment ago.                                                                                  |
| 502  | `SYSTEM_UPSTREAM_FAILED`            | Neon, GitHub, the bucket or Vercel refused or did not answer. The message is redacted. The job is recorded as `FAILED`. |
| 503  | `SYSTEM_MANAGEMENT_DISABLED`        | System management is off on this server.                                                                                |
| 503  | `SYSTEM_INTEGRATION_NOT_CONFIGURED` | A credential is missing; `errors` names the variables.                                                                  |

### Rate limits

Counted per signed-in account; the answer is 429 with a `Retry-After` header.

| Group     | Limit           | Routes                                                             |
| --------- | --------------- | ------------------------------------------------------------------ |
| read      | 120 a minute    | every `GET`                                                        |
| write     | 10 a minute     | create backup / recovery point, upload URL, validate, download URL |
| sensitive | 5 in 10 minutes | restore, any delete, redeploy                                      |

## Asynchronous jobs

Backups, restores, recovery points and redeploys are **jobs**. The route that starts one answers **202
Accepted** at once with the job; it never waits for `pg_dump` or `pg_restore`.

```json
{
  "success": true,
  "message": "Backup queued",
  "data": {
    "jobId": 1,
    "type": "BACKUP",
    "status": "QUEUED",
    "backupId": 1,
    "filename": "rs-stationers-20261212165646.dump",
    "sizeBytes": null,
    "sha256": null,
    "sourceBranchId": "br-dev-123456",
    "targetBranchId": null,
    "pgVersion": null,
    "startedAt": null,
    "completedAt": null,
    "durationMs": null,
    "initiatedBy": 3,
    "error": null,
    "workflowRunId": null,
    "createdAt": "2026-12-12T16:56:46.653Z",
    "details": {
      "note": "before the price update"
    }
  },
  "timestamp": "2026-12-12T16:56:46.662Z"
}
```

### Job fields

| Field                              | Type             | Notes                                                                                                                             |
| ---------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `jobId`                            | int              | Poll `GET /admin/system/jobs/{jobId}`.                                                                                            |
| `type`                             | string           | `BACKUP`, `BACKUP_DELETE`, `RECOVERY_POINT_CREATE`, `RECOVERY_POINT_DELETE`, `RESTORE_DUMP`, `RESTORE_RECOVERY_POINT`, `REDEPLOY` |
| `status`                           | string           | See the lifecycle below.                                                                                                          |
| `backupId`                         | int or null      | The backup this job makes, restores or deletes.                                                                                   |
| `filename`, `sizeBytes`, `sha256`  |                  | The `.dump` file, once known. `sha256` is lower case hex.                                                                         |
| `sourceBranchId`, `targetBranchId` | string or null   | Neon branch ids (`br-...`): where data came from and where it went.                                                               |
| `pgVersion`                        | string or null   | PostgreSQL server version of the dumped database.                                                                                 |
| `startedAt`, `completedAt`         | ISO 8601 or null | `startedAt` stays null when the worker never reported `RUNNING`.                                                                  |
| `durationMs`                       | int or null      | Set when the job finishes.                                                                                                        |
| `initiatedBy`                      | int              | `customerId` of the administrator.                                                                                                |
| `error`                            | string or null   | Why it failed. Already redacted: never a connection string, token or signed URL.                                                  |
| `workflowRunId`                    | string or null   | The GitHub Actions run, for support.                                                                                              |
| `details`                          | object           | Facts per type, for example `recoveryPointId`, `preRestoreRecoveryPointId`, `validation`.                                         |

### Lifecycle

```text
PENDING -> QUEUED -> RUNNING -> COMPLETED
                             \-> FAILED
                  (any unfinished state) -> CANCELLED
```

- `PENDING` is recorded, not yet handed to a worker. `QUEUED` is handed to the worker. `RUNNING` means
  the worker started. `COMPLETED`, `FAILED` and `CANCELLED` are final: a late or repeated report from a
  worker can never reopen a finished job.
- A job that has not finished 90 minutes after it started is marked `FAILED` ("did not report back
  before its deadline"). This also frees the restore lock.
- Poll every **3-5 seconds** while a job is open and stop when `status` is `COMPLETED`, `FAILED` or
  `CANCELLED`. Back off to 15 seconds after a minute. Do not poll for more than about 30 minutes in the
  UI; show the job id and let the user come back through the job history.

### Idempotency

Send an `Idempotency-Key` on routes that start a job (`POST` backups, recovery points, restore,
redeploy, and `DELETE` recovery point). Generate one UUID per user action and **reuse it for retries** of
the same action after a timeout or a lost connection:

- same key and same request: the **first job is returned again** (still 202) and nothing new starts;
- same key and a different request: **422 `SYSTEM_IDEMPOTENCY_CONFLICT`**.

A key is remembered per administrator.

```json
{
  "success": false,
  "message": "This Idempotency-Key was already used with a different request",
  "statusCode": 422,
  "timestamp": "2026-12-12T16:56:46.720Z",
  "path": "/api/v1/admin/system/database/backups",
  "code": "SYSTEM_IDEMPOTENCY_CONFLICT",
  "errors": ["This Idempotency-Key was already used with a different request"]
}
```

### Job history

`GET /admin/system/jobs?pageNumber=1&pageSize=20&type=BACKUP&status=FAILED` (permission
`system.jobs.read`). Newest first. `type` and `status` are optional filters; an unknown value is a 400.

```json
{
  "success": true,
  "message": "System jobs",
  "data": {
    "pageNumber": 1,
    "pageSize": 3,
    "totalCount": 6,
    "totalPages": 2,
    "items": [
      {
        "jobId": 6,
        "type": "RECOVERY_POINT_CREATE",
        "status": "COMPLETED",
        "backupId": null,
        "filename": null,
        "sizeBytes": null,
        "sha256": null,
        "sourceBranchId": "br-dev-123456",
        "targetBranchId": null,
        "pgVersion": null,
        "startedAt": "2026-12-12T16:56:47.883Z",
        "completedAt": "2026-12-12T16:56:47.885Z",
        "durationMs": 2,
        "initiatedBy": 3,
        "error": null,
        "workflowRunId": null,
        "createdAt": "2026-12-12T16:56:47.882Z",
        "details": {
          "reason": "before restore job 5",
          "operationIds": ["op-br-fake-300000"],
          "recoveryPointId": "br-fake-300000",
          "recoveryPointName": "rs-recovery-20261212165647-pre-restore"
        }
      },
      {
        "jobId": 5,
        "type": "RESTORE_RECOVERY_POINT",
        "status": "COMPLETED",
        "backupId": null,
        "filename": null,
        "sizeBytes": null,
        "sha256": null,
        "sourceBranchId": "br-dev-123456",
        "targetBranchId": "br-dev-123456",
        "pgVersion": null,
        "startedAt": "2026-12-12T16:56:47.889Z",
        "completedAt": "2026-12-12T16:56:47.900Z",
        "durationMs": 11,
        "initiatedBy": 3,
        "error": null,
        "workflowRunId": null,
        "createdAt": "2026-12-12T16:56:47.880Z",
        "details": {
          "source": "br-dev-123456 as of 2026-12-12T15:56:47.657Z",
          "timestamp": "2026-12-12T15:56:47.657Z",
          "validation": [
            {
              "name": "connection",
              "detail": "select 1: 1",
              "result": "passed"
            },
            {
              "name": "schema",
              "detail": "tables: 58",
              "result": "passed"
            },
            {
              "name": "migrations",
              "detail": "applied migrations: 23",
              "result": "passed"
            },
            {
              "name": "customers",
              "detail": "customers: 3",
              "result": "passed"
            }
          ],
          "operationIds": ["op-restore-1"],
          "preRestoreJobId": 6,
          "preRestoreRecoveryPointId": "br-fake-300000"
        }
      },
      {
        "jobId": 4,
        "type": "RECOVERY_POINT_CREATE",
        "status": "COMPLETED",
        "backupId": null,
        "filename": null,
        "sizeBytes": null,
        "sha256": null,
        "sourceBranchId": "br-dev-123456",
        "targetBranchId": null,
        "pgVersion": null,
        "startedAt": "2026-12-12T16:56:47.348Z",
        "completedAt": "2026-12-12T16:56:47.351Z",
        "durationMs": 3,
        "initiatedBy": 3,
        "error": null,
        "workflowRunId": null,
        "createdAt": "2026-12-12T16:56:47.343Z",
        "details": {
          "reason": "before restore job 3",
          "operationIds": ["op-br-fake-200000"],
          "recoveryPointId": "br-fake-200000",
          "recoveryPointName": "rs-recovery-20261212165647-pre-restore"
        }
      }
    ]
  },
  "timestamp": "2026-12-12T16:56:47.909Z"
}
```

`GET /admin/system/jobs/{jobId}` returns one job in the same shape.

### Pagination

List routes take `pageNumber` (from 1, at most 10000) and `pageSize` (1-100, default 20) and return:

```json
{
  "pageNumber": 1,
  "pageSize": 20,
  "totalCount": 42,
  "totalPages": 3,
  "items": []
}
```

### Overview

`GET /admin/system/overview` (permission `system.jobs.read`) tells the app which features to show:

```json
{
  "success": true,
  "message": "System overview",
  "data": {
    "integrations": {
      "neon": true,
      "githubActions": true,
      "objectStorage": true,
      "workerCallback": true,
      "vercelDeployHook": true,
      "vercelApi": false,
      "healthCheck": true
    },
    "retentionDays": 30,
    "backupCount": 2,
    "backupBytes": 24,
    "bucketBytes": 12
  },
  "timestamp": "2026-12-12T16:56:47.923Z"
}
```

`integrations` is `true` for each part that is configured on the server, never a value. Show the
backup button only when `neon`, `objectStorage`, `githubActions` and `workerCallback` are all true;
show redeploy only when `vercelDeployHook` is true. `backupBytes` is the sum of backups in the history;
`bucketBytes` is what the bucket itself holds (null when storage is not set up or unreachable).

## Security notes for the app

- The app never receives database credentials, storage credentials or GitHub tokens, and never sees
  an internal path. The only secrets that reach it are **signed URLs** valid for about five minutes
  (the `request` object of a download or upload). Do not store, log or share them; ask again when one
  expires.
- Restore asks for the account **password** again (there is no multi-factor sign-in yet) and a typed
  confirmation. Send the password only in that request, never keep it.
- Every change and every download is written to the activity log with the administrator's id.
- Treat `error` text as display-only. Do not parse it.

## Flutter integration

Polling a job (uses `package:http`):

```dart
Future<Map<String, dynamic>> waitForJob(int jobId) async {
  var delay = const Duration(seconds: 3);
  final deadline = DateTime.now().add(const Duration(minutes: 30));
  while (DateTime.now().isBefore(deadline)) {
    final res = await http.get(
      Uri.parse('$baseUrl/admin/system/jobs/$jobId'),
      headers: {'deviceId': deviceId, 'Token': token},
    );
    final job = (jsonDecode(res.body) as Map<String, dynamic>)['data'] as Map<String, dynamic>;
    if (const {'COMPLETED', 'FAILED', 'CANCELLED'}.contains(job['status'])) return job;
    await Future.delayed(delay);
    if (delay < const Duration(seconds: 15)) delay += const Duration(seconds: 2);
  }
  throw TimeoutException('Job $jobId is still open; check the job history later');
}
```

Show `status` as a stepper (Queued, Running, Done) and, on `FAILED`, the `error` text plus the job id.
Keep the `Idempotency-Key` in memory while the request is in flight and reuse it if you retry.

Uploading and downloading files go to the **bucket**, not to the API: no `deviceId` or `Token`
header, and no JSON. See the restore and backup guides for the exact requests.
