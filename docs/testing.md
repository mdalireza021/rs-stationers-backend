# Testing

_Purpose: which suites exist, what each needs and how to add tests. The README's
[Testing](../README.md#testing) section has the long description. Last verified against commit
`828d2a4`._

## The checks

Run all of them before finishing a change (this is also what CI runs):

```bash
npm run format && npm run lint && npm test && npm run test:e2e && npm run test:integration && npm run build
```

| Command                              | Config                             | Where the tests are                                                | Needs                         | Takes                        |
| ------------------------------------ | ---------------------------------- | ------------------------------------------------------------------ | ----------------------------- | ---------------------------- |
| `npm test`                           | `vitest.config.ts`                 | `src/**/*.spec.ts`, next to the code (126 files, about 1070 tests) | nothing                       | about 25 s                   |
| `npm run test:e2e`                   | `vitest.config.e2e.ts`             | `test/app.e2e-spec.ts` (HTTP-level, 289 tests)                     | nothing; MongoDB is stubbed   | about 1 min                  |
| `npm run test:integration`           | `vitest.config.integration.ts`     | `test/integration/*.int-spec.ts`                                   | a `mongod` binary (see below) | a few minutes the first time |
| `npm run build`                      | `nest-cli.json`                    | n/a                                                                | nothing                       | about 20 s                   |
| `npm run lint:check`, `format:check` | `eslint.config.mjs`, `.prettierrc` | n/a                                                                | nothing                       | seconds                      |

Counts change as tests are added; do not treat the numbers as fixed.

## What each suite is for

- **Unit** (`*.spec.ts` beside the file): services, guards, pipes, pure functions. Use `vi.fn()`
  (Vitest), not `jest.fn()`. Mock the repository, not Mongoose.
- **E2E** (`test/app.e2e-spec.ts`): boots the real `AppModule` with the production HTTP setup from
  `src/app.setup.ts` and replaces only the MongoDB connection, repositories (with in-memory fakes in
  `test/fixtures/fakes/`), email sender, Cloudinary and the rate-limit storage. Add to it only for
  cross-cutting HTTP behaviour (envelopes, auth, headers, a whole feature's routes).
- **Integration** (`test/integration/*.int-spec.ts`): the real app against a real MongoDB replica
  set, for what fakes cannot prove: transactions, unique and TTL indexes, query plans, and requests
  that race for the same stock, coupon, cart or account. Add one for anything like that.

## Integration test database

`test/integration/global-setup.ts` starts a single-node replica set in a temporary folder, once per
run, and each test file gets its own database (`rs_int_...`, dropped afterwards). It never reads the
`MONGODB_URI` from your `.env` and refuses any other database. It uses `mongod` from your `PATH`
(or `MONGOMS_SYSTEM_BINARY`); without one the first run downloads about 100 MB into
`~/.cache/mongodb-binaries`. Rate limiting is off in this suite.

## Writing tests here

- Next to the code: `foo.service.ts` → `foo.service.spec.ts`.
- Fixtures (products, discounts, orders as stored) are shared in `test/fixtures/`; reuse them.
- A test marked `it.fails` documents a known bug: it passes while the bug exists, and the fix turns
  it into `it`.
- New behaviour needs a focused unit test; a new admin route needs at least its permission check
  (401 without a token, 403 without the permission) covered in e2e.
- A change to dependencies or `main.ts` also needs the Vercel check in
  [gotchas.md](gotchas.md#vercel-runtime-and-es-modules): tests do not catch `ERR_REQUIRE_ESM`.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests (Node 22): format check,
lint check, unit, e2e, integration, build. It caches the downloaded `mongod`. A second workflow,
`send-emails.yml`, calls the email job on a schedule.
