# System management: redeploying the application

Read [system-management-api-reference.md](system-management-api-reference.md) first.

The API runs on **Vercel**, which has no operating system to restart. The feature is therefore called
**Redeploy application**: it triggers a new deployment of the **development branch** through a Vercel
Deploy Hook. It never deploys production, and the routes are off (503) on a production deployment.
A later move to a dedicated server can add a systemd or Docker adapter behind the same routes.

## Status

`GET /admin/system/application/status` - permission `system.application.read`.

```json
{
  "success": true,
  "message": "Application status",
  "data": {
    "manager": "fake",
    "branch": "dev",
    "redeployConfigured": true,
    "latestDeployment": null,
    "cooldownSeconds": 60
  },
  "timestamp": "2026-12-12T16:56:47.929Z"
}
```

| Field                | Meaning                                                                   |
| -------------------- | ------------------------------------------------------------------------- |
| `manager`            | The adapter that restarts the app (`vercel` today).                       |
| `branch`             | The branch the redeploy builds. Show it in the confirmation.              |
| `redeployConfigured` | `false` hides the Redeploy button.                                        |
| `cooldownSeconds`    | Minimum time between two redeploys.                                       |
| `latestDeployment`   | The latest one this system triggered, refreshed from Vercel on each call. |

## Redeploy

`POST /admin/system/application/redeploy` - permission `system.application.redeploy` (**super
administrators only**), rate limit "sensitive", optional `Idempotency-Key`.

```json
{ "confirmation": "REDEPLOY dev" }
```

The user types `REDEPLOY <branch>` with the `branch` from the status. Answer **202** with a `REDEPLOY`
job. The job is `COMPLETED` once Vercel accepted the hook: that means "deployment triggered", not
"deployment finished". Follow the deployment through the status or deployments routes.

```json
{
  "success": true,
  "message": "Redeploy triggered",
  "data": {
    "jobId": 7,
    "type": "REDEPLOY",
    "status": "COMPLETED",
    "backupId": null,
    "filename": null,
    "sizeBytes": null,
    "sha256": null,
    "sourceBranchId": null,
    "targetBranchId": null,
    "pgVersion": null,
    "startedAt": "2026-12-12T16:56:47.937Z",
    "completedAt": "2026-12-12T16:56:47.940Z",
    "durationMs": 3,
    "initiatedBy": 3,
    "error": null,
    "workflowRunId": null,
    "createdAt": "2026-12-12T16:56:47.935Z",
    "details": {
      "branch": "dev",
      "deploymentId": 1,
      "deployHookReference": "job-1"
    }
  },
  "timestamp": "2026-12-12T16:56:47.942Z"
}
```

- Only one redeploy at a time (409 `SYSTEM_JOB_IN_PROGRESS`), and not again within `cooldownSeconds`
  (429 `SYSTEM_REDEPLOY_COOLDOWN`, the wait is in `errors`). A repeat with the same `Idempotency-Key` returns the first
  job and triggers nothing.
- Wrong confirmation: 400 `SYSTEM_CONFIRMATION_MISMATCH`. No hook configured: 503
  `SYSTEM_INTEGRATION_NOT_CONFIGURED`. Vercel refused: 502 `SYSTEM_UPSTREAM_FAILED` (the job is `FAILED`).

```json
{
  "success": false,
  "message": "A redeploy was requested a moment ago",
  "statusCode": 429,
  "timestamp": "2026-12-12T16:56:47.952Z",
  "path": "/api/v1/admin/system/application/redeploy",
  "code": "SYSTEM_REDEPLOY_COOLDOWN",
  "errors": ["Try again in 60 seconds"]
}
```

```json
{
  "success": false,
  "message": "The typed confirmation does not match",
  "statusCode": 400,
  "timestamp": "2026-12-12T16:56:47.956Z",
  "path": "/api/v1/admin/system/application/redeploy",
  "code": "SYSTEM_CONFIRMATION_MISMATCH",
  "errors": ["Type exactly: REDEPLOY dev"]
}
```

## Deployments and their status

