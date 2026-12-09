# Storefront app: push notifications (device registration and opening pushes)

For the mobile team working on the Rs Stationers storefront app (`rs_stationers`, Flutter).

## Status

|                  |                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| Backend          | Live since 2026-12-07 ([deployment log](deployment-log.md))                                                       |
| Base URL         | `https://rs-stationers-api.vercel.app/api/v1`                                                                     |
| Push sending     | Live on the server (Android only), off until an admin turns it on. Section 6 says what arrives and how to open it |
| Firebase project | Needed from the project owner before step 1                                                                       |

## What you need to do

1. Add Firebase Cloud Messaging (FCM) to the app.
2. Call `POST /appstart` with the FCM token.
3. Call it again when the token changes and after sign-in or sign-out.

The app already does the rest: it sends a stable `deviceId` header, signs out through
`GET /customer/logout`, and handles store-closed and force-update from the landing settings.

## 1. The endpoint

`POST /api/v1/appstart`, for guests and signed-in customers.

| Header         | Value                                                       |
| -------------- | ----------------------------------------------------------- |
| `deviceId`     | The install's id, as on every request. Identifies the phone |
| `Token`        | Only when signed in                                         |
| `Content-Type` | `application/json`                                          |

```json
{
  "deviceType": 5,
  "subscriptionId": "FCM_DEVICE_TOKEN"
}
```

| Field            | Type   | Rules                                        |
| ---------------- | ------ | -------------------------------------------- |
| `deviceType`     | int    | `5` Android, `10` iOS, `20` others           |
| `subscriptionId` | string | The FCM token. Required, no spaces, max 4096 |

> **Important: this body is not wrapped in `Data`.** Most storefront requests are, and
> `ApiClient.post` wraps automatically, so using it here gives a 400. There is also no `deviceId`
> in the body: any extra property is a 400.

Success (200):

```json
{
  "Data": true,
  "Message": "Device registered successfully.",
  "ErrorList": [""]
}
```

`Data` is a boolean, not an object.

| Status | Example `ErrorList`                  | What to do                                        |
| ------ | ------------------------------------ | ------------------------------------------------- |
| 400    | `deviceType must be 5, 10 or 20`     | A bug in the request; fix it                      |
| 400    | `property deviceId should not exist` | Remove the extra property                         |
| 401    | `Invalid or expired token`           | Clear the token and call again as a guest         |
| 429    | Too many requests (60 a minute)      | Do not retry in a loop; the next launch is enough |

Registration must never block startup or show an error to the customer. If it fails, ignore it; the
next launch tries again.

## 2. When to call it

| Moment                                     | Why                               |
| ------------------------------------------ | --------------------------------- |
| Every app start                            | Keeps the record current          |
| FCM reports a new token (`onTokenRefresh`) | The old token stops working       |
| After sign-in or registration              | Puts the customer on the device   |
| After sign-out                             | Registers the device as a guest's |

Calling it repeatedly is safe: one token and one `deviceId` are each stored once.

What the server already does by itself:

| Event                               | Effect on the stored device                    |
| ----------------------------------- | ---------------------------------------------- |
| Login or register (same `deviceId`) | Linked to the customer                         |
| `GET /customer/logout`              | Becomes a guest's                              |
| Password changed in the app         | The customer's **other** devices become guests |
| Password reset, account deactivated | All the customer's devices become guests       |

## 3. Flutter implementation

Suggested code that fits the app's current structure. It has not been compiled or run, so treat it
as a starting point.

**Setup**

- Add `firebase_core` and `firebase_messaging`.
- Run `flutterfire configure` against the store's Firebase project, and call
  `Firebase.initializeApp()` in `main` before `runApp`. A Firebase failure must not stop the app.
- iOS: enable the Push Notifications capability and Background Modes → Remote notifications, and
  upload an APNs key in Firebase Console.
- Android 13+ and iOS: ask for notification permission with
  `FirebaseMessaging.instance.requestPermission()`.
- Never put the Firebase **service account** JSON in the app. It belongs to the server only.

**The call.** Use the shared `Dio` (the one with `ApiInterceptor`), not `ApiClient`, so the body is
sent unwrapped. The interceptor still adds `deviceId` and `Token`, and clears a rejected token.

```dart
Future<void> registerDevice(Dio dio, String fcmToken) => dio.post<void>(
  '/appstart',
  data: {
    'deviceType': switch (defaultTargetPlatform) {
      TargetPlatform.android => 5,
      TargetPlatform.iOS => 10,
      _ => 20,
    },
    'subscriptionId': fcmToken,
  },
);
```

**The triggers.** One provider covers all four moments in the table above, because it watches the
session:

```dart
@Riverpod(keepAlive: true)
Future<void> deviceRegistration(Ref ref) async {
  // Runs again after sign-in, sign-out and a rejected token.
  ref.watch(sessionProvider);

  final messaging = FirebaseMessaging.instance;
  final refresh = messaging.onTokenRefresh.listen((_) => ref.invalidateSelf());
  ref.onDispose(refresh.cancel);

  // iOS has no FCM token until Apple has given an APNs token.
  if (defaultTargetPlatform == TargetPlatform.iOS &&
      await messaging.getAPNSToken() == null) {
    return;
  }
  final token = await messaging.getToken();
  if (token == null) return;
  await registerDevice(ref.read(dioProvider), token);
}
```

Watch it once near the root, for example `ref.watch(deviceRegistrationProvider);` in `App.build`,
without waiting for its result.

Keep the existing `deviceId` as it is. It also owns the guest's cart and wishlist.

## 4. Landing settings (no change required)

