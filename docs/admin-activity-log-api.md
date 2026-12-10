# Admin app: activity log, entry details and clear

> **Not live yet.** The list route is live; the details and clear routes ship with the next
> deployment ([deployment log](deployment-log.md)). Every field is also in the generated
> [admin-api/activity-log.md](admin-api/activity-log.md).

Base URL `https://rs-stationers-api.vercel.app/api/v1`.
Headers on every call: `deviceId`, `Token` (administrator with `ManageActivityLog`).
Responses use the admin envelope: `{ "success", "message", "timestamp", "data" }`.

| Screen action        | Call                                      |
| -------------------- | ----------------------------------------- |
| Activity log list    | `GET /admin/activity-log`                 |
| Tap an entry         | `GET /admin/activity-log/{activityLogId}` |
| **Clear all** button | `DELETE /admin/activity-log`              |

## List: `GET /admin/activity-log`

Newest first. Query (all optional): `pageNumber`, `pageSize`, `customerId`, `permission`,
`createdFrom`, `createdTo` (a date alone such as `2026-12-31` is that whole day in Dhaka time),
`q` (part of the summary or the route).

```json
{
  "success": true,
  "message": "Activity log",
  "data": {
    "items": [
      {
        "activityLogId": 31,
        "customerId": 1,
        "permission": "ManageOrders",
        "summary": "Mark an order shipped",
        "method": "POST",
        "route": "/api/v1/admin/orders/:orderId/ship",
        "params": { "orderId": "7" },
        "query": {},
        "ipAddress": "203.0.113.7",
        "createdAt": "2026-12-09T10:00:00.000Z"
      }
    ],
    "pageNumber": 1,
    "pageSize": 20,
    "totalCount": 42,
    "totalPages": 3
  }
}
```

Show `summary` (fall back to `method route` when it is `null`) and `createdAt` on each row.

## Details: `GET /admin/activity-log/{activityLogId}`

Open it when the administrator taps a row. The list already holds every entry field, so the
screen can open at once and call this for what the list lacks: **who** made the change.

```json
{
  "success": true,
  "message": "Activity log entry",
  "data": {
    "activityLogId": 31,
    "customerId": 1,
    "permission": "ManageOrders",
    "summary": "Mark an order shipped",
    "method": "POST",
    "route": "/api/v1/admin/orders/:orderId/ship",
    "params": { "orderId": "7" },
    "query": {},
    "ipAddress": "203.0.113.7",
    "createdAt": "2026-12-09T10:00:00.000Z",
    "admin": {
      "customerId": 1,
      "email": "owner@example.com",
      "firstName": "Rahim",
      "lastName": "Uddin"
    }
  }
}
```

- `admin` is **`null`** when that account has since been deleted. Show "Deleted account
  (#`customerId`)". `email`, `firstName` and `lastName` can each be `null` too.
- `params` are the route parameters (`orderId: "7"`): offer a link to that record if the app has
  such a screen. `query` is filled only for logged reads such as CSV exports.
- Request **bodies are never stored** (they can hold passwords), so there is no "what changed"
  field. Do not show an empty section for it.

## Clear: `DELETE /admin/activity-log`

No body.

```json
{
  "success": true,
  "message": "Activity log cleared",
  "data": { "deletedCount": 42 }
}
```

- **Permanent.** There is no undo. Show a confirmation dialog first ("Delete all 42 entries?
  This cannot be undone.") and disable the button while the request runs.
- The clearing is itself logged, so afterwards the list holds **exactly one entry**: "Clear the
  activity log", with the administrator and IP. Reload the list after the call; do not show an
  empty state.
- Entries older than a year are also removed automatically.
- Any administrator with `ManageActivityLog` can do it. Hide the button for others.

## Errors

Errors are JSON in the admin error envelope:

```json
{
  "success": false,
  "message": "Activity log entry not found",
  "statusCode": 404,
  "timestamp": "2026-12-09T10:00:00.000Z",
  "path": "/api/v1/admin/activity-log/999"
}
```

| Status | Meaning                                                |
| ------ | ------------------------------------------------------ |
| 400    | Bad `activityLogId`, filter value or `deviceId`        |
| 401    | `Token` missing, invalid or expired                    |
| 403    | The account lacks `ManageActivityLog`                  |
| 404    | No such entry (details only; it may have been cleared) |

## Flutter example

```dart
import 'package:dio/dio.dart';

/// `dio` already has the base URL and adds the `deviceId` and `Token` headers.
Future<Map<String, dynamic>> activityLogEntry(Dio dio, int id) async {
  final response = await dio.get<Map<String, dynamic>>('/admin/activity-log/$id');
  return response.data!['data'] as Map<String, dynamic>;
}

/// Returns how many entries were deleted. Call only after the administrator confirmed.
Future<int> clearActivityLog(Dio dio) async {
  final response = await dio.delete<Map<String, dynamic>>('/admin/activity-log');
  return (response.data!['data'] as Map<String, dynamic>)['deletedCount'] as int;
}
```
