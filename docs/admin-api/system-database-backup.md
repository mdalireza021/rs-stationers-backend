# System management: database backups and recovery points

Read [system-management-api-reference.md](system-management-api-reference.md) first for the headers,
the error codes, job polling and idempotency. All paths are relative to the base URL
(`.../api/v1`).

There are two kinds of backup of the **development database**:

|            | Portable backup                                                        | Neon recovery point                                                        |
| ---------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| What it is | A downloadable PostgreSQL file: `.dump`, `pg_dump -Fc` (custom format) | A Neon branch copied from the development branch                           |
| Made by    | A GitHub Actions worker, stored in a private bucket                    | Neon, instantly (copy-on-write)                                            |
| Use it to  | Keep, download, move to another database, restore                      | Return the branch to an earlier state in seconds                           |
| Limits     | Retention (`BACKUP_RETENTION_DAYS`, default 30)                        | The Neon plan limits the number of branches (Free and Launch 10, Scale 25) |

## Portable backups

### Start a backup

`POST /admin/system/database/backups` - permission `system.database.backup`, rate limit "write".
Optional header `Idempotency-Key`.

```json
{ "note": "before the price update" }
```

`note` is optional (at most 120 characters). Answer **202** with the job (see the reference page). The
worker dumps the development branch with `pg_dump --format=custom --no-owner --no-privileges` over
Neon's direct connection, checks the archive can be read, computes its SHA-256, uploads it to the
private bucket and reports back. Poll the backup (below) until its status is `AVAILABLE`.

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

Errors: 409 `SYSTEM_JOB_IN_PROGRESS` (another backup is running), 422 `SYSTEM_IDEMPOTENCY_CONFLICT`,
503 (not configured; `errors` names the variables), 502 `SYSTEM_UPSTREAM_FAILED` (GitHub refused the
workflow; the job is recorded `FAILED`).

```json
{
  "success": false,
  "message": "The same kind of job is already running",
  "statusCode": 409,
  "timestamp": "2026-12-12T16:56:46.710Z",
  "path": "/api/v1/admin/system/database/backups",
  "code": "SYSTEM_JOB_IN_PROGRESS",
  "errors": ["Backup job 1 is still QUEUED"]
}
```

### Poll a backup

`GET /admin/system/database/backups/{id}/status` - permission `system.database.backup`. `{id}` is the
`backupId` of the job. Returns the backup's status and its job:

```json
{
  "success": true,
  "message": "Backup status",
  "data": {
    "backupId": 1,
    "status": "AVAILABLE",
    "job": {
      "jobId": 1,
      "type": "BACKUP",
      "status": "COMPLETED",
      "backupId": 1,
      "filename": "rs-stationers-20261212165646.dump",
      "sizeBytes": 12,
      "sha256": "b075027be07b8d128ad2c94e414df7b83018c3aee31006f4daa74a7d1c25937b",
      "sourceBranchId": "br-dev-123456",
      "targetBranchId": null,
      "pgVersion": "17.5",
      "startedAt": null,
      "completedAt": "2026-12-12T16:56:46.733Z",
      "durationMs": 80,
      "initiatedBy": 3,
      "error": null,
      "workflowRunId": "123456789",
      "createdAt": "2026-12-12T16:56:46.653Z",
      "details": {
        "note": "before the price update"
      }
    }
  },
  "timestamp": "2026-12-12T16:56:46.746Z"
}
```

Backup `status` values: `PENDING` (queued), `RUNNING`, `AVAILABLE` (ready: downloadable and
restorable), `FAILED`, `DELETED`. Uploaded files also use `PENDING_UPLOAD`, `VALID` and `INVALID` (see
the restore guide).

### List and get

`GET /admin/system/database/backups?pageNumber=1&pageSize=20` - newest first, deleted backups left out.

```json
{
  "success": true,
  "message": "Backups",
  "data": {
    "pageNumber": 1,
    "pageSize": 20,
    "totalCount": 1,
    "totalPages": 1,
    "items": [
      {
        "backupId": 1,
        "origin": "GENERATED",
        "status": "AVAILABLE",
        "filename": "rs-stationers-20261212165646.dump",
        "sizeBytes": 12,
        "sha256": "b075027be07b8d128ad2c94e414df7b83018c3aee31006f4daa74a7d1c25937b",
        "pgVersion": "17.5",
        "sourceBranchId": "br-dev-123456",
        "verified": true,
        "jobId": 1,
        "createdBy": 3,
        "createdAt": "2026-12-12T16:56:46.654Z",
        "expiresAt": "2027-01-11T16:56:46.649Z"
      }
    ]
  },
  "timestamp": "2026-12-12T16:56:46.755Z"
}
```

`GET /admin/system/database/backups/{id}` returns one item of that list. Unknown id: 404
`SYSTEM_NOT_FOUND`. `verified: true` means the stored size and checksum matched what the worker
reported. `expiresAt` is when retention says it may be deleted; nothing deletes it automatically yet.

### Download

`GET /admin/system/database/backups/{id}/download` - permission `system.database.backup`, rate limit
"write", written to the activity log. Only for an `AVAILABLE` backup (otherwise 409
`SYSTEM_BACKUP_NOT_READY`).

```json
{
  "success": true,
  "message": "Download URL",
  "data": {
    "backupId": 1,
    "filename": "rs-stationers-20261212165646.dump",
    "sizeBytes": 12,
    "sha256": "b075027be07b8d128ad2c94e414df7b83018c3aee31006f4daa74a7d1c25937b",
    "request": {
      "url": "https://bucket.test/backups/2026/c90640a8-5e0b-4a02-8ccf-2af1a9cd9147.dump?X-Amz-Signature=sig",
      "method": "GET",
      "headers": {},
      "expiresAt": "2026-12-12T17:01:46.763Z"
    }
  },
  "timestamp": "2026-12-12T16:56:46.765Z"
}
```

