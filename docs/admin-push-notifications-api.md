# Admin app: push notifications

> **Status:** live since 2026-12-09 ([deployment log](deployment-log.md)). Push is **off** until an
> admin turns it on (section 1), and nothing is sent until the Firebase service account is uploaded.

For the team working on the admin app (`rs_sta_admin_app`, Flutter). The storefront side (what the
phone receives and how it opens a page) is in [mobile-app-integration.md](mobile-app-integration.md).

Base URL `https://rs-stationers-api.vercel.app/api/v1`. Headers: `deviceId`, `Token`.
Permission: **`ManagePush`** for every `/admin/push/...` route (administrators have it). The
switch in section 1 needs **`ManageSettings`**. Envelope: `{ success, message, data, timestamp }`;
errors: `{ success: false, message, errors: ["..."] }` where `errors` names each problem.

## What the store sends

| Push              | When                                                                                        | Who gets it                                                |
| ----------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **Order updates** | An order is placed, confirmed, set to processing, shipped, delivered, cancelled or returned | The customer's Android phones                              |
| **Campaigns**     | An administrator sends one from the app                                                     | All Android devices, one device, or one customer's devices |

- Android only for now. iOS devices are never sent to.
- Guest orders get no push (there is no customer to send it to).
- Marking an order paid sends no push.
- Nothing is sent at all while push is **off** (section 1). It is off until an admin turns it on.
- The Firebase service account must be uploaded first (`PUT /admin/firebase-service-account`, see
  [admin-app-integration.md](admin-app-integration.md) section 4). Without it every send fails with
  the error `PUSH_UNAVAILABLE`.

## What to build

| #   | Screen                                 | Routes                                                                                   |
| --- | -------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1   | **Push on/off** switch (in Settings)   | `GET`, `PUT /admin/settings/push`                                                        |
| 2   | **Order notifications**: list and edit | `GET /admin/push/event-templates`, `PUT`, `DELETE` `/admin/push/event-templates/{event}` |
| 3   | **Campaign templates**: list and form  | `/admin/push/templates` (CRUD), `GET /admin/push/item-types`                             |
| 4   | **Send notification** form             | `GET /admin/push/audience`, `POST /admin/push/send`, `POST /admin/push/{id}/continue`    |
| 5   | **Notification history**               | `GET /admin/push/history`                                                                |

## 1. Push on/off

`GET /admin/settings/push` and `PUT /admin/settings/push` (permission `ManageSettings`).
`PUT` replaces the group: send every field.

```json
{ "pushEnabled": true }
```

- Success message: `Push settings saved`. Reload the switch from the response.
- Off (the default): no order push and no campaign. `POST /admin/push/send` answers **409**
  `Push notifications are turned off`. Show the switch's state on the Send screen and disable the
  button when off.

## 2. What a push opens: `itemType` and `itemId`

Every push carries two values the storefront app reads to open the right page:

| `itemType` | Label        | Needs `itemId`? | Opens                   |
| ---------- | ------------ | --------------- | ----------------------- |
| 0          | None         | No (leave out)  | Just opens the app      |
| 10         | Product      | **Yes**         | The product page        |
| 20         | Category     | **Yes**         | The category's products |
| 30         | Manufacturer | **Yes**         | The brand's products    |
| 40         | Order        | **Yes**         | The order's page        |
| 50         | Account      | No (leave out)  | The account page        |

`GET /admin/push/item-types` returns this table for a dropdown:

```json
{
  "success": true,
  "message": "Item types",
  "data": [
    { "value": 0, "label": "None", "needsItemId": false },
    { "value": 10, "label": "Product", "needsItemId": true }
  ]
}
```

Rules, checked by the server (400 with `errors` when broken):

- `itemId` is **required** for Product, Category, Manufacturer and Order, and must be a positive whole number.
- `itemId` must be **empty** for None and Account.
- The item **must exist** (a product, category, brand or order with that id). Show an id field only
  when `needsItemId` is true.
- Example errors: `["itemId is required for Product"]`, `["itemId: there is no product 99999"]`.

Order notifications (section 3) always open the order: `itemType` 40, `itemId` the order's id. The
admin cannot change that.

## 3. Order notifications (reword or switch off)

`GET /admin/push/event-templates` returns all seven events, each with its wording: the one an admin
saved, otherwise the built-in default.

```json
{
  "success": true,
  "message": "Order pushes",
  "data": [
    {
      "event": "placed",
      "title": "Order placed",
      "body": "Thanks! We've received your order {{orderNumber}}.",
      "enabled": true,
      "customized": false,
      "itemType": 40
    }
  ]
}
```

| `event`      | Sent when                              | Default title   |
| ------------ | -------------------------------------- | --------------- |
| `placed`     | The customer places the order          | Order placed    |
| `confirmed`  | An admin confirms it                   | Order confirmed |
| `processing` | An admin sets it to processing         | Being prepared  |
| `shipped`    | An admin ships it                      | On its way      |
| `delivered`  | It is delivered                        | Delivered       |
| `cancelled`  | It is cancelled (by admin or customer) | Order cancelled |
| `returned`   | A delivery is returned                 | Order returned  |

