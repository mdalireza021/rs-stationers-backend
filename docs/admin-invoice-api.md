# Admin app: PDF invoice

> **Status: built in the backend, not yet live.** Build against this; we will confirm when it is
> deployed.

Base URL `https://rs-stationers-api.vercel.app/api/v1`.
Headers: `deviceId`, `Token` (administrator with `ManageOrders`).

## `GET /admin/orders/{orderId}/invoice`

```http
GET /api/v1/admin/orders/7/invoice
deviceId: <install id>
Token: <administrator token>
```

- Works for **every** order. A cancelled one is marked `CANCELLED` on the PDF.
- Put a **Download / Print invoice** action on the order screen; no availability field is needed.
- Each download is recorded in the activity log.

## Success response

`200` with the PDF bytes. **No JSON envelope.**

```http
Content-Type: application/pdf
Content-Disposition: attachment; filename="invoice-RS-000007.pdf"
Content-Length: 2530
```

## Errors

Errors are JSON in the admin error envelope:

```json
{
  "success": false,
  "message": "Order not found",
  "statusCode": 404,
  "timestamp": "2026-12-08T10:00:00.000Z",
  "path": "/api/v1/admin/orders/999/invoice",
  "errors": ["There is no order with id 999"]
}
```

| Status | Meaning                             |
| ------ | ----------------------------------- |
| 400    | Bad `orderId` or `deviceId`         |
| 401    | `Token` missing, invalid or expired |
| 403    | The account lacks `ManageOrders`    |
| 404    | No such order                       |

## Flutter example

```dart
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

/// `dio` already has the base URL and adds the `deviceId` and `Token` headers.
Future<void> openAdminInvoice(Dio dio, int orderId, String orderNumber) async {
  try {
    final response = await dio.get<List<int>>(
      '/admin/orders/$orderId/invoice',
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
    throw Exception(error['message']);
  }
}
```

Packages: `dio`, `path_provider`, `open_filex`. `OpenFilex.open` returns a result; if no app can open
PDFs, tell the user, or offer the share sheet (`share_plus`) so they can save or send the file. The
temporary folder can be cleared by the system, so download again when needed.

The example is a starting point; it has not been compiled or run in an app.

To print for the parcel, the `printing` package can send the same bytes to a printer:
`Printing.layoutPdf(onLayout: (_) async => Uint8List.fromList(response.data!))`.

## What is on the invoice

Shop name and website URL, order number and ID, order date (Dhaka time), payment method and status,
shipping information, products (name, chosen attributes, SKU, quantity, unit price, line total) and
the order totals. A4, with more pages for long orders.

- **English only.** Bangla and other non-Latin text prints as `?`.
- The website URL is left off until `WEBSITE_URL` is set on the server.
- It is built on each request from the order as it is now, so after an edit or payment, download again
  rather than reusing a saved file.
