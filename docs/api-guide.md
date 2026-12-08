# API guide for client developers

_Purpose: everything a client (the admin mobile app first) needs to call the API correctly. Field-level
contracts are in Swagger; behaviour rules are in the README sections linked below. Last verified
against commit `828d2a4`._

- Base URL: `https://rs-stationers-api.vercel.app/api/v1` (local: `http://localhost:3000/api/v1`)
- Swagger UI: `/api/docs` · OpenAPI JSON: `/api/docs-json` (generate a typed client from the JSON)
- 52 storefront routes (the storefront app: see [storefront-api/developer-guide.md](storefront-api/developer-guide.md) and the [reference](storefront-api/README.md)) and 121 routes under `/admin`.

## 1. Headers

| Header                                | When                               | Notes                                                                                                                       |
| ------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `deviceId`                            | **every request** except `/health` | 1-128 characters of letters, digits, `.`, `_`, `:`, `-`. Generate once per install and keep it. Missing or invalid is a 400 |
| `Token`                               | after sign-in                      | The customer JWT. **Not** `Authorization: Bearer`. Invalid or expired is a 401                                              |
| `Content-Type: application/json`      | with a body                        |                                                                                                                             |
| `Idempotency-Key`                     | `POST /checkout/confirm`           | A UUID per "Place order" tap; retries with the same key never double-order                                                  |
| `User-Agent: rsstationers.flutter/v1` | Flutter app only                   | Marks the request as coming from the storefront app                                                                         |

## 2. Signing in (also for admins)

There is **no separate admin login**. An admin is a normal customer whose `roles` include
`Administrators`. The admin app uses the storefront sign-in and then sends the same `Token` to
`/admin/*`.

```http
POST /api/v1/customer/login
deviceId: <install id>
Content-Type: application/json

{ "Data": { "Email": "admin@example.com", "Password": "...",
            "Phone": null, "Otp": null, "ChoosenEmail": null, "...": null } }
```

- Every property of `Data` must be present (it may be null); only `Email` and `Password` are used.
  `GET /customer/login` returns the form shape with its defaults.
- The response (storefront envelope) holds `Data.CustomerInfo` and `Data.Token`. The token is valid
  30 days. Store it securely (platform keychain), send it as `Token`.
- 5 wrong passwords in a row lock sign-in for 15 minutes: 429 with `Retry-After` (seconds).
  An administrator can lift it: `POST /admin/customers/:id/unlock`.
- `GET /customer/logout` revokes the token. Changing the password signs out every other device and
  returns a fresh `Token`; keep it.
- Whether the signed-in customer is an administrator is in neither the token nor `CustomerInfo`
  (roles are read from the database on every admin call). After sign-in the app should probe an
  admin route such as `GET /admin/reports/dashboard`: 200 means administrator, 403 means not, so show
  "this account is not an administrator" instead of the admin screens.

### Getting the first administrator

1. Register the customer: `POST /customer/register` (storefront envelope), or from the admin side
   `POST /admin/customers`.
2. Grant the role with the CLI against the production database:
   `npm run build && npm run admin:grant -- --email <email>` (see [deployment.md](deployment.md)).
   It applies on the customer's next request with the same `Token`.

## 3. Envelopes

Two shapes, chosen by path:

**Admin, job and health routes** (`/admin/*`, `/internal/*`, `/health`):

```json
{
  "success": true,
  "message": "Request completed successfully",
  "data": {},
  "timestamp": "2026-12-06T08:00:00.000Z"
}
```

```json
{
  "success": false,
  "message": "Validation failed",
  "statusCode": 400,
  "timestamp": "...",
  "path": "/api/v1/admin/products",
  "errors": ["name should not be empty"]
}
```

**Storefront routes** (everything else), PascalCase, same shape for success and error:

```json
{ "Data": {}, "Message": "", "ErrorList": [] }
```

Rules that apply to both:

- Unknown JSON properties in a body are a 400 (`forbidNonWhitelisted`). Send only documented fields.
- `errors` / `ErrorList` carry field-level messages. A 500 hides its message in production.
- A 429 always has `Retry-After` (seconds). A 503 may have one too (the store is busy, retry).
- Files (CSV exports, PDF invoices) are returned raw, with no envelope. Errors keep their envelope.

## 4. Paging, dates and exports

- **Admin lists:** `pageNumber` (from 1, max 10,000) and `pageSize` (default 20, max 100). The page
  holds the items and `totalCount`.