Then fetch `request.url` with the method in `request.method`, **sending no other header** (no `Token`, no
`deviceId`; the signature covers the request). The URL stops working at `expiresAt` (five minutes); call
again for a new one. Stream the body to a file; do not load it into memory. When the download ends,
compute the file's SHA-256 and compare with `sha256`. If they differ, delete the file and tell the user.

```dart
final url = Uri.parse(download['request']['url'] as String);
final response = await http.Client().send(http.Request('GET', url));
final sink = file.openWrite();
final digest = await sha256.bind(response.stream.map((chunk) { sink.add(chunk); return chunk; })).first;
await sink.close();
if (digest.toString() != download['sha256']) { await file.delete(); throw 'Checksum mismatch'; }
```

(`sha256` is from `package:crypto`.) The file name to offer the user is `filename`.

### Delete a backup file

`DELETE /admin/system/database/backups/{id}?confirm={id}` - permission `system.database.backup`, rate
limit "sensitive". The user types the backup id again; send it as `confirm`. Deleting removes the file
from the bucket; the history row stays with status `DELETED`. A backup that is still being made, or is
being restored, cannot be deleted.

```json
{
  "success": false,
  "message": "The typed confirmation does not match",
  "statusCode": 400,
  "timestamp": "2026-12-12T16:56:46.776Z",
  "path": "/api/v1/admin/system/database/backups/1",
  "code": "SYSTEM_CONFIRMATION_MISMATCH",
  "errors": ["Type the backup id (1) to confirm"]
}
```

## Neon recovery points

A recovery point is a Neon branch named `rs-recovery-<yyyymmddhhmmss>[-label]`. Only branches made by
this system are listed and only those can be deleted. The default branch, any protected branch and the
development branch itself are refused or hidden.

### Create

`POST /admin/system/database/recovery-points` - permission `system.database.backup`, rate limit
"write", optional `Idempotency-Key`.

```json
{ "label": "before-import" }
```

`label` is optional: lower case letters, digits and single hyphens, at most 32 characters. Answer **202**
with the job. A recovery point is a branch copy with no compute, so it normally finishes in the same
request (`status: COMPLETED`); if Neon needs longer the job is `RUNNING` and `details.operationIds`
lists Neon's operations. `details.recoveryPointId` is the new id.

```json
{
  "success": true,
  "message": "Recovery point requested",
  "data": {
    "jobId": 2,
    "type": "RECOVERY_POINT_CREATE",
    "status": "COMPLETED",
    "backupId": null,
    "filename": null,
    "sizeBytes": null,
    "sha256": null,
    "sourceBranchId": "br-dev-123456",
    "targetBranchId": null,
    "pgVersion": null,
    "startedAt": "2026-12-12T16:56:46.786Z",
    "completedAt": "2026-12-12T16:56:46.788Z",
    "durationMs": 2,
    "initiatedBy": 3,
    "error": null,
    "workflowRunId": null,
    "createdAt": "2026-12-12T16:56:46.785Z",
    "details": {
      "operationIds": ["op-br-fake-100000"],
      "recoveryPointId": "br-fake-100000",
      "recoveryPointName": "rs-recovery-20261212165646-before-import"
    }
  },
  "timestamp": "2026-12-12T16:56:46.789Z"
}
```

If the Neon plan refuses (branch limit) the answer is 409 `SYSTEM_PLAN_LIMIT`; delete an old recovery
point and try again.

### List and get

`GET /admin/system/database/recovery-points?pageNumber=1&pageSize=20` and
`GET /admin/system/database/recovery-points/{id}` - permission `system.database.recovery.read`. `{id}`
is a Neon branch id (`br-...`); anything else is a 400, and a branch that is not a recovery point is a 404.

```json
{
  "success": true,
  "message": "Recovery points",
  "data": {
    "pageNumber": 1,
    "pageSize": 20,
    "totalCount": 1,
    "totalPages": 1,
    "items": [
      {
        "recoveryPointId": "br-fake-100000",
        "name": "rs-recovery-20261212165646-before-import",
        "sourceBranchId": "br-dev-123456",
        "createdAt": "2026-12-12T16:56:46.787Z",
        "state": "ready",
        "isProtected": false
      }
    ]
  },
  "timestamp": "2026-12-12T16:56:46.793Z"
}
```

`sourceBranchId` is the branch it was copied from, `createdAt` is the moment it captures, `state` is
Neon's branch state (`ready`).

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T16:56:46.801Z",
  "path": "/api/v1/admin/system/database/recovery-points/not-a-branch",
  "code": "SYSTEM_INVALID",
  "errors": ["recoveryPointId is not a Neon branch id"]
}
```

### Delete

`DELETE /admin/system/database/recovery-points/{id}?confirm={id}` - permission
`system.database.recovery.manage` (**super administrators only**), rate limit "sensitive". Type the
recovery point id again as `confirm`. Optional `Idempotency-Key`. Returns the `RECOVERY_POINT_DELETE` job.
Errors: 400 `SYSTEM_CONFIRMATION_MISMATCH`, 403 `SYSTEM_PROTECTED_BRANCH` (a protected branch), 404
(the default branch, the development branch or a branch this system did not create).

## What is not covered

- Backups of the **production** database. Production is never touched by these routes.
- Automatic purging of expired backups. Delete them from the app.
- Restoring: see [system-database-restore.md](system-database-restore.md).