`customized` is `false` for a default. Show a "Reset" action only when it is `true`.

### Edit: `PUT /admin/push/event-templates/{event}`

```json
{
  "title": "Order placed",
  "body": "Thanks {{customerName}}! Order {{orderNumber}} received.",
  "enabled": true
}
```

| Field     | Control | Rules                                   |
| --------- | ------- | --------------------------------------- |
| `title`   | text    | Required, 1 to 100 characters           |
| `body`    | text    | Required, 1 to 500 characters           |
| `enabled` | switch  | Required. Off: this event sends no push |

Placeholders (filled in per order):

| Placeholder        | Becomes                        | Example     |
| ------------------ | ------------------------------ | ----------- |
| `{{orderNumber}}`  | The order number               | `RS-000007` |
| `{{customerName}}` | The shipping address full name | `Jane Doe`  |
| `{{total}}`        | The order total with currency  | `৳150`      |

- Anything else in braces (a typo like `{{ordernumber}}`) is sent **as written**. Warn the admin
  in the form if the text contains braces that are not one of the three.
- Push text shows on a locked phone. Tell admins before they add `{{total}}`; the defaults do not use it.
- Success message: `Order push saved`. The response is the event in the shape above.
- `404` for an unknown event name.

### Reset: `DELETE /admin/push/event-templates/{event}`

Back to the default wording, switched on. Returns the event. Message `Order push reset`.

## 4. Campaign templates

Saved campaign messages an admin can pick when sending.

| Method and path                             | What                       | Success message         |
| ------------------------------------------- | -------------------------- | ----------------------- |
| `GET /admin/push/templates`                 | List, by name              | `Push templates`        |
| `GET /admin/push/templates/{templateId}`    | One                        | `Push template`         |
| `POST /admin/push/templates`                | Create (201)               | `Push template created` |
| `PUT /admin/push/templates/{templateId}`    | Replace (send every field) | `Push template saved`   |
| `DELETE /admin/push/templates/{templateId}` | Delete                     | `Push template deleted` |

Body of `POST` and `PUT`:

```json
{
  "name": "Back to school offer",
  "title": "Back to school sale",
  "body": "Up to 30% off notebooks.",
  "imageUrl": "https://res.cloudinary.com/demo/image/upload/sale.jpg",
  "itemType": 10,
  "itemId": 1001
}
```

| Field      | Control  | Rules                                                                   |
| ---------- | -------- | ----------------------------------------------------------------------- |
| `name`     | text     | Required, up to 100. Only for admins to find it; customers never see it |
| `title`    | text     | Required, up to 100                                                     |
| `body`     | text     | Required, up to 500                                                     |
| `imageUrl` | picture  | Optional, an **https** URL. Use `POST /admin/pictures` to upload        |
| `itemType` | dropdown | Optional, default 0 (None). See section 2                               |
| `itemId`   | number   | Per the table in section 2                                              |

Response `data`:

```json
{
  "templateId": 1,
  "name": "Back to school offer",
  "title": "Back to school sale",
  "body": "Up to 30% off notebooks.",
  "imageUrl": "https://res.cloudinary.com/demo/image/upload/sale.jpg",
  "itemType": 10,
  "itemId": 1001,
  "updatedAt": "2026-12-09T12:00:00.000Z"
}
```

Campaign templates have no placeholders: the text is sent as written. `404` for an unknown `templateId`.

## 5. Send a notification

### Step 1 (optional but recommended): count the audience

`GET /admin/push/audience?target=all` (also `target=customer&customerId=42`, and
`target=subscription&subscriptionId=TOKEN`). Returns how many Android devices it would reach:

```json
{ "success": true, "message": "Audience", "data": { "devices": 120 } }
```

Show "This will reach 120 devices" on a confirmation step before sending to everyone.

### Step 2: `POST /admin/push/send`

```json
{
  "target": "all",
  "templateId": 1,
  "title": "Optional override",
  "body": "Optional override",
  "imageUrl": "https://res.cloudinary.com/demo/image/upload/sale.jpg",
  "itemType": 10,
  "itemId": 1001
}
```

| Field                | Rules                                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `target`             | Required: `all`, `customer` or `subscription`                                                                        |
| `customerId`         | Required for `customer`: all of that customer's Android devices                                                      |
| `subscriptionId`     | Required for `subscription`: one device's FCM token. The device must be registered (see `GET /admin/mobile-devices`) |
| `templateId`         | Optional. Start from a saved template; the fields below override it                                                  |
| `title`, `body`      | Required **unless** `templateId` is given. Up to 100 and 500 characters                                              |
| `imageUrl`           | Optional https URL                                                                                                   |
| `itemType`, `itemId` | Optional. When `itemType` is sent it **replaces** the template's pair (send both). Rules in section 2                |

Send an **`Idempotency-Key`** header (a fresh UUID per tap of Send, up to 100 characters). If the
request is retried or tapped twice with the same key, the server returns the first send and never
sends again.

Success (201), message `Push sent`:

