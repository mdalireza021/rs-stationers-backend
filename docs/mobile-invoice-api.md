# Storefront app: PDF invoice

> **Status: built in the backend, not yet live.** Build against this; we will confirm when it is
> deployed.

Base URL `https://rs-stationers-api.vercel.app/api/v1`.
Headers: `deviceId`, `Token` (signed-in customer). Guests have no order pages, so no invoice.

## 1. When to show the button

`GET /order/{orderId}` (order details) has a new field in `Data`:

```json
{ "OrderId": 7, "CustomOrderNumber": "RS-000007", "IsInvoiceAvailable": true }
```

(other fields left out). Show **Download invoice** only when `IsInvoiceAvailable` is `true`: every
order that is not cancelled. The order history list does not have this field.

## 2. `GET /order/{orderId}/invoice`

```http
GET /api/v1/order/7/invoice
deviceId: <install id>
Token: <customer token>
```

Opening this URL in a browser does not work, because the headers are required. Download it in the app.

## Success response

`200` with the PDF bytes. **No JSON envelope.**

```http
Content-Type: application/pdf
Content-Disposition: attachment; filename="invoice-RS-000007.pdf"
Content-Length: 2530
```

## Errors

Errors are JSON in the usual storefront envelope:

```json
{
  "Data": null,
  "Message": "The invoice is not available",
  "ErrorList": ["A cancelled order has no invoice"]
}
```

| Status | Meaning                                                  | App should                           |
| ------ | -------------------------------------------------------- | ------------------------------------ |
| 400    | The order is cancelled (or a bad `orderId` / `deviceId`) | Show `Message`, reload order details |
| 401    | `Token` missing, invalid or expired                      | Go to sign-in                        |
| 404    | Not one of this customer's orders                        | Show `Message`                       |

## Flutter example

```dart
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

/// `dio` already has the base URL and adds the `deviceId` and `Token` headers.
Future<void> openInvoice(Dio dio, int orderId, String orderNumber) async {
  try {
    final response = await dio.get<List<int>>(
      '/order/$orderId/invoice',
      options: Options(responseType: ResponseType.bytes),
    );
    final folder = await getTemporaryDirectory();
    final file = File('${folder.path}/invoice-$orderNumber.pdf');
    await file.writeAsBytes(response.data!);
    await OpenFilex.open(file.path);
  } on DioException catch (e) {
    // With ResponseType.bytes the JSON error arrives as bytes too.
    final body = e.response?.data;
    if (body is! List<int>) rethrow; // no connection, timeout
    final error = jsonDecode(utf8.decode(body)) as Map<String, dynamic>;
    throw Exception(error['Message']);
  }
}
```

Packages: `dio`, `path_provider`, `open_filex`. `OpenFilex.open` returns a result; if no app can open
PDFs, tell the user, or offer the share sheet (`share_plus`) so they can save or send the file. The
temporary folder can be cleared by the system, so download again when needed.

The example is a starting point; it has not been compiled or run in an app.

## What is on the invoice

Shop name and website URL, order number and ID, order date (Dhaka time), payment method and status,
shipping information, products (name, chosen attributes, SKU, quantity, unit price, line total) and
the order totals. A4, with more pages for long orders.

- **English only.** Bangla and other non-Latin text prints as `?`.
- The website URL is left off until `WEBSITE_URL` is set on the server.
- It is built on each request from the order as it is now, so after an edit or payment, download again
  rather than reusing a saved file.
