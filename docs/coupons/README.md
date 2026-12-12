# Coupon system: handover documents

Everything an external team needs to use, run and verify the coupon system. The coupon routes are on
branch `feature/coupon-system-rebuild` and are not deployed yet.

| Document                                                                                       | For                              | Content                                                                                   |
| ---------------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------- |
| [admin-mobile-api.md](admin-mobile-api.md)                                                     | Mobile Admin team                | Every admin coupon endpoint with requests, responses, errors, workflows                   |
| [storefront-mobile-api.md](storefront-mobile-api.md)                                           | Android and iOS storefront teams | Available coupons, apply, remove, validate, breakdown, errors, cart and shipping behavior |
| [coupon-business-rules.md](coupon-business-rules.md)                                           | Everyone                         | Eligibility checks in order, discount calculation with worked examples                    |
| [coupon-redemption-lifecycle.md](coupon-redemption-lifecycle.md)                               | Backend and support              | Reserved, redeemed, released, expired; concurrency and duplicate protection               |
| [coupon-database-schema.md](coupon-database-schema.md)                                         | Backend and DBAs                 | Tables, constraints, the usage-limit trigger, migrations 0017 to 0020                     |
| [coupon-testing-report.md](coupon-testing-report.md)                                           | Reviewers                        | What was run, the real results, scenario-to-test matrix, what was not run                 |
| [coupon-openapi.json](coupon-openapi.json)                                                     | Code generators, API tools       | OpenAPI 3 of the 13 coupon operations only                                                |
| [rs-stationers-coupons.postman_collection.json](rs-stationers-coupons.postman_collection.json) | Testers                          | Postman 2.1 collection with variables for base URL, device id, tokens                     |

The OpenAPI and Postman files are generated. After a change to the coupon DTOs or controllers, build,
start the app with `SWAGGER_PATH=docs` and run:

```bash
node scripts/generate-coupon-artifacts.mjs http://127.0.0.1:3000/docs-json
```

The broader generated references stay in [`../admin-api/coupons.md`](../admin-api/coupons.md) and
[`../storefront-api/`](../storefront-api/README.md).