`GET /home/applandingsettings` has the same shape as before. Administrators edit these values in the
admin app, and the app should read them as it does now:

`ShowHomepageSlider`, `SliderAutoPlay`, `SliderAutoPlayTimeout`, `ShowFeaturedProducts`,
`ShowBestsellersOnHomepage`, `ShowHomepageCategoryProducts`, `ShowManufacturers`, `AndroidVersion`,
`AndriodForceUpdate` (spelled this way), `PlayStoreUrl`, `IOSVersion`, `IOSForceUpdate`,
`AppStoreUrl`, `LogoUrl`, `StoreClosed`, `WishlistEnabled`, `ShoppingCartEnabled`.

Now filled in with real values (after deployment):

| Field                       | Value                                                            |
| --------------------------- | ---------------------------------------------------------------- |
| `CountryCode`               | A dial code like `+880`, a country like `BD`, or `""` if not set |
| `TotalShoppingCartProducts` | Items in the cart (sum of quantities)                            |
| `TotalWishListProducts`     | Items in the wishlist (sum of quantities)                        |

The two counts are the signed-in customer's when you send `Token`, and otherwise the guest's of the
`deviceId`. The app calls this endpoint without a `Token` today, so a signed-in customer gets the
guest counts. Send the `Token` only if you want to use them; if you do, an expired token or one whose
account is gone answers 401, so retry without it.

## 5. Test checklist

- [ ] Fresh install as a guest: `appstart` answers 200.
- [ ] Restart the app: 200 again, no duplicate device in the admin list.
- [ ] Sign in: the device shows the customer's email.
- [ ] Sign out: the device shows `Guest`.
- [ ] Sign in with another account: the device shows that account.
- [ ] Expired token at launch: the app continues as a guest and registers.
- [ ] No network or no Firebase: the app starts normally.
- [ ] Run on a real iPhone, not only a simulator, for the iOS token.

To check what was stored, ask an administrator to look at `GET /admin/mobile-devices`.

## 6. Receiving a push and opening the right page

Android only for now. The server sends through Firebase Cloud Messaging with the token you register
in step 1, so a device must have called `POST /appstart` first.

### What arrives

Every push has a **notification** (title, body, optional picture) and a **data** map with two values:

| `data` key | Type   | Meaning                                                                        |
| ---------- | ------ | ------------------------------------------------------------------------------ |
| `itemType` | string | A whole number as text, e.g. `"40"`. Parse it with `int.parse`                 |
| `itemId`   | string | A whole number as text, e.g. `"1234"`; an empty string `""` when there is none |

FCM allows only text in `data`, so parse both. Use the app's own type:

```dart
class NotificationType {
  static const int none = 0;
  static const int product = 10;
  static const int category = 20;
  static const int manufacturer = 30;
  static const int order = 40;
  static const int account = 50;
}
```

| `itemType`        | `itemId`        | Open                                        |
| ----------------- | --------------- | ------------------------------------------- |
| `0` none          | `""`            | Just the app (home)                         |
| `10` product      | the product id  | That product's page                         |
| `20` category     | the category id | That category's products                    |
| `30` manufacturer | the brand id    | That brand's products                       |
| `40` order        | the order id    | That order's page (sign in first if needed) |
| `50` account      | `""`            | The account page                            |

An id of an item that was deleted since the push was sent can still arrive: show a "not found"
state instead of crashing. Unknown `itemType` values should open the home page.

**Order updates** (placed, confirmed, processing, shipped, delivered, cancelled, returned) always
carry `itemType` `"40"` and `itemId` the order id. **Campaigns** carry whatever the admin chose.

### What the app must do

1. **Android 13+:** ask for the notification permission (`POST_NOTIFICATIONS`) at a good moment,
   with `FirebaseMessaging.instance.requestPermission()`. Without it nothing shows.
2. **Create a notification channel with the id `rs_stationers`** (importance high). Every push names
   this channel; if it does not exist Android uses a default one.
3. **Background and closed app:** Android shows the notification itself. When the customer taps it:
   - app closed: read `FirebaseMessaging.instance.getInitialMessage()` at start;
   - app in the background: listen to `FirebaseMessaging.onMessageOpenedApp`.
     Read `message.data['itemType']` and `message.data['itemId']` in both and navigate.
4. **Foreground:** Android shows nothing by itself. Listen to `FirebaseMessaging.onMessage` and show
   a local notification (for example with `flutter_local_notifications`) on the `rs_stationers`
   channel, carrying the same two values so a tap navigates the same way.
5. Keep registering the token (`onTokenRefresh`, sign-in, sign-out) as in steps 1 and 2. A device
   whose token Firebase reports as gone is deleted by the server.
6. Sign-out detaches the customer from the device, so the next person on the phone does not receive
   the previous customer's order pushes.

### Things to know

- Order updates reach only a **signed-in** customer's devices. Guest orders get none.
- Pushes can be turned off by the store; then nothing arrives.
- A newer update for the same order **replaces** one still waiting on an offline phone (collapse key
  `order-<id>`). Pushes expire after 24 hours (order updates) or 12 hours (campaigns) if the phone
  stays offline.
- Order updates avoid showing the total, because notification text shows on a locked phone.

### Test checklist

- [ ] Android 13: the permission prompt appears; denying it does not crash the app.
- [ ] App closed, in the background and in the foreground: a push shows each time.
- [ ] Tap an **order** push in each of the three states: the order's page opens.
- [ ] Tap a **product** push: the product page opens; an id that no longer exists shows "not found".
- [ ] A push with `itemType` `"0"` opens the home page.
- [ ] Sign out, then ask an admin to send an order update for the previous customer: this phone does not get it.