- **Storefront lists:** `PageNumber`, `PageSize`, `OrderBy` (PascalCase).
- **Dates in requests:** `2026-12-31T10:00:00+06:00`, or a date alone, which means that whole day in
  Dhaka time (a "from" starts at 00:00:00.000, a "to" ends at 23:59:59.999). Responses are UTC (`Z`).
  See [README: Dates](../README.md#dates).
- **PDF invoices:** `GET /order/:orderId/invoice` (the customer's own order; 400 once it is
  cancelled) and `GET /admin/orders/:orderId/invoice` (any order). Both need the usual `deviceId`
  and `Token` headers, so download the bytes in the app and save them; a browser link does not work.
  Order details has `IsInvoiceAvailable` for showing the button. The invoice is English only:
  characters outside the Latin alphabet, such as Bangla, print as `?`.
- **CSV exports** (`/admin/orders/export`, `/products/export`, `/customers/export`) take the list's
  filters, no paging, and are capped at 10,000 rows and 4 MB.
- **Picture upload:** `POST /admin/pictures`, multipart field `file`, JPEG, PNG, WebP or GIF up to
  4 MB. It returns a URL; put the URL on the product or category. Answers 503 until Cloudinary is
  configured.

## 5. Roles and permissions

`Administrators` hold every permission; `Registered` holds none. Each admin route needs one
permission: no `Token` is a 401, a token without it a 403. Defined in
`src/modules/security/permissions.ts`. (`AccessAdminPanel` exists but no route checks it yet.)

## 6. Admin route map

All under `/api/v1/admin`, standard envelope, `deviceId` + administrator `Token`. Behaviour and field
details: [README: Roles, permissions and the admin API](../README.md#roles-permissions-and-the-admin-api)
and the sections after it.

**Every endpoint with its request body and response JSON:** [admin-api/README.md](admin-api/README.md)
(generated from the OpenAPI document; also `admin-api/openapi-admin.json` for Postman or code
generation). The table below is only the short map.

| Area                  | Routes                                                                                                                                                                                                                                                           | Permission                     | README section                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| Dashboard and reports | `GET /reports/dashboard`, `/reports/orders/{by-status,over-time,incomplete}`, `/reports/customers/over-time`, `/reports/bestsellers`, `/reports/products/{low-stock,never-purchased}`, `/reports/sales-by-district`, `/reports/top-customers`                    | `ViewReports`                  | [Dashboard and reports](../README.md#dashboard-and-reports)                 |
| Orders                | `GET /orders`, `/orders/export`, `/orders/:orderId`, `/orders/:orderId/invoice`; `POST /orders/:orderId/{confirm,process,ship,deliver,markpaid,cancel,return,notes}`; `PUT /orders/:orderId/{items,addresses}`                                                   | `ManageOrders`                 | [Checkout and orders](../README.md#checkout-and-orders)                     |
| Products              | `GET\|POST /products`, `/products/export`, `GET\|PUT\|DELETE /products/:productId`, `PUT /products/:productId/{published,stock}`                                                                                                                                 | `ManageCatalog`                | [Catalog](../README.md#catalog)                                             |
| Categories, brands    | `GET\|POST /categories`, `/manufacturers`; `GET\|PUT\|DELETE .../:id`                                                                                                                                                                                            | `ManageCatalog`                | [Catalog](../README.md#catalog)                                             |
| Pictures              | `POST /pictures`                                                                                                                                                                                                                                                 | `ManageCatalog`                | [Pictures](../README.md#pictures)                                           |
| Customers             | `GET\|POST /customers`, `/customers/export`, `GET\|PUT\|DELETE /customers/:id`, `PUT /customers/:id/{password,roles,active}`, `POST /customers/:id/{password-recovery,unlock}`, addresses under `/customers/:id/addresses`, `GET /customers/:id/{cart,wishlist}` | `ManageCustomers`              | [Customer account](../README.md#customer-account-and-address-book)          |
| Discounts             | `GET\|POST /discounts`, `GET\|PUT\|DELETE /discounts/:id`, `GET /discounts/:id/usage`                                                                                                                                                                            | `ManageDiscounts`              | [Discounts](../README.md#discounts-and-coupon-codes)                        |
| Shipping              | `/shipping/methods[/:id]`, `/shipping/rates[/:id]` (GET, POST, PUT, DELETE), `PUT /shipping/rates/districts` ([district prices](#district-delivery-charges))                                                                                                                                                                                      | `ManageShipping`               | [Shipping](../README.md#shipping)                                           |
| Districts and cities  | `/directory/districts[/:id]`, `/directory/districts/:id/cities`, `/directory/cities/:id`, `POST /directory/import`, `GET /directory/export` ([bulk upload](admin-directory-import-api.md))                                                                       | `ManageDirectory`              | [Directory](../README.md#directory)                                         |
| Settings              | `GET\|PUT /settings`, `/settings/storefront`, `/settings/address`                                                                                                                                                                                                | `ManageSettings`               | [Roles table](../README.md#roles-permissions-and-the-admin-api)             |
| App configuration     | `GET\|PUT /settings/app-landing`                                                                                                                                                                                                                                 | `ManageMobileApiConfiguration` | [Mobile API](../README.md#mobile-api)                                       |
| Mobile devices        | `GET /mobile-devices` (`email`, `subscriptionId`, `deviceType`), `GET /mobile-devices/:id`                                                                                                                                                                       | `ManageMobileDevices`          | [Mobile API](../README.md#mobile-api)                                       |
| Firebase              | `GET\|PUT /firebase-service-account` (multipart `file`)                                                                                                                                                                                                          | `ManageFirebaseServiceAccount` | [Mobile API](../README.md#mobile-api)                                       |
| Content pages         | `/topics[/:topicId]` (GET, POST, PUT, DELETE)                                                                                                                                                                                                                    | `ManageContent`                | [Topics](../README.md#topics)                                               |
| Home slider           | `/home-sliders[/:sliderId]` (GET, POST, PUT, DELETE)                                                                                                                                                                                                             | `ManageContent`                | [Home page slider](../README.md#home-page-slider)                           |
| Email queue           | `GET /emails`, `GET /emails/:id`, `POST /emails/:id/requeue`                                                                                                                                                                                                     | `ManageMessageQueue`           | [Email](../README.md#email)                                                 |
| Message templates     | `GET /message-templates`, `GET\|PUT\|DELETE /message-templates/:name`, `POST .../:name/preview`                                                                                                                                                                  | `ManageMessageTemplates`       | [Message templates](../README.md#message-templates)                         |
| Activity log          | `GET /activity-log` (`customerId`, `permission`, `createdFrom`, `createdTo`, `q`)                                                                                                                                                                                | `ManageActivityLog`            | [Activity log](../README.md#activity-log)                                   |
| Current carts         | `GET /shopping-carts` (`shoppingCartType` required)                                                                                                                                                                                                              | `ManageCurrentCarts`           | [Current carts and maintenance](../README.md#current-carts-and-maintenance) |
| Maintenance           | `POST /maintenance/delete-guest-carts`, `GET /maintenance/system-info`                                                                                                                                                                                           | `ManageMaintenance`            | [Current carts and maintenance](../README.md#current-carts-and-maintenance) |

The order lifecycle is a state machine (`src/modules/order/order-state.ts`): the action routes
(`confirm`, `process`, `ship`, `deliver`, `markpaid`, `cancel`, `return`) answer 409 when the current state does
not allow the move. Show only the actions the order's state allows.

### District delivery charges

To charge, say, 80 tk everywhere in Dhaka and 150 tk everywhere in Bogura:

1. Create a shipping method once (`POST /admin/shipping/methods`).
2. List the districts (`GET /admin/directory/districts`).
3. Send one request per price with every district that has it:

   ```json
   PUT /api/v1/admin/shipping/rates/districts
   { "shippingMethodId": 1, "districtIds": [10, 11, 12], "rate": 150 }
   ```

It creates the missing district rates and replaces the others, so the same call also changes a price.
Area rates still apply before the district rate; send `"removeAreaRates": true` to delete them in
those districts. A district with no rate uses the method's default rate (`POST /admin/shipping/rates`
with `districtId` and `cityId` null), and without one the method is not offered there.

## 7. Tips for the admin app

- Build the client from `/api/docs-json` so DTO names and enums come from the server.
- Use `GET /admin/reports/dashboard` for the home screen; it is one request.
- Show order lists with `orderStatus`, `paymentStatus`, `shippingStatus` filters and `q` search; they
  are index-backed, so deep paging stays fast.
- Treat 401 as "sign in again", 403 as "not an administrator or lacking this permission", 429/503 as
  "wait `Retry-After` seconds".
- Every admin write is audited in the activity log with the administrator's id and IP.
