# Admin app: Mobile API screens

For the mobile team working on the Rs Stationers admin app (`rs_sta_admin_app`, Flutter).

## Status

|              |                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------- |
| Backend      | Live since 2026-12-07 ([deployment log](deployment-log.md))                                        |
| Base URL     | `https://rs-stationers-api.vercel.app/api/v1`                                                      |
| Push sending | Live (off until turned on): see [admin-push-notifications-api.md](admin-push-notifications-api.md) |

## What to build

**Configuration is already built** (`lib/features/mobile_config/`). Mobile Devices and the Firebase
card are still to do.

| Menu: **Mobile API** | Screen                                            | Permission                     |
| -------------------- | ------------------------------------------------- | ------------------------------ |
| Configuration        | Form for the storefront app's landing settings    | `ManageMobileApiConfiguration` |
| Mobile Devices       | List with search and filter, and a details screen | `ManageMobileDevices`          |
| Mobile Devices       | Firebase service account card: status and upload  | `ManageFirebaseServiceAccount` |

Administrators hold all three permissions.

The admin app does **not** call `POST /appstart`; that is for the storefront app.

## 1. Common rules

Headers: `deviceId` and `Token`, as `buildDio` already sends them.

Success:

```json
{ "success": true, "message": "Mobile devices", "data": {}, "timestamp": "..." }
```

