# System management: restoring the development database

Read [system-management-api-reference.md](system-management-api-reference.md) first. Restore is the
most destructive action in the app: it replaces the data of the development branch. It is for **super
administrators** (`system.database.restore`).

## Safety rules the server enforces

- It writes only to the one Neon branch named by `NEON_DEV_BRANCH_ID`. A target that is the default or a
  protected branch is refused (403 `SYSTEM_PROTECTED_BRANCH`). The production database is never a target.
- **No restore without a way back.** Before anything changes, the server creates a Neon recovery point of
  the branch as it is (`details.preRestoreRecoveryPointId` of the job). If that fails, the restore does
  not start.
- **One restore at a time**, enforced by the database: a second request gets 409
  `SYSTEM_RESTORE_IN_PROGRESS`, also when two arrive at the same moment.
- **Typed confirmation and the password.** The user types the phrase the server returns
  (`RESTORE br-dev-123456`) and re-enters their password.
- Only **verified, system-generated** `.dump` files are accepted. A file must be readable as a
  `pg_dump` custom archive, match its declared SHA-256, and have been made by this system (a signed
  record of its checksum is kept outside the database). SQL files and other dumps are refused. The
  worker never runs anything a client sends; it receives only ids and a storage key.
- The dump is restored in **one transaction** and stops at the first error, so a failed restore leaves
  the database as it was.

## Three ways to restore

| `type`           | Source                                                                  | Done by                                     |
| ---------------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| `BACKUP`         | A `.dump` (made here, or uploaded again)                                | The GitHub Actions worker with `pg_restore` |
| `RECOVERY_POINT` | A recovery point                                                        | Neon (branch restore)                       |
| `TIMESTAMP`      | The development branch as it was at a moment in the Neon history window | Neon (instant restore)                      |

The Neon history window depends on the plan (Free 6 hours, Launch up to 7 days, Scale up to 30 days; the
project's configured retention applies). A `timestamp` in the future or outside the window is refused
with 422 `SYSTEM_BACKUP_INVALID`.

## Upload a `.dump`

Only needed to restore a file that is not already in the history (for example one saved on the phone
earlier). Backups made by the app can be restored directly by their `backupId`.

### 1. Ask for an upload URL

`POST /admin/system/database/restore/upload-url` - permission `system.database.backup`, rate limit
"write". Answers **201**.

```json
{
  "filename": "rs-stationers-20261212.dump",
  "sizeBytes": 183247,
  "sha256": "e49ef3fb2a7e5f9c0d6c8d6a9c4a1a1b0c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f"
}
```

`filename` must be a plain name ending in `.dump` (no slashes); `sizeBytes` 1 to 2 GiB; `sha256` is the
file's SHA-256 in **lower case hex** that the app computed. Compute it while reading the file, not by
loading it into memory.

```json
{
  "success": true,
  "message": "Upload URL",
  "data": {
    "backupId": 2,
    "upload": {
      "url": "https://bucket.test/uploads/b293d1b2-b939-479a-9a55-80bad498f4c6.dump?X-Amz-Signature=sig",
      "method": "PUT",
      "headers": {
        "x-amz-checksum-sha256": "b64"
      },
      "expiresAt": "2026-12-12T17:01:46.813Z"
    }
  },
  "timestamp": "2026-12-12T16:56:46.814Z"
}
```

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T16:56:46.824Z",
  "path": "/api/v1/admin/system/database/restore/upload-url",
  "errors": [
    "filename must be a plain name ending in .dump",
    "sizeBytes must not be less than 1",
    "sha256 must be 64 lower case hex characters"
  ]
}
```

### 2. Upload straight to the bucket

`PUT` the **raw file** to `upload.url`, with exactly the headers in `upload.headers`, within five
minutes (`expiresAt`). Send no `Token` or `deviceId`. The bucket checks the body against the declared
SHA-256 and refuses (HTTP 400, `BadDigest`) a file that differs, so a damaged upload never lands. A
2xx answer means stored.

```dart
final request = http.StreamedRequest('PUT', Uri.parse(upload['url'] as String))
  ..headers.addAll(Map<String, String>.from(upload['headers'] as Map))
  ..contentLength = file.lengthSync();