`GET /admin/system/application/deployments?pageNumber=1&pageSize=20` - permission
`system.application.read`. The trigger history, newest first; each item is refreshed from Vercel when
the Vercel API is configured.

```json
{
  "success": true,
  "message": "Deployments",
  "data": {
    "pageNumber": 1,
    "pageSize": 20,
    "totalCount": 1,
    "totalPages": 1,
    "items": [
      {
        "deploymentId": 1,
        "jobId": 7,
        "triggeredBy": 3,
        "triggeredAt": "2026-12-12T16:56:47.939Z",
        "branch": "dev",
        "vercelDeploymentId": "dpl_8Fk2xQ1Z",
        "url": "https://rs-stationers-api-git-dev-example.vercel.app",
        "state": "READY",
        "target": null,
        "result": "succeeded",
        "healthStatus": "healthy",
        "healthCheckedAt": "2026-12-12T16:56:47.959Z"
      }
    ]
  },
  "timestamp": "2026-12-12T16:56:47.965Z"
}
```

| Field                             | Meaning                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploymentId`, `jobId`           | Ids in this system.                                                                                                                               |
| `triggeredBy`, `triggeredAt`      | Who and when.                                                                                                                                     |
| `branch`                          | The branch built.                                                                                                                                 |
| `vercelDeploymentId`, `url`       | Vercel's id and the deployment URL, once known. The URL may sit behind Vercel Authentication, so it can ask for a Vercel sign-in.                 |
| `state`                           | `TRIGGERED` (hook accepted), `QUEUED`, `BUILDING`, `READY`, `ERROR`, `CANCELED`, `UNKNOWN`.                                                       |
| `target`                          | Vercel's target. `null` for a preview deployment. A deployment with `target: "production"` would be a misconfigured hook: tell the administrator. |
| `result`                          | `succeeded`, `failed` or `canceled` once final, else `null`.                                                                                      |
| `healthStatus`, `healthCheckedAt` | The post-deployment health check: `healthy` or `unhealthy: <reason>`, run once when the deployment becomes `READY`.                               |

Without a Vercel API token the state stays `TRIGGERED`: the server can start a deployment but cannot
watch it. The overview shows this as `vercelApi: false`.

After redeploy, poll `status` every 5-10 seconds until `latestDeployment.state` is `READY`, `ERROR` or
`CANCELED`.

```json
{
  "success": true,
  "message": "Application status",
  "data": {
    "manager": "fake",
    "branch": "dev",
    "redeployConfigured": true,
    "latestDeployment": {
      "deploymentId": 1,
      "jobId": 7,
      "triggeredBy": 3,
      "triggeredAt": "2026-12-12T16:56:47.939Z",
      "branch": "dev",
      "vercelDeploymentId": "dpl_8Fk2xQ1Z",
      "url": "https://rs-stationers-api-git-dev-example.vercel.app",
      "state": "READY",
      "target": null,
      "result": "succeeded",
      "healthStatus": "healthy",
      "healthCheckedAt": "2026-12-12T16:56:47.959Z"
    },
    "cooldownSeconds": 60
  },
  "timestamp": "2026-12-12T16:56:47.960Z"
}
```

## Health

`GET /admin/system/application/health` - permission `system.application.read`. Calls the configured
`APP_HEALTH_URL` (the development API's `/health`) and reports:

```json
{
  "success": true,
  "message": "Application health",
  "data": {
    "ok": true,
    "statusCode": 200,
    "latencyMs": 5,
    "detail": "healthy",
    "checkedAt": "2026-12-12T16:56:47.968Z"
  },
  "timestamp": "2026-12-12T16:56:47.968Z"
}
```

`ok` is true for a 2xx answer. `statusCode` is null when the server could not be reached (`detail` says
why). The route answers 503 `SYSTEM_INTEGRATION_NOT_CONFIGURED` when `APP_HEALTH_URL` is not set.

## Not covered

- Rolling back a deployment, redeploying a specific commit, or deploying production.
- Restarting a server process. On Vercel there is none; `Redeploy` is the equivalent.