Error (`errors` is missing on some, such as 401, 403 and 413):

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "errors": ["androidVersion must look like 5.0.0"],
  "path": "/api/v1/admin/settings/app-landing",
  "timestamp": "..."
}
```

| Status | Meaning                                                                    |
| ------ | -------------------------------------------------------------------------- |
| 400    | Invalid input; show `errors`. An unknown field or query parameter is a 400 |
| 401    | Not signed in, or the token expired                                        |
| 403    | The account lacks the permission. The message is only `Forbidden`          |
| 404    | No such device                                                             |
| 413    | File too large                                                             |
| 503    | The server cannot store credentials yet (see section 4)                    |

> **Existing issue to know about:** `permissionFromForbiddenMessage` in `core/permissions.dart`
> expects a 403 message that names the permission. The server sends only `Forbidden`, so areas are
> not hidden. Show a "no access" state on 403 instead of relying on the menu being hidden.

## 2. Configuration

These are the values `GET /home/applandingsettings` gives the storefront app. A save applies to its
next request.

### `GET /admin/settings/app-landing`

```json
{
  "success": true,
  "message": "App landing settings",
  "data": {
    "showHomepageSlider": true,
    "sliderAutoPlay": true,
    "sliderAutoPlayTimeout": 5,
    "showFeaturedProducts": true,
    "showBestsellersOnHomepage": false,
    "showHomepageCategoryProducts": true,
    "showManufacturers": true,
    "androidVersion": "5.0.0",
    "androidForceUpdate": false,
    "playStoreUrl": "",
    "iosVersion": "1.0.0",
    "iosForceUpdate": true,
    "appStoreUrl": "",
    "logoUrl": "",
    "countryCode": ""
  }
}
```

### `PUT /admin/settings/app-landing`

Send **all 15 fields** (the same shape as `data`, not wrapped). Returns the saved values with
message `App landing settings saved`. There is nothing to create or delete: the set of settings is
fixed.

| Section   | Field                          | Control | Rules                                       |
| --------- | ------------------------------ | ------- | ------------------------------------------- |
| Home page | `showHomepageSlider`           | switch  |                                             |
| Home page | `sliderAutoPlay`               | switch  |                                             |
| Home page | `sliderAutoPlayTimeout`        | number  | Whole number of seconds, 1 to 60            |
| Home page | `showFeaturedProducts`         | switch  |                                             |
| Home page | `showBestsellersOnHomepage`    | switch  |                                             |
| Home page | `showHomepageCategoryProducts` | switch  |                                             |
| Home page | `showManufacturers`            | switch  |                                             |
| Android   | `androidVersion`               | text    | 1 to 4 numbers joined by dots, e.g. `5.0.0` |
| Android   | `androidForceUpdate`           | switch  | Blocks older apps. Confirm before saving    |
| Android   | `playStoreUrl`                 | text    | `https` URL or empty, max 2000              |
| iOS       | `iosVersion`                   | text    | Same format as `androidVersion`             |
| iOS       | `iosForceUpdate`               | switch  | Blocks older apps. Confirm before saving    |
| iOS       | `appStoreUrl`                  | text    | `https` URL or empty, max 2000              |
| General   | `logoUrl`                      | text    | `https` URL or empty, max 2000              |
| General   | `countryCode`                  | text    | `+880`, two capitals like `BD`, or empty    |

Force update with a version that is not in the store yet locks every customer out, so warn the
admin.

The screen also edits three store switches (shopping cart, wishlist, store closed) with
`GET|PUT /admin/settings/storefront` (permission `ManageSettings`). That `PUT` replaces the whole
group, so send `returnPolicy` back unchanged.

## 3. Mobile devices

### List: `GET /admin/mobile-devices`

| Query            | Notes                                                           |
| ---------------- | --------------------------------------------------------------- |
| `pageNumber`     | From 1                                                          |
| `pageSize`       | Default 20, max 100                                             |
| `email`          | **Start** of the customer's email, any case. Guests never match |
| `subscriptionId` | **Start** of the FCM token, case sensitive                      |
| `deviceType`     | `5` Android, `10` iOS, `20` Others                              |

Filters combine. Newest update first. Leave out empty parameters.

```json
{
  "success": true,
  "message": "Mobile devices",
  "data": {
    "items": [
      {
        "mobileDeviceId": 1,
        "customerType": "Guest",
        "customerId": null,
        "customerEmail": "Guest",
        "deviceType": 10,
        "deviceTypeName": "iOS",
        "deviceId": "4f1c2a7e-9b3d-4c1a-8f2e-6a5b0d9c7e11",
        "subscriptionId": "FCM_DEVICE_TOKEN",
        "createdOn": "2026-12-07T13:25:26.766Z",
        "updatedOn": "2026-12-07T13:25:26.766Z"
      }
    ],
    "pageNumber": 1,
    "pageSize": 20,
    "totalCount": 1,
    "totalPages": 1
  }
}
```

| Column          | Field            | Notes                                                   |
| --------------- | ---------------- | ------------------------------------------------------- |
| Customer type   | `customerType`   | `Guest` or `Registered`                                 |
| Customer email  | `customerEmail`  | `"Guest"` for guests; `null` if a customer has no email |
| Device type     | `deviceTypeName` |                                                         |
| Device ID       | `deviceId`       |                                                         |
| Subscription ID | `subscriptionId` | Long; shorten it in the list                            |
| Created on      | `createdOn`      | UTC; show in local time                                 |
| Updated on      | `updatedOn`      | UTC; show in local time                                 |

On a phone, use a card per device instead of a table.

### Details: `GET /admin/mobile-devices/{mobileDeviceId}`

`data` is one object with the same fields. Show all of them, with a copy button for `deviceId` and
`subscriptionId`. Hide Customer ID and email for guests. A 404 means the record is gone (two
records of one phone can be merged), so go back and reload the list.

Devices are read only: there is no edit or delete.

## 4. Firebase service account

Place this on the Mobile Devices screen, shown to accounts that have its permission.

### Status: `GET /admin/firebase-service-account`

```json
{
  "success": true,
  "message": "Firebase service account",
  "data": {
    "configured": false,
    "encryptionAvailable": true,
    "projectId": null,
    "clientEmail": null,
    "privateKeyId": null,
    "uploadedAt": null,
    "uploadedByCustomerId": null
  }
}
```

| State                        | Show                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------- |
| `encryptionAvailable: false` | "The server is not set up to store credentials". Disable upload                   |
| `configured: false`          | "Not configured", with an Upload button                                           |
| `configured: true`           | Project ID, client email, key ID, upload date and uploader, with a Replace button |

The key is never returned, and there is no download or delete.

### Upload or replace: `PUT /admin/firebase-service-account`

`multipart/form-data` with exactly one field, `file`: the JSON from Firebase Console → Project
settings → Service accounts → Generate new private key. Max **32 KB**. Success returns the new
status with message `Firebase service account saved`.

| Status | `message`                               | Cause                                   |
| ------ | --------------------------------------- | --------------------------------------- |
| 400    | `Not a Firebase service account file`   | Wrong JSON; `errors` lists each problem |
| 400    | `No file was sent`                      | Empty upload                            |
| 400    | `Unexpected file field - <name>`        | The field is not called `file`          |
| 413    | `File too large`                        | Over 32 KB                              |
| 503    | `Firebase credentials cannot be stored` | The server has no encryption key        |

**Security rules for the app.** The file holds a private key.

- Ask for confirmation before replacing a configured account.
- Read it, upload it, and discard it. Do not save, cache or show its contents.
- Delete any temporary copy the file picker made.
- Never log the request body, in debug builds or crash reports.

## 5. Fitting it into the app

- `NavGroup.mobileApi` exists. Add a Mobile devices `AdminArea` (`ManageMobileDevices`) in
  `lib/shell/areas.dart`, and update the area count in `test/app_flow_test.dart`.
- Add the details route in `lib/core/router.dart`, like `/orders/:id`.
- Follow the per-feature `domain` / `data` / `presentation` layout, and reuse `buildDio`, `unwrap`,
  `guard`, `Paged` and the paged list widget.

> **Trap 1:** `ListParams.query` is sent as `q`, which this list rejects with
> `property q should not exist`. Pass the search through `extra`:
> `ListParams(extra: {'email': text, 'deviceType': 5})`.

> **Trap 2:** the app has no file picker yet. Add one (for example `file_picker`) and allow `.json`.

Upload sketch (not compiled or run):

```dart
Future<void> uploadServiceAccount(Dio dio, List<int> bytes) async {
  await dio.put<dynamic>(
    '/admin/firebase-service-account',
    data: FormData.fromMap({
      'file': MultipartFile.fromBytes(bytes, filename: 'service-account.json'),
    }),
  );
}
```

## 6. Test checklist

- [x] Configuration loads, saves, and `applandingsettings` sends the new value.
- [x] Invalid version or `http` URL is refused with a message.
- [ ] Device list pages, searches by email and token, and filters by type.
- [ ] A guest shows as `Guest`; a signed-in customer shows their email.
- [ ] Details screen opens, and a missing device is handled.
- [ ] Upload a valid key file, replace it, then try a wrong file and a large one.
- [ ] A non-admin account sees "no access", not a crash.

Full field reference: Swagger tag **Admin - Mobile API** (after deployment, at
`https://rs-stationers-api.vercel.app/api/docs`).