file.openRead().listen(request.sink.add, onDone: request.sink.close);
final response = await request.send();
if (response.statusCode ~/ 100 != 2) throw 'Upload failed (${response.statusCode})';
```

### 3. Validate

Continue with the validate step below using the returned `backupId`. An uploaded file that was never
validated cannot be restored.

## Validate and preview

`POST /admin/system/database/restore/validate` - permission `system.database.restore`, rate limit
"write". Answers **200** and changes nothing (except that an uploaded file becomes `VALID` or
`INVALID`). Use it to fill the confirmation screen.

Body: `type`, plus the field for that type.

```json
{ "type": "BACKUP", "backupId": 4 }
{ "type": "RECOVERY_POINT", "recoveryPointId": "br-quiet-sun-123456" }
{ "type": "TIMESTAMP", "timestamp": "2026-12-12T09:00:00Z" }
```

```json
{
  "success": true,
  "message": "Restore preview",
  "data": {
    "type": "BACKUP",
    "source": "dump file rs-stationers-20261212.dump",
    "targetBranchId": "br-dev-123456",
    "recoveryTimestamp": "2026-12-12T16:56:46.813Z",
    "consequences": [
      "Every table of branch br-dev-123456 is replaced with the restored data; changes made since are lost.",
      "A recovery point of the branch as it is now is created first, so this can be undone.",
      "The application is briefly unavailable to its own database sessions while the restore runs.",
      "The backup file is restored with pg_restore --clean into the development database only."
    ],
    "confirmationPhrase": "RESTORE br-dev-123456",
    "checks": [
      {
        "name": "file",
        "result": "passed",
        "detail": "12 bytes in storage"
      },
      {
        "name": "size",
        "result": "passed",
        "detail": "matches the declared size"
      },
      {
        "name": "checksum",
        "result": "passed",
        "detail": "SHA-256 matches"
      },
      {
        "name": "format",
        "result": "passed",
        "detail": "pg_dump custom format"
      },
      {
        "name": "origin",
        "result": "passed",
        "detail": "made by this system (backup 1)"
      }
    ],
    "restorable": true,
    "backup": {
      "backupId": 2,
      "origin": "UPLOADED",
      "status": "VALID",
      "filename": "rs-stationers-20261212.dump",
      "sizeBytes": 12,
      "sha256": "b075027be07b8d128ad2c94e414df7b83018c3aee31006f4daa74a7d1c25937b",
      "pgVersion": null,
      "sourceBranchId": null,
      "verified": true,
      "jobId": null,
      "createdBy": 3,
      "createdAt": "2026-12-12T16:56:46.813Z",
      "expiresAt": "2027-01-11T16:56:46.811Z"
    }
  },
  "timestamp": "2026-12-12T16:56:46.836Z"
}
```

| Field                | Meaning                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `source`             | Words for the screen: the file, recovery point or moment.                                                               |
| `targetBranchId`     | The branch that will be overwritten.                                                                                    |
| `recoveryTimestamp`  | The moment the data returns to (a backup's creation time, a recovery point's creation time or the requested timestamp). |
| `consequences`       | Show every line before the confirmation.                                                                                |
| `confirmationPhrase` | What the user must type, exactly.                                                                                       |
| `checks`             | `name`, `result` (`passed`, `failed`, `deferred`) and a `detail`.                                                       |
| `restorable`         | `false` when any check failed: disable the Restore button and show the failed checks.                                   |
| `backup`             | The backup record (null for the other types).                                                                           |

Checks for a file: `file` (it is in the bucket), `size`, `checksum` (`deferred` only when the bucket
keeps no checksum; the worker then verifies it before restoring), `format` (a `pg_dump` custom archive)
and `origin` (made by this system). A point in time has `historyWindow`; a recovery point has
`recoveryPoint` and `target`.

```json
{
  "success": true,
  "message": "Restore preview",
  "data": {
    "type": "TIMESTAMP",
    "source": "br-dev-123456 as of 2026-12-12T15:56:46.836Z",
    "targetBranchId": "br-dev-123456",
    "recoveryTimestamp": "2026-12-12T15:56:46.836Z",
    "consequences": [
      "Every table of branch br-dev-123456 is replaced with the restored data; changes made since are lost.",
      "A recovery point of the branch as it is now is created first, so this can be undone.",
      "The application is briefly unavailable to its own database sessions while the restore runs."
    ],
    "confirmationPhrase": "RESTORE br-dev-123456",
    "checks": [
      {
        "name": "historyWindow",
        "result": "passed",
        "detail": "inside the Neon history window"
      }
    ],
    "restorable": true,
    "backup": null
  },
  "timestamp": "2026-12-12T16:56:46.843Z"
}
```

## Start the restore

`POST /admin/system/database/restore` - permission `system.database.restore`, rate limit "sensitive",
optional `Idempotency-Key`. Body: the same source fields as validate, plus:

```json
{
  "type": "BACKUP",
  "backupId": 4,
  "confirmation": "RESTORE br-dev-123456",
  "password": "the administrator's own password"
}
```

Answer **202** with the restore job. The server checks the confirmation, then the password, the lock,
the branch, and the source, then creates the pre-restore recovery point and hands the job over.

```json
{
  "success": true,
  "message": "Restore started",
  "data": {
    "jobId": 3,
    "type": "RESTORE_DUMP",
    "status": "QUEUED",
    "backupId": 2,
    "filename": "rs-stationers-20261212.dump",
    "sizeBytes": 12,
    "sha256": "b075027be07b8d128ad2c94e414df7b83018c3aee31006f4daa74a7d1c25937b",
    "sourceBranchId": "br-dev-123456",
    "targetBranchId": "br-dev-123456",
    "pgVersion": null,
    "startedAt": null,
    "completedAt": null,
    "durationMs": null,
    "initiatedBy": 3,
    "error": null,
    "workflowRunId": null,
    "createdAt": "2026-12-12T16:56:47.338Z",
    "details": {
      "source": "dump file rs-stationers-20261212.dump",
      "timestamp": null,
      "preRestoreJobId": 4,
      "preRestoreRecoveryPointId": "br-fake-200000"
    }
  },
  "timestamp": "2026-12-12T16:56:47.359Z"
}
```

`details.preRestoreRecoveryPointId` is the way back: keep it on screen. If the restore goes wrong,
start another restore of type `RECOVERY_POINT` with that id.

Possible refusals:

```json
{
  "success": false,
  "message": "Forbidden",
  "statusCode": 403,
  "timestamp": "2026-12-12T16:56:46.847Z",
  "path": "/api/v1/admin/system/database/restore"
}
```

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "2026-12-12T16:56:46.852Z",
  "path": "/api/v1/admin/system/database/restore",
  "errors": ["confirmation must be longer than or equal to 8 characters"]
}
```

