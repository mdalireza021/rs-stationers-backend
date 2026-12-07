# Storefront app: push device registration (app start)

For the mobile team working on the Rs Stationers storefront app (`rs_stationers`, Flutter).

## Status

|                  |                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------- |
| Backend          | Built and tested. **Not deployed yet**: the live API answers 404 on `/appstart` (7 Dec 2026) |
| Base URL         | `https://rs-stationers-api.vercel.app/api/v1`                                                |
| Push sending     | **Not built.** This work registers devices so that notifications can be sent later           |
| Firebase project | Needed from the project owner before step 1                                                  |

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

## 6. Not included yet

Sending notifications, the notification payload, and what a tap should open are not defined. Do not
build tap handling until the backend specifies the payload.