```json
{
  "success": true,
  "message": "Push sent",
  "data": {
    "pushNotificationId": 12,
    "kind": "campaign",
    "target": "all",
    "targetValue": null,
    "event": null,
    "title": "Back to school sale",
    "body": "Up to 30% off notebooks.",
    "imageUrl": null,
    "itemType": 10,
    "itemId": 1001,
    "status": "partial",
    "sentCount": 118,
    "failedCount": 2,
    "totalAudience": 120,
    "remaining": 0,
    "error": "UNREGISTERED",
    "createdByCustomerId": 9,
    "createdAt": "2026-12-09T12:00:00.000Z"
  }
}
```

| `status`  | Meaning                                                                |
| --------- | ---------------------------------------------------------------------- |
| `sending` | Devices are left (`remaining` > 0). **Call continue** (below)          |
| `sent`    | Every device was sent to                                               |
| `partial` | Finished; some devices failed (`failedCount`, first reason in `error`) |
| `failed`  | Finished; none were sent. `error` says why                             |
| `skipped` | There were no devices to send to (`error`: `NO_DEVICES`)               |

### Large sends: `POST /admin/push/{pushNotificationId}/continue`

The server sends **300 devices per request**. While `status` is `sending`, call this with the id
from the first response, and repeat until `status` is no longer `sending`. Show progress as
`sentCount + failedCount` of `totalAudience`.

- On an already finished send it changes nothing and returns it.
- `409` `The next batch is being sent` means another request has that batch: wait a second and
  read the send from the history, do not retry in a tight loop.
- `404` for an unknown id.
- If the app is closed halfway, the send simply stays `sending`; open it from the history and
  continue.

### Errors

| Status | Message                             | Meaning                                                                                                  |
| ------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 400    | `The push is not valid`             | Missing title/body, the item does not fit or exist, or the device is not registered. `errors` lists each |
| 404    | `Push template not found`           | `templateId` does not exist                                                                              |
| 409    | `Push notifications are turned off` | Turn it on in the push settings (section 1)                                                              |

A failed send is **not** an HTTP error: a send with no Firebase account answers 201 with
`status: "failed"` and `error: "PUSH_UNAVAILABLE"`. Show the reason in the result.

Error codes in `error`:

| `error`            | Meaning                                                       |
| ------------------ | ------------------------------------------------------------- |
| `PUSH_UNAVAILABLE` | No Firebase service account is stored, or it cannot be read   |
| `UNREGISTERED`     | A phone no longer has the app. The server deletes that device |
| `NETWORK_ERROR`    | The request to Google failed or timed out                     |
| `NO_DEVICES`       | There was nobody to send to                                   |
| other codes        | Google's own (for example `UNAVAILABLE`, `QUOTA_EXCEEDED`)    |

## 6. History

`GET /admin/push/history?pageNumber=1&pageSize=20&status=failed&kind=campaign`. Newest first.
`status` and `kind` (`campaign` or `order`) are optional filters. Use `status=failed` for a
"What did not go out" view.

```json
{
  "success": true,
  "message": "Push history",
  "data": {
    "items": [
      {
        "pushNotificationId": 12,
        "kind": "order",
        "target": "order",
        "targetValue": "42",
        "event": "shipped",
        "...": "..."
      }
    ],
    "pageNumber": 1,
    "pageSize": 20,
    "totalCount": 42,
    "totalPages": 3
  }
}
```

- Each item has the shape of the send result in section 5.
- For `kind: "order"`, `event` names the order event and `targetValue` is the customer id.
- For a single device, `targetValue` is only the **first 8 characters** of the token (never the
  whole token).
- Order pushes are recorded only when a send was attempted. Nothing is recorded while push is off,
  for a disabled event, a guest order or a customer with no Android device.
- History is deleted after **90 days**.
- Admin-triggered sends (`POST /admin/push/send`) also appear in the **Activity log**
  (`GET /admin/activity-log`) as "Send a campaign push".

## Suggested flow

1. **Settings → Push notifications:** the switch (section 1). If the Firebase card in Mobile
   Devices shows "not configured", say a key must be uploaded first.
2. **Notifications → Order updates:** the seven events (section 3), edit and reset.
3. **Notifications → Templates:** list, create, edit, delete (section 4).
4. **Notifications → Send:**
   1. Choose the target (All devices / One customer / One device).
   2. Pick a template or type title and body; choose what it opens (section 2).
   3. Show the audience count, then **Send** with a new `Idempotency-Key`.
   4. If `status` is `sending`, loop `continue` with a progress bar.
   5. Show the result: sent, failed and the reason.
5. **Notifications → History:** the list, with a "Failed only" filter.

## Test checklist

- [ ] Push is off: Send answers 409 and the button explains why.
- [ ] Turn push on, upload the Firebase key, send to **one device** by its token: the phone gets it.
- [ ] Tap Send twice quickly with the same `Idempotency-Key`: one push, one history row.
- [ ] A campaign with itemType Product and an id that does not exist: 400 with `itemId: there is no product ...`.
- [ ] Reword "shipped", ship an order for a customer with the app: the phone shows the new text.
- [ ] Switch an event off: no push for it; the other events still send.
- [ ] Reset an event: `customized` is `false` again.
- [ ] History with `status=failed` shows the reason for a failed send.