```json
{
  "success": false,
  "message": "Your password could not be confirmed",
  "statusCode": 403,
  "timestamp": "2026-12-12T16:56:47.076Z",
  "path": "/api/v1/admin/system/database/restore",
  "code": "SYSTEM_REAUTH_FAILED",
  "errors": ["The password does not match your account"]
}
```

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

## Follow the restore

`GET /admin/system/database/restore/{jobId}` - permission `system.database.restore`. Poll as described
in the reference page. A `BACKUP` restore moves `QUEUED` to `RUNNING` to `COMPLETED` as the worker
reports; a Neon restore is `RUNNING` until Neon finishes, and each poll checks Neon.

```json
{
  "success": true,
  "message": "Restore job",
  "data": {
    "jobId": 3,
    "type": "RESTORE_DUMP",
    "status": "RUNNING",
    "backupId": 2,
    "filename": "rs-stationers-20261212.dump",
    "sizeBytes": 12,
    "sha256": "b075027be07b8d128ad2c94e414df7b83018c3aee31006f4daa74a7d1c25937b",
    "sourceBranchId": "br-dev-123456",
    "targetBranchId": "br-dev-123456",
    "pgVersion": null,
    "startedAt": "2026-12-12T16:56:47.600Z",
    "completedAt": null,
    "durationMs": null,
    "initiatedBy": 3,
    "error": null,
    "workflowRunId": "123456790",
    "createdAt": "2026-12-12T16:56:47.338Z",
    "details": {
      "source": "dump file rs-stationers-20261212.dump",
      "timestamp": null,
      "preRestoreJobId": 4,
      "preRestoreRecoveryPointId": "br-fake-200000"
    }
  },
  "timestamp": "2026-12-12T16:56:47.608Z"
}
```

When it finishes, `details.validation` holds the post-restore check:

- worker restores: `{ "tables": 58, "migrations": 23, "customers": 0 }` (the worker refuses to report
  success when tables or migrations are missing);
- Neon restores: a list of `{ name, result, detail }` for `connection`, `schema`, `migrations` and
  `customers`, run against the database the API itself uses.

```json
{
  "success": true,
  "message": "Restore job",
  "data": {
    "jobId": 3,
    "type": "RESTORE_DUMP",
    "status": "COMPLETED",
    "backupId": 2,
    "filename": "rs-stationers-20261212.dump",
    "sizeBytes": 12,
    "sha256": "b075027be07b8d128ad2c94e414df7b83018c3aee31006f4daa74a7d1c25937b",
    "sourceBranchId": "br-dev-123456",
    "targetBranchId": "br-dev-123456",
    "pgVersion": null,
    "startedAt": "2026-12-12T16:56:47.600Z",
    "completedAt": "2026-12-12T16:56:47.645Z",
    "durationMs": 45,
    "initiatedBy": 3,
    "error": null,
    "workflowRunId": "123456790",
    "createdAt": "2026-12-12T16:56:47.338Z",
    "details": {
      "source": "dump file rs-stationers-20261212.dump",
      "timestamp": null,
      "validation": {
        "tables": 58,
        "customers": 0,
        "migrations": 23
      },
      "preRestoreJobId": 4,
      "preRestoreRecoveryPointId": "br-fake-200000"
    }
  },
  "timestamp": "2026-12-12T16:56:47.656Z"
}
```

```json
{
  "success": true,
  "message": "Restore job",
  "data": {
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
  "timestamp": "2026-12-12T16:56:47.901Z"
}
```

On `FAILED` show `error` and `details.preRestoreRecoveryPointId`. A failed worker restore changed
nothing (single transaction); a failed Neon restore may need the pre-restore recovery point.

Restore history is the job list filtered with `type=RESTORE_DUMP` or `type=RESTORE_RECOVERY_POINT`.

## After a restore

- A dump restore replaces the system tables (jobs, backups, deployments) with those inside the file.
  The server puts the job history back from signed records kept in the bucket, so the restore job and
  earlier jobs stay visible. Without object storage that history would be lost; that is why storage is
  required for restores.
- Sessions and tokens come from the restored `customers` data. Sign in again if the account does not
  exist in it.
- Redeploy is not needed, but the app's database connections reconnect on their own. If the API
  misbehaves, use [Redeploy](system-application-management.md).

## Not covered

- Restoring into the production branch, or a "cut over" between databases.
- Restoring a file this system did not make, or an SQL file.
- Cancelling a running restore.
